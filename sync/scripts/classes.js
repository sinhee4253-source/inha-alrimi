// Collect public timetable for all published classes, reusing one raw response per week.
import fs from 'node:fs';
import { SCHOOL, setupProxy, parseGrid, parseHeaderDays, verifyWeekStart, extractWeekStart, normalizeWeek, parseTime } from '../server/comcigan.js';
import { computedWeekStart, addDays } from '../shared/kst-date.js';
import { detectChanges } from '../server/timetable.js';
const output=process.argv[2]||'data/classes.json';
let previous={classes:{}};
try{previous=JSON.parse(fs.readFileSync(output,'utf8'))}catch{}
const classes=structuredClone(previous.classes||{});
for(const c of Object.values(classes)){c.weekStatus={1:'failed',2:'failed'};c.weekHealth={};}
const attemptedAt=new Date().toISOString(), failures=[];
const cutoff=addDays(computedWeekStart(1),-28);
const published=new Set();
const attemptedWeeks=new Set();
const stats={1:{expected:0,success:0,empty:0,wrongDate:0,error:0},2:{expected:0,success:0,empty:0,wrongDate:0,error:0}};
let succeeded=0;
try{
  await setupProxy();
  const Page=(await import(new URL('./loader.js',import.meta.resolve('parse-comcigan')).href)).default;
  for(const week of [1,2]){
    let page;
    try{
      page=await Page.load();
      const raw=await page.data(SCHOOL.comciganCode,week);
      attemptedWeeks.add(week);
      for(let grade=1;grade<=3;grade++){
        const count=Number(raw['학급수']?.[grade])-Number(raw['가상학급수']?.[grade]||0);
        if(!Number.isInteger(count)||count<1||count>30){failures.push('학년 목록 미수신: '+grade);continue}
        for(let room=1;room<=count;room++){
          const key=grade+'-'+room; if(week===1)published.add(key);
          stats[week].expected++;
          const c=classes[key]??={weeks:{},items:[]};
          try{
            const html=page.render(raw,grade,room);
            const current=parseGrid(html),original=parseGrid(page.render(raw,grade,room,true));
            let updated=null;try{updated=String(page.modifiedAt(raw)||'')||null}catch{}
            const expected=computedWeekStart(week), headers=parseHeaderDays(html);
            const headerStart=verifyWeekStart(expected,headers), rawStart=extractWeekStart(raw,week);
            const start=headerStart||rawStart;
            if(headers.length===5&&!headerStart){stats[week].wrongDate++;throw Error('주차 날짜 확인 실패')}
            if(start&&start!==expected){stats[week].wrongDate++;throw Error('요청 주차와 게시 주차 불일치')}
            if(!start){stats[week].wrongDate++;throw Error('게시 주차 확인 불가')}
            const p=normalizeWeek({current,original,week,weekStart:start,times:(raw['일과시간']||[]).map(parseTime),sourceUpdatedAt:updated});
            if(!p.days.some(d=>d.lessonCount>0)){stats[week].empty++;throw Error('공개 자료에 수업 없음(미게시 가능)')}
            const prev=c.weeks[p.weekStart];
            const snapshots=Object.fromEntries((prev?.days||[]).map(d=>[d.date,d]));
            const known=new Set((c.items||[]).map(x=>x.key));
            const fresh=detectChanges(p,snapshots).filter(x=>!known.has(x.key)).map(x=>({...x,detectedAt:attemptedAt,weekStart:p.weekStart}));
            c.items=[...(c.items||[]),...fresh].slice(-300);
            c.weeks[p.weekStart]={source:p.source,fetchedAt:p.fetchedAt,sourceUpdatedAt:p.sourceUpdatedAt,periods:p.periods,days:p.days};
            c.weekStatus??={1:'failed',2:'failed'};c.weekStatus[week]='ok';c.weekHealth??={};c.weekHealth[p.weekStart]={status:'ok',checkedAt:attemptedAt};c.checkedAt=attemptedAt;succeeded++;stats[week].success++;
          }catch(e){c.weekStatus??={1:'failed',2:'failed'};c.weekStatus[week]='failed';c.weekHealth??={};c.weekHealth[computedWeekStart(week)]={status:'failed',checkedAt:attemptedAt,reason:String(e.message||e)};if(!/미게시 가능|주차/.test(String(e.message||e)))stats[week].error++;failures.push(key+' week'+week+': '+String(e.message||e))}
        }
      }
    }catch(e){failures.push('week'+week+': '+String(e.message||e))}
    finally{page?.dispose()}
  }
}catch(e){failures.push(String(e.message||e))}
for(const c of Object.values(classes)){for(const d of Object.keys(c.weeks||{}))if(d<cutoff)delete c.weeks[d];c.weekStatus??={};for(const week of [1,2])if(!attemptedWeeks.has(week))c.weekStatus[week]='failed';c.status=[1,2].every(w=>c.weekStatus[w]==='ok')?'ok':Object.keys(c.weeks||{}).length?'stale':'unavailable';c.reason=c.status==='ok'?null:'일부 주차 최신 자료 미수신 · 저장본 유지';c.weekHealth??={};for(const w of [1,2]){const d=computedWeekStart(w);c.weekHealth[d]??={status:'failed',checkedAt:attemptedAt,reason:'학급 자료 수신 실패'}}}
const payload={generatedAt:attemptedAt,status:failures.length?(succeeded?'partial':'stale'):'ok',failures,stats,published:published.size?[...published]:(previous.published||[]),classes};
const stable=x=>JSON.stringify(x,(k,v)=>['generatedAt','checkedAt','fetchedAt'].includes(k)?undefined:v);
if(stable(payload)!==stable(previous)||Date.now()-(Date.parse(previous.generatedAt)||0)>50*60e3){const tmp=output+'.tmp';fs.writeFileSync(tmp,JSON.stringify(payload));fs.renameSync(tmp,output)}
console.log('학급별 자료 성공 '+succeeded+'건, 실패 '+failures.length+'건');
console.log('Week summary:',JSON.stringify(stats));
if(failures.length)console.warn(failures.join('\n'));
