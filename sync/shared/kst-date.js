// @ts-check
// 한국 시간(Asia/Seoul) 기준 날짜 유틸리티. 브라우저와 서버에서 같이 쓴다.
//
// 원칙
// - "날짜만" 의미하는 값은 항상 'YYYY-MM-DD' 문자열로 다룬다. Date 객체로 바꾸지 않는다.
// - 교시 시작 시각 'HH:mm'은 시각 문자열일 뿐이다. new Date('08:40') 처럼 날짜로 해석하지 않는다.
//   (이렇게 하면 Invalid Date가 되고 toISOString()/date-fns format()이 "Invalid time value"를 던진다.)
// - 이 파일의 어떤 함수도 예외를 던지지 않는다. 잘못된 입력에는 null 또는 대체 문자열을 돌려준다.

export const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HHMM_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** @param {unknown} v @returns {v is string} */
export function isYmd(v) {
  if (typeof v !== 'string') return false;
  const m = YMD_RE.exec(v);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

/** @param {unknown} v @returns {v is string} */
export function isHHmm(v) {
  return typeof v === 'string' && HHMM_RE.test(v);
}

/** @param {number} y @param {number} m 1~12 */
export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 유효한 타임스탬프(ISO 문자열/숫자/Date)인지. @param {unknown} v */
export function isValidTimestamp(v) {
  if (v === null || v === undefined || v === '') return false;
  // 'HH:mm'이나 날짜 없는 문자열, '2026-02-30'처럼 JS가 다음 달로 넘겨 버리는 날짜는 거부
  if (typeof v === 'string') {
    const str = String(v);
    if (HHMM_RE.test(str) || !/^\d{4}-\d{2}-\d{2}/.test(str) || !isYmd(str.slice(0, 10))) return false;
  }
  const t = v instanceof Date ? v.getTime() : typeof v === 'number' || typeof v === 'string' ? new Date(v).getTime() : NaN;
  return Number.isFinite(t);
}

/**
 * 지금 순간의 한국 날짜 'YYYY-MM-DD'.
 * @param {Date | number} [now]
 */
export function todayKST(now = Date.now()) {
  const t = now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(t)) return null;
  // KST는 서머타임이 없으므로 +9시간 고정 오프셋이 정확하다. Intl 지원 여부와 무관하게 동작.
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
}

/** @param {Date | number} [now] 한국 시각 'HH:mm' */
export function nowHHmmKST(now = Date.now()) {
  const t = now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(t)) return null;
  return new Date(t + 9 * 3600_000).toISOString().slice(11, 16);
}

/** @param {string} ymd @param {number} n @returns {string | null} */
export function addDays(ymd, n) {
  if (!isYmd(ymd) || !Number.isFinite(n)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0=일 ... 6=토. @param {string} ymd */
export function weekdayOf(ymd) {
  if (!isYmd(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** 그 날짜가 속한 주의 월요일. 일요일은 직전 월요일. @param {string} ymd */
export function mondayOf(ymd) {
  const wd = weekdayOf(ymd);
  if (wd === null) return null;
  return addDays(ymd, -((wd + 6) % 7));
}

/** 월요일부터 금요일까지 5일. @param {string} weekStart */
export function weekDates(weekStart) {
  if (!isYmd(weekStart)) return [];
  return [0, 1, 2, 3, 4].map((i) => /** @type {string} */ (addDays(weekStart, i)));
}

/** '12.07' 같은 짧은 표기. 잘못된 값이면 fallback. @param {unknown} ymd */
export function formatMD(ymd, fallback = '--.--') {
  if (!isYmd(ymd)) return fallback;
  return `${ymd.slice(5, 7)}.${ymd.slice(8, 10)}`;
}

/** '12월 7일 (월)' @param {unknown} ymd */
export function formatKoreanDate(ymd, fallback = '날짜 미확인') {
  if (!isYmd(ymd)) return fallback;
  const wd = weekdayOf(ymd);
  return `${+ymd.slice(5, 7)}월 ${+ymd.slice(8, 10)}일 (${WEEKDAYS_KO[wd ?? 0]})`;
}

/**
 * 타임스탬프를 한국 시각 '12.10 오후 3:05' 형태로. 잘못된 값이면 fallback.
 * @param {unknown} ts
 */
export function formatTimestampKST(ts, fallback = '시각 미확인') {
  if (!isValidTimestamp(ts)) return fallback;
  const t = new Date(/** @type {any} */ (ts)).getTime();
  const k = new Date(t + 9 * 3600_000).toISOString(); // 안전: t가 유한함을 확인함
  const h = +k.slice(11, 13), mi = k.slice(14, 16);
  const ampm = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${k.slice(5, 7)}.${k.slice(8, 10)} ${ampm} ${h12}:${mi}`;
}

/**
 * 'YYYYMMDD' (나이스 형식) → 'YYYY-MM-DD'. @param {unknown} v
 */
export function fromCompactYmd(v) {
  if (typeof v !== 'string' || !/^\d{8}$/.test(v)) return null;
  const s = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
  return isYmd(s) ? s : null;
}

/** 'YYYY-MM' 검증 후 [첫날, 말일]. @param {unknown} ym */
export function monthRange(ym) {
  if (typeof ym !== 'string' || !/^\d{4}-\d{2}$/.test(ym)) return null;
  const y = +ym.slice(0, 4), m = +ym.slice(5, 7);
  if (m < 1 || m > 12) return null;
  return [`${ym}-01`, `${ym}-${String(daysInMonth(y, m)).padStart(2, '0')}`];
}

/** 'YYYY-MM'에 n개월 더하기. @param {string} ym @param {number} n */
export function addMonths(ym, n) {
  if (!monthRange(ym)) return null;
  const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * 컴시간 주차 → 그 주 월요일 (계산값). 주말(토·일)에는 '이번 주'가 막 끝난 주의 월요일이다.
 * 컴시간 원본이 시작일을 주면 그 값을 우선 사용하고, 이 값은 대체용으로만 쓴다.
 * @param {1|2} week @param {Date|number} [now]
 */
export function computedWeekStart(week, now = Date.now()) {
  const today = todayKST(now);
  if (!today) return null;
  const mon = mondayOf(today);
  return mon ? addDays(mon, (week - 1) * 7) : null;
}
