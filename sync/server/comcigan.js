// @ts-check
// 컴시간 학생용 공개 시간표 조회 + 정규화.
// parse-comcigan@1.8.0의 공개 API(timetable())는 빈 교시를 flatMap으로 지워 버려서
// 중간 교시가 비면 이후 교시 번호가 한 칸씩 당겨진다. 그래서 같은 패키지의 페이지 로더를
// 직접 써서 교시 번호를 보존한다. 로더를 못 찾으면 공개 API로 대체하고 그 사실을 표시한다.
import { load } from 'cheerio';
import { isYmd, isHHmm, addDays, weekDates, computedWeekStart, WEEKDAYS_KO } from '../shared/kst-date.js';

// 컴시간은 http://comci.net:4082 (일반 HTTP)이다. HTTPS CONNECT만 받는 프록시 뒤에서는
// HTTP 요청도 CONNECT 터널로 보내야 한다. HTTPS_PROXY가 있을 때만 적용 (Replit 등 프록시 없는 곳은 그대로).
let proxyReady = false;
export async function setupProxy() {
  if (proxyReady) return; proxyReady = true;
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!proxy) return;
  const [{ default: axios }, { HttpsProxyAgent }] = await Promise.all([import('axios'), import('https-proxy-agent')]);
  axios.defaults.httpAgent = new HttpsProxyAgent(proxy);
  axios.defaults.httpsAgent = new HttpsProxyAgent(proxy);
  axios.defaults.proxy = false;
}

export const SCHOOL = { comciganCode: 22123, name: '인하대학교사범대학부속고등학교', grade: 1, classNum: 7 };
const TIMEOUT_MS = 20_000;

