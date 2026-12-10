// @ts-check
// 나이스 급식식단정보(mealServiceDietInfo). 인증키 없으면 한 번에 5건이라 기간을 나눠 받는다.
import { addDays, fromCompactYmd } from '../shared/kst-date.js';
import { NEIS_SCHOOL } from './neis.js';

const BASE = 'https://open.neis.go.kr/hub/mealServiceDietInfo';

/** @param {string} from @param {string} to */
async function query(from, to) {
  const key = process.env.NEIS_API_KEY;
  const u = new URL(BASE);
  if (key) u.searchParams.set('KEY', key);
  for (const [k, v] of Object.entries({ Type: 'json', pIndex: '1', pSize: key ? '1000' : '5', ATPT_OFCDC_SC_CODE: NEIS_SCHOOL.office, SD_SCHUL_CODE: NEIS_SCHOOL.code, MLSV_FROM_YMD: from.replaceAll('-', ''), MLSV_TO_YMD: to.replaceAll('-', '') })) u.searchParams.set(k, v);
  const res = await fetch(u, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`나이스 급식 HTTP ${res.status}`);
  const body = await res.json();
  if (body?.RESULT?.CODE === 'INFO-200') return { total: 0, rows: [] };
  if (body?.RESULT?.CODE) throw new Error(`나이스 급식 오류 ${body.RESULT.CODE}`);
  const total = Number(body?.mealServiceDietInfo?.[0]?.head?.[0]?.list_total_count);
  if (!Number.isFinite(total)) throw new Error('나이스 급식 응답 형식을 해석하지 못했습니다.');
  return { total, rows: body.mealServiceDietInfo[1]?.row || [] };
}

/** '-혼합잡곡밥 (5)<br/>-배추김치 (9)' → ['혼합잡곡밥', '배추김치'] @param {unknown} s */
export function dishes(s) {
  return String(s || '').split(/<br\s*\/?>/i).map((d) => d.replace(/^[\s*-]+/, '').replace(/\s*\([\d.\s]+\)\s*$/, '').trim()).filter(Boolean);
}

/** @param {string} from @param {string} to */
export async function getMeals(from, to) {
  const out = [], missing = [], budget = { left: 30 };
  async function split(a, b) {
    if (budget.left-- <= 0) { missing.push(`${a}~${b}`); return; }
    const { total, rows } = await query(a, b);
    if (rows.length >= total) { out.push(...rows); return; }
    if (a === b) { out.push(...rows); missing.push(a); return; }
    const n = Math.round((Date.parse(b) - Date.parse(a)) / 864e5), mid = /** @type {string} */ (addDays(a, Math.floor(n / 2)));
    await split(a, mid); await split(/** @type {string} */ (addDays(mid, 1)), b);
  }
  await split(from, to);
  const days = {};
  for (const r of out) {
    const date = fromCompactYmd(r.MLSV_YMD);
    if (!date) continue;
    (days[date] ||= []).push({ type: String(r.MMEAL_SC_NM || '급식'), dishes: dishes(r.DDISH_NM), cal: String(r.CAL_INFO || '') || null });
  }
  for (const d of Object.values(days)) d.sort((a, b) => ['조식', '중식', '석식'].indexOf(a.type) - ['조식', '중식', '석식'].indexOf(b.type));
  return { from, to, days, complete: missing.length === 0, missing, count: out.length, source: '나이스 급식식단정보', fetchedAt: new Date().toISOString() };
}
