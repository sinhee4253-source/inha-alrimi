// GitHub Actions용: 컴시간은 매번, 나이스(학사일정·급식)는 6시간마다 새로 받아 data/official.json 을 만든다.
// 내용(시간표·변경·일정·급식)이 바뀌었거나 마지막 기록이 50분 넘게 지났을 때만 파일을 쓴다.
// 사용: DATA_DIR=sync/state node sync/scripts/pages.js data/official.json
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const out = process.argv[2];
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { docs: {} };
const neisAge = Math.min(...['official/meals', ...Object.keys(prev.docs).filter((k) => k.startsWith('official/schedule-'))]
  .map((k) => Date.parse(prev.docs[k]?.fetchedAt) || 0));
const needNeis = !(Date.now() - neisAge < 6 * 3600e3) || process.env.FORCE_NEIS === '1';
const res = JSON.parse(execFileSync(process.execPath, [new URL('./sync.js', import.meta.url).pathname], { env: { ...process.env, SYNC_NEIS: needNeis ? '1' : '0' }, maxBuffer: 64 << 20 }).toString());
const docs = { ...res.docs };
// Preserve last successful NEIS document when refresh fails; original fetchedAt remains visible.
for (const [k, v] of Object.entries(prev.docs)) if (k === 'official/meals' || k.startsWith('official/schedule-')) docs[k] ??= v;
if (needNeis) for (const [k,v] of Object.entries(docs)) if ((k==='official/meals'||k.startsWith('official/schedule-')) && !res.docs[k]) docs[k]={...v,stale:true};
const thisYm = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
for (const k of Object.keys(docs)) if (k.startsWith('official/schedule-') && k.slice(-7) < thisYm) delete docs[k];
const strip = (d) => JSON.stringify(d, (k, v) => (k === 'checkedAt' || k === 'updatedAt' || k === 'fetchedAt' ? undefined : v));
const same = strip(docs) === strip(prev.docs);
const fresh = Date.now() - (Date.parse(prev.generatedAt) || 0) < 50 * 60e3;
console.log(res.summary.join('\n'), `\n나이스 ${needNeis ? '새로 받음' : '저장본 사용'} · 내용 ${same ? '같음' : '바뀜'}`);
if (same && fresh) { console.log('기록 생략'); process.exit(0); }
fs.writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), docs }));
console.log('data/official.json 갱신');
