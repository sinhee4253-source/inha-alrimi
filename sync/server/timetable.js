// @ts-check
// 시간표 서비스: 캐시, 동시 요청 합치기, 실패 시 마지막 정상 자료 반환, 변경 이력 기록.
import { readFile } from 'node:fs/promises';
import { fetchComciganWeek, normalizeWeek, parseTime } from './comcigan.js';
import { readJson, writeJson } from './store.js';
import { computedWeekStart, isYmd, addDays, todayKST } from '../shared/kst-date.js';

const CACHE_TTL_MS = 4 * 60_000;      // 5분 갱신 주기보다 약간 짧게
const FORCE_MIN_GAP_MS = 30_000;      // 수동 갱신 연타 방지
const FIXTURE = process.env.TIMETABLE_FIXTURE === '1';

/** @type {Map<number, {at:number, payload:any}>} */ const memory = new Map();
/** @type {Map<number, Promise<any>>} */ const inflight = new Map();

/** @param {{subject:string|null, teacher:string|null}|null|undefined} x */
const label = (x) => (x && x.subject ? [x.subject, x.teacher].filter(Boolean).join(' · ') : '(수업 없음)');

/** 'A/B' 또는 '*새과목/교사>원래과목/교사' 문자열 → 셀. @param {string} s */
function fixtureCell(s) {
  if (!s) return { cur: { changed: false, item: undefined }, orig: { changed: false, item: undefined } };
  const changed = s.startsWith('*');
  const [now, before] = s.replace(/^\*/, '').split('>');
  const item = (/** @type {string} */ t) => ({ subject: t.split('/')[0], teacher: t.split('/')[1] || '' });
  return { cur: { changed, item: item(now) }, orig: { changed: false, item: item(before || now) } };
}

/** 테스트 픽스처. 실제 시간표가 아님을 응답에 명시한다. 날짜는 오늘 기준으로 계산. @param {1|2} week */
async function loadFixture(week) {
  const raw = JSON.parse(await readFile(new URL('../fixtures/test-week.json', import.meta.url), 'utf8'));
  const grid = raw[`week${week}`].grid.map((row) => row.map(fixtureCell));
  const p = normalizeWeek({
    week, weekStart: null, times: raw.times.map(parseTime),
    current: grid.map((r) => r.map((c) => c.cur)), original: grid.map((r) => r.map((c) => c.orig)),
  });
  return { ...p, fixture: true, source: '테스트 픽스처 (실제 시간표 아님)' };
}

/**
 * 변경 감지. 첫 수집(이전 스냅샷 없음)은 차이 비교 이벤트로 만들지 않는다.
 * 컴시간이 원본에 '변경' 표시한 칸은 kind='source'로, 연속 조회 간 차이는 kind='diff'로 구분.
 * @param {any} payload @param {Record<string, any>} snapshots 날짜별 직전 스냅샷
 */
export function detectChanges(payload, snapshots) {
  const found = [];
  for (const day of payload.days || []) {
    if (!isYmd(day.date)) continue;
    const prevDay = snapshots[day.date];
    for (const l of day.lessons || []) {
      const cur = { subject: l.subject ?? null, teacher: l.teacher ?? null };
      if (l.changed) {
        const before = l.original || { subject: null, teacher: null };
        found.push({ key: JSON.stringify(['source', day.date, l.period, label(before), label(cur)]), kind: 'source', date: day.date, period: l.period, before, after: cur });
      }
      const prev = prevDay?.lessons?.find((p) => p.period === l.period);
      if (prev && prev.status !== 'missing' && l.status !== 'missing' && label(prev) !== label(cur)) {
        found.push({ key: JSON.stringify(['diff', day.date, l.period, label(prev), label(cur)]), kind: 'diff', date: day.date, period: l.period, before: { subject: prev.subject, teacher: prev.teacher }, after: cur });
      }
    }
  }
  return found;
}

