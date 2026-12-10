// @ts-check
// 나이스 교육정보 개방 포털 학사일정(SchoolSchedule) 조회.
// 인증키 없이 호출하면 "샘플" 모드로 한 번에 최대 5건만 돌려준다. 이전에 '10건 중 5건만, 페이지를 바꿔도
// 같은 결과'가 나온 이유가 이것으로 보인다. 그래서:
//  1) NEIS_API_KEY 환경변수(비밀 저장소)가 있으면 키로 월 전체를 한 번에 받는다.
//  2) 키가 없으면 기간을 잘게 나눠(월→주→일) 각 구간 건수가 list_total_count와 일치할 때만 완전한 것으로 본다.
//     요청 수 상한을 두고, 상한에 걸리면 '부분 조회'로 표시한다. 결과는 6시간 캐시.
import { monthRange, addDays, fromCompactYmd, isYmd } from '../shared/kst-date.js';

export const NEIS_SCHOOL = { office: 'E10', code: '7310085', name: '인하대학교사범대학부속고등학교' };
const BASE = 'https://open.neis.go.kr/hub/SchoolSchedule';
const SAMPLE_LIMIT = 5;
const MAX_REQUESTS = 40;
const CACHE_MS = 6 * 3600_000;
/** @type {Map<string, {at:number, value:any}>} */ const cache = new Map();

/** @param {string} from @param {string} to @param {string|undefined} key */
async function query(from, to, key) {
  const u = new URL(BASE);
  if (key) u.searchParams.set('KEY', key);
  u.searchParams.set('Type', 'json');
  u.searchParams.set('pIndex', '1');
  u.searchParams.set('pSize', key ? '1000' : String(SAMPLE_LIMIT));
  u.searchParams.set('ATPT_OFCDC_SC_CODE', NEIS_SCHOOL.office);
  u.searchParams.set('SD_SCHUL_CODE', NEIS_SCHOOL.code);
  u.searchParams.set('AA_FROM_YMD', from.replaceAll('-', ''));
  u.searchParams.set('AA_TO_YMD', to.replaceAll('-', ''));
  const res = await fetch(u, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`나이스 응답 오류 HTTP ${res.status}`);
  const body = await res.json();
  if (body?.RESULT?.CODE === 'INFO-200') return { total: 0, rows: [] };   // 해당 자료 없음
  if (body?.RESULT?.CODE) throw new Error(`나이스 오류 ${body.RESULT.CODE}: ${body.RESULT.MESSAGE}`);
  const head = body?.SchoolSchedule?.[0]?.head;
  const code = head?.[1]?.RESULT?.CODE;
  if (code && code !== 'INFO-000') throw new Error(`나이스 오류 ${code}: ${head[1].RESULT.MESSAGE}`);
  const total = Number(head?.[0]?.list_total_count);
  const rows = body?.SchoolSchedule?.[1]?.row || [];
  if (!Number.isFinite(total)) throw new Error('나이스 응답 형식을 해석하지 못했습니다.');
  return { total, rows };
}

/** @param {any} r */
export function toEvent(r) {
  const date = fromCompactYmd(r.AA_YMD);
  if (!date) return null;
  const grades = [['ONE_GRADE_EVENT_YN', 1], ['TW_GRADE_EVENT_YN', 2], ['THREE_GRADE_EVENT_YN', 3]]
    .filter(([k]) => r[k] === 'Y').map(([, g]) => g);
  return {
    date, title: String(r.EVENT_NM || '').trim() || '(제목 없음)', detail: String(r.EVENT_CNTNT || '').trim() || null,
    dayType: String(r.SBTR_DD_SC_NM || '').trim() || null,   // 예: 휴업일, 공휴일, 해당없음
    grades, appliesToGrade1: grades.length ? grades.includes(1) : null,   // null = 원본에 학년 정보 없음
    source: '나이스 교육정보 개방 포털', loadedAt: r.LOAD_DTM || null,
  };
}

/** 기간 분할 조회 (키 없을 때). @param {string} from @param {string} to */
async function splitQuery(from, to, budget, out) {
  if (budget.left <= 0) { out.incomplete.push(`${from}~${to}`); return; }
  budget.left--;
  const { total, rows } = await query(from, to, undefined);
  if (rows.length >= total) { out.rows.push(...rows); return; }
  if (from === to) { out.rows.push(...rows); out.incomplete.push(from); return; }   // 하루에 6건 이상
  // 반으로 나눈다
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000);
  const mid = /** @type {string} */ (addDays(from, Math.floor(days / 2)));
  await splitQuery(from, mid, budget, out);
  await splitQuery(/** @type {string} */ (addDays(mid, 1)), to, budget, out);
}

/** @param {string} ym 'YYYY-MM' */
export async function getMonthSchedule(ym) {
  const range = monthRange(ym);
  if (!range) return { ok: false, error: 'month=YYYY-MM 형식이 필요합니다.' };
  const hit = cache.get(ym);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ...hit.value, cache: 'memory' };
  const key = process.env.NEIS_API_KEY || undefined;
  try {
    let rows, complete, incomplete = [], requests = 1, expected = null;
    if (key) {
      const r = await query(range[0], range[1], key);
      rows = r.rows; expected = r.total; complete = rows.length >= r.total;
    } else {
      const out = { rows: [], incomplete: [] }, budget = { left: MAX_REQUESTS };
      await splitQuery(range[0], range[1], budget, out);
      rows = out.rows; incomplete = out.incomplete; complete = incomplete.length === 0; requests = MAX_REQUESTS - budget.left;
    }
    const seen = new Set();
    const events = rows.map(toEvent).filter((e) => e && isYmd(e.date)).filter((e) => {
      const k = `${e.date}|${e.title}`; if (seen.has(k)) return false; seen.add(k); return true;
    }).sort((a, b) => a.date.localeCompare(b.date));
    const value = {
      ok: true, month: ym, school: NEIS_SCHOOL, events, complete, incompleteRanges: incomplete,
      mode: key ? '인증키' : '인증키 없음(샘플 5건 제한, 기간 분할 조회)', requests, expectedTotal: expected,
      source: '나이스 교육정보 개방 포털 SchoolSchedule', verifyUrl: 'https://open.neis.go.kr/', schoolSite: 'https://inha.icehs.kr/',
      fetchedAt: new Date().toISOString(),
    };
    cache.set(ym, { at: Date.now(), value });
    return value;
  } catch (e) {
    const message = e?.cause?.message ? `${e.message} (${e.cause.message})` : e?.message || String(e);
    if (hit) return { ...hit.value, stale: true, error: message };
    return { ok: false, month: ym, error: message, verifyUrl: 'https://open.neis.go.kr/', schoolSite: 'https://inha.icehs.kr/' };
  }
}
