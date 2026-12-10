// @ts-check
// 컴시간·나이스 실데이터를 받아 앱 저장소(아티팩트 db)에 넣을 문서를 만든다.
// 사용: DATA_DIR=/mnt/project-files/inha-alrimi/data node scripts/sync.js > /tmp/docs.json
// 출력: { docs: { "official/timetable": {...}, "official/changes": {...}, "official/schedule-YYYY-MM": {...} }, summary }
// 변경 감지·스냅샷은 DATA_DIR(공유 폴더)에 저장되어 다음 실행과 비교된다.
import { getWeek, listChanges } from '../server/timetable.js';
import { getMonthSchedule } from '../server/neis.js';
import { readJson } from '../server/store.js';
import { getMeals } from '../server/meal.js';
import { todayKST, addMonths, addDays, computedWeekStart } from '../shared/kst-date.js';

const now = new Date().toISOString();
const summary = [];
const docs = {};

// 1) 시간표
const weeks = {};
let failed = 0;
for (const w of /** @type {(1|2)[]} */ ([1, 2])) {
  const p = await getWeek(w, { force: true });
  if (!p.ok) { failed++; summary.push(`week${w} 실패: ${p.error}`); continue; }
  if (p.stale) { failed++; summary.push(`week${w} 최신 조회 실패(저장본 사용): ${p.error}`); }
  else summary.push(`week${w} ${p.weekStart} 수업 ${p.days.map((d) => d.lessonCount).join(',')} 변경표시 ${p.days.flatMap((d) => d.lessons.filter((l) => l.changed)).length} 새 이력 ${p.newChanges ?? 0}${p.storageWarning ? ' ' + p.storageWarning : ''}`);
}
// 저장된 주(지난주 포함, 최근 4주 + 다음 주)를 함께 싣는다.
const stored = await readJson('weeks.json', {});
const oldest = addDays(/** @type {string} */ (computedWeekStart(1)), -28);
for (const [ws, p] of Object.entries(stored)) {
  if (oldest && ws < oldest) continue;
  weeks[ws] = {
    source: p.source, fetchedAt: p.fetchedAt, sourceUpdatedAt: p.sourceUpdatedAt, weekStartSource: p.weekStartSource,
    periods: p.periods, days: p.days.map((d) => ({ date: d.date, lessons: d.lessons })),
  };
}
docs['official/timetable'] = { status: failed ? (Object.keys(weeks).length ? 'stale' : 'unavailable') : 'ok', checkedAt: now, reason: failed ? summary.filter((s) => /실패/.test(s)).join(' / ') : null, weeks };

// 2) 변경 이력 (최근 300건)
const changes = (await listChanges({ scope: 'all' })).slice(0, 300);
docs['official/changes'] = { items: changes, updatedAt: now };

// 3) 학사일정: 이번 달, 다음 달 (SYNC_NEIS=0이면 3·4 생략)
const NEIS = process.env.SYNC_NEIS !== '0';
const ym = /** @type {string} */ (todayKST()).slice(0, 7);
for (const m of NEIS ? [ym, /** @type {string} */ (addMonths(ym, 1))] : []) {
  const s = await getMonthSchedule(m);
  if (!s.ok) { summary.push(`학사일정 ${m} 실패: ${s.error}`); continue; }
  docs[`official/schedule-${m}`] = {
    month: m, events: s.events.map(({ date, title, dayType, grades }) => ({ date, title, dayType, grades })),
    complete: s.complete, total: s.expectedTotal ?? s.events.length, received: s.events.length,
    note: s.complete ? null : `누락 가능 구간: ${s.incompleteRanges.join(', ')}`, fetchedAt: s.fetchedAt, source: `${s.source} (${s.mode}, 요청 ${s.requests}회)`,
  };
  summary.push(`학사일정 ${m}: ${s.events.length}건 ${s.complete ? '완전' : '부분'} (요청 ${s.requests}회)`);
}

// 4) 급식: 이번 주 월요일 ~ 다음 주 금요일
if (NEIS) try {
  const m = await getMeals(/** @type {string} */ (computedWeekStart(1)), /** @type {string} */ (addDays(/** @type {string} */ (computedWeekStart(2)), 4)));
  docs['official/meals'] = m;
  summary.push(`급식 ${m.from}~${m.to}: ${m.count}끼 ${m.complete ? '완전' : '부분'}`);
} catch (e) { summary.push(`급식 실패: ${e.message}`); }

process.stdout.write(JSON.stringify({ docs, summary }));