/** @param {any} payload */
async function persist(payload) {
  const snapshots = await readJson('snapshots-by-date.json', {});
  const changes = await readJson('changes.json', []);
  const known = new Set(changes.map((c) => c.key));
  const detectedAt = new Date().toISOString();
  const fresh = detectChanges(payload, snapshots).filter((c) => !known.has(c.key)).map((c) => ({ ...c, detectedAt, weekStart: payload.weekStart }));
  for (const day of payload.days) {
    snapshots[day.date] = { fetchedAt: payload.fetchedAt, lessons: day.lessons.map(({ period, status, subject, teacher }) => ({ period, status, subject, teacher })) };
  }
  const cutoff = addDays(/** @type {string} */ (todayKST()), -120);
  for (const d of Object.keys(snapshots)) if (cutoff && d < cutoff) delete snapshots[d];
  const weeks = await readJson('weeks.json', {});
  weeks[payload.weekStart] = payload;
  const byIndex = await readJson('week-index.json', {});
  byIndex[payload.week] = payload.weekStart;
  await writeJson('snapshots-by-date.json', snapshots);
  if (fresh.length) await writeJson('changes.json', [...changes, ...fresh]);
  await writeJson('weeks.json', weeks);
  await writeJson('week-index.json', byIndex);
  return fresh.length;
}

/** 실패 시 쓸 마지막 정상 자료. 지난주 자료를 이번 주로 착각하지 않도록 주 시작일로 확인. @param {1|2} week */
async function lastGood(week) {
  const weeks = await readJson('weeks.json', {});
  const expected = computedWeekStart(week);
  if (expected && weeks[expected]) return weeks[expected];
  const idx = (await readJson('week-index.json', {}))[week];
  if (idx && weeks[idx] && expected && idx >= expected) return weeks[idx];
  return null;
}

/** @param {1|2} week @param {{force?: boolean}} [opt] */
export async function getWeek(week, { force = false } = {}) {
  const hit = memory.get(week);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && (age < CACHE_TTL_MS && !force || force && age < FORCE_MIN_GAP_MS)) return { ...hit.payload, cache: 'memory' };
  if (inflight.has(week)) return inflight.get(week);

  const job = (async () => {
    try {
      const payload = FIXTURE ? await loadFixture(week) : await fetchComciganWeek(week);
      if (!payload.days?.length || !payload.days.some((d) => d.lessonCount > 0)) throw new Error('컴시간 응답에 수업이 하나도 없습니다 (미게시 또는 형식 변경).');
      if (!FIXTURE) {
        try { payload.newChanges = await persist(payload); } catch (e) { payload.storageWarning = `변경 이력 저장 실패: ${e.message}`; }
      }
      memory.set(week, { at: Date.now(), payload });
      return payload;
    } catch (e) {
      const message = e?.cause?.message ? `${e.message} (${e.cause.message})` : e?.message || String(e);
      console.error(`[timetable] week=${week} 조회 실패:`, message);
      const cached = FIXTURE ? null : await lastGood(week).catch(() => null);
      if (cached) return { ...cached, stale: true, error: message, cache: 'saved' };
      return { ok: false, week, weekStart: computedWeekStart(week), error: message, fetchedAt: new Date().toISOString() };
    } finally { inflight.delete(week); }
  })();
  inflight.set(week, job);
  return job;
}

/** @param {{scope?: string}} [opt] */
export async function listChanges({ scope = 'all' } = {}) {
  const changes = await readJson('changes.json', []);
  const thisWeek = computedWeekStart(1), nextWeek = computedWeekStart(2);
  const filtered = changes.filter((c) => scope === 'this' ? c.weekStart === thisWeek : scope === 'next' ? c.weekStart === nextWeek : true);
  return filtered.sort((a, b) => (b.date + String(b.period).padStart(2, '0')).localeCompare(a.date + String(a.period).padStart(2, '0')));
}