/** @template T @param {Promise<T>} p @param {number} ms @returns {Promise<T>} */
function withTimeout(p, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`컴시간 응답 시간 초과 (${ms / 1000}초)`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * 컴시간 렌더 HTML → [교시][요일] 셀. 빈 칸도 자리 유지.
 * @param {string} html
 * @returns {{changed:boolean, item?: {subject:string, teacher:string}}[][]}
 */
export function parseGrid(html) {
  const $ = load(html);
  return $('tr').toArray()
    .filter((row) => $(row).children('td.교시').length && $(row).children('td').length === 6)
    // 머리글 행('교시 | 월(7) | 화(8) ...')도 td.교시를 가지므로 숫자로 시작하는 교시 행만 남긴다.
    // (parse-comcigan 1.8.0은 이 행을 1교시로 세어서 교시 번호가 한 칸 밀린다.)
    .filter((row) => /^\s*\d+/.test($(row).children('td.교시').first().text()))
    .map((row) => $(row).children('td').slice(1).toArray().map((cell) => {
      const parts = ($(cell).html() || '').split(/<br\s*\/?\s*>/i).map((p) => load(p).text().trim());
      return {
        changed: $(cell).hasClass('변경'),
        item: parts.length >= 2 && parts[0] ? { subject: parts[0].replace(/^[A-Z]_/, ''), teacher: parts[1] || '' } : undefined,
      };
    }));
}

/** 머리글 '월(7)'에서 날짜(일) 숫자 5개. 없으면 []. @param {string} html */
export function parseHeaderDays(html) {
  const $ = load(html);
  const row = $('tr').toArray().find((r) => /^\s*교시\s*$/.test($(r).children('td.교시').first().text()));
  if (!row) return [];
  return $(row).children('td').slice(1).toArray().map((c) => Number(($(c).text().match(/\((\d{1,2})\)/) || [])[1])).filter(Number.isFinite);
}

/** 계산한 주 시작일을 머리글 날짜로 검증. 맞으면 그 날짜, ±1주가 맞으면 보정, 아니면 null. */
export function verifyWeekStart(computed, headerDays) {
  if (!isYmd(computed) || headerDays.length !== 5) return null;
  for (const shift of [0, 7, -7]) {
    const start = addDays(computed, shift);
    if (weekDates(start).every((d, i) => Number(d.slice(8)) === headerDays[i])) return start;
  }
  return null;
}

/** '1(08:40)' → '08:40'. 해석 불가면 null (예외 없음). @param {unknown} v */
export function parseTime(v) {
  const m = typeof v === 'string' ? v.match(/^\s*\d+\s*\(\s*(\d{1,2}:\d{2})\s*\)/) : null;
  if (!m) return null;
  const hhmm = m[1].padStart(5, '0');
  return isHHmm(hhmm) ? hhmm : null;
}

/**
 * 원본 자료에서 그 주 시작일(월요일)을 찾는다. 형식이 다르면 null.
 * 컴시간 자료에는 보통 '시작일'(YYYY-MM-DD)과 '일자자료'([[주차, 'YY-MM-DD ~ YY-MM-DD'], ...])가 있다.
 * @param {Record<string, unknown>} raw @param {number} week
 */
export function extractWeekStart(raw, week) {
  const ranges = raw?.['일자자료'];
  if (Array.isArray(ranges)) {
    const hit = ranges.find((r) => Array.isArray(r) && Number(r[0]) === week);
    const m = hit && typeof hit[1] === 'string' ? hit[1].match(/(\d{2,4})-(\d{2})-(\d{2})/) : null;
    if (m) {
      const y = m[1].length === 2 ? `20${m[1]}` : m[1];
      const s = `${y}-${m[2]}-${m[3]}`;
      if (isYmd(s)) return s;
    }
  }
  const start = raw?.['시작일'];
  if (week === 1 && isYmd(start)) return start;
  if (week === 2 && isYmd(start)) return addDays(start, 7);
  return null;
}

/**
 * 정규화. 화면은 이 형태만 믿으면 된다.
 * @param {{current: ReturnType<typeof parseGrid>, original: ReturnType<typeof parseGrid>, times: (string|null)[],
 *   weekStart: string|null, week: 1|2, sourceUpdatedAt?: string|null, periodAligned?: boolean, now?: number}} input
 */
export function normalizeWeek({ current, original, times, weekStart, week, sourceUpdatedAt = null, periodAligned = true, now = Date.now() }) {
  const startSource = isYmd(weekStart) ? 'comcigan' : 'computed';  // comcigan = 원본 머리글 날짜로 확인됨
  const start = isYmd(weekStart) ? weekStart : computedWeekStart(week, now);
  const dates = weekDates(/** @type {string} */ (start));
  // 7교시까지는 항상 칸을 보여 주되, 원본에 8교시 이상 수업이 있으면 반영.
  const lastPeriodWithLesson = current.reduce((acc, row, i) => (row.some((c) => c?.item) ? i + 1 : acc), 0);
  const shown = Math.max(7, lastPeriodWithLesson);
  const periods = Array.from({ length: shown }, (_, i) => ({ period: i + 1, start: times[i] ?? null }));
  const days = dates.map((date, d) => {
    const lessons = periods.map(({ period }) => {
      const cell = current[period - 1]?.[d];
      const before = original[period - 1]?.[d]?.item;
      if (!cell?.item) {
        // 원본 자료에 그 칸이 존재하지만 수업이 없음 → 'none'. 원본에 행 자체가 없으면 'missing'.
        return { period, status: current[period - 1] ? 'none' : 'missing', subject: null, teacher: null, changed: false, original: null };
      }
      const changed = Boolean(cell.changed);
      return {
        period, status: 'lesson', subject: cell.item.subject, teacher: cell.item.teacher || null, changed,
        original: changed && before ? { subject: before.subject, teacher: before.teacher || null } : changed ? { subject: null, teacher: null } : null,
      };
    });
    return { date, weekday: WEEKDAYS_KO[d + 1], lessonCount: lessons.filter((l) => l.status === 'lesson').length, lessons };
  });
  return {
    ok: true, week, weekStart: start, weekStartSource: startSource, periodAligned,
    school: SCHOOL, source: '컴시간 알리미 (학생용 공개 시간표)', sourceUpdatedAt,
    periods, days, fetchedAt: new Date(now).toISOString(), stale: false, fixture: false,
  };
}

/** 실제 컴시간 조회. 실패 시 예외. @param {1|2} week */
export async function fetchComciganWeek(week) {
  await setupProxy();
  let Page;
  try {
    // 패키지 exports에 loader가 없으므로 해석된 진입점 기준 상대 경로로 불러온다.
    const entry = import.meta.resolve('parse-comcigan');
    Page = (await import(new URL('./loader.js', entry).href)).default;
  } catch { Page = null; }

  if (Page) {
    const page = await withTimeout(Page.load(), TIMEOUT_MS);
    try {
      const raw = await withTimeout(page.data(SCHOOL.comciganCode, week), TIMEOUT_MS);
      const classes = raw['학급수']?.[SCHOOL.grade] - (raw['가상학급수']?.[SCHOOL.grade] ?? 0);
      if (!Number.isFinite(classes) || SCHOOL.classNum > classes) throw new Error('컴시간 자료에서 1학년 7반을 찾지 못했습니다.');
      const html = page.render(raw, SCHOOL.grade, SCHOOL.classNum);
      const current = parseGrid(html);
      const original = parseGrid(page.render(raw, SCHOOL.grade, SCHOOL.classNum, true));
      if (!current.length) throw new Error('컴시간 시간표 표를 해석하지 못했습니다.');
      let updated = null;
      try { const v = page.modifiedAt(raw); updated = v == null ? null : String(v); } catch { /* 선택 정보 */ }
      return normalizeWeek({
        current, original, week,
        times: (Array.isArray(raw['일과시간']) ? raw['일과시간'] : []).map(parseTime),
        weekStart: extractWeekStart(raw, week) || verifyWeekStart(computedWeekStart(week), parseHeaderDays(html)), sourceUpdatedAt: updated,
      });
    } finally { page.dispose(); }
  }

  // 대체 경로: 공개 API. 빈 교시가 사라지므로 periodAligned=false로 표시.
  const { default: Comcigan } = await import('parse-comcigan');
  const r = await withTimeout(new Comcigan(SCHOOL.comciganCode).timetable({ grade: SCHOOL.grade, classNum: SCHOOL.classNum, week }), TIMEOUT_MS);
  const maxLen = Math.max(0, ...r.timetable.map((d) => d.items.length));
  const current = Array.from({ length: maxLen }, (_, p) => r.timetable.map((d) => {
    const it = d.items[p];
    return it ? { changed: Boolean(it.original), item: { subject: it.subject, teacher: it.teacher } } : { changed: false, item: undefined };
  }));
  const original = Array.from({ length: maxLen }, (_, p) => r.timetable.map((d) => {
    const it = d.items[p];
    return { changed: false, item: it?.original ? { subject: it.original.subject, teacher: it.original.teacher } : undefined };
  }));
  return normalizeWeek({ current, original, week, times: r.times.map((t) => (isHHmm(t) ? t.padStart(5, '0') : null)), weekStart: null, periodAligned: false });
}
