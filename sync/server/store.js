// @ts-check
// 아주 단순한 JSON 파일 저장소. Replit에서는 같은 인터페이스로 PostgreSQL(timetable_snapshots,
// timetable_changes)로 바꿀 수 있다. 쓰기는 임시 파일 → rename 으로 원자적으로 처리한다.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';

const DIR = process.env.DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
let chain = Promise.resolve();

/** @param {string} name */
export async function readJson(name, fallback) {
  try { return JSON.parse(await readFile(path.join(DIR, name), 'utf8')); } catch { return fallback; }
}

/** 직렬화된 쓰기 (동시 요청 시 덮어쓰기 경합 방지). @param {string} name @param {unknown} value */
export function writeJson(name, value) {
  const run = chain.then(async () => {
    await mkdir(DIR, { recursive: true });
    const file = path.join(DIR, name);
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(value, null, 1));
    await rename(tmp, file);
  });
  chain = run.catch(() => {});
  return run;
}
