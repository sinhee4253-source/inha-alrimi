import webpush from 'web-push';
import { hash, validClass, validSubscription, collectEvents, eligible } from '../core.mjs';
const origin='https://sinhee4253-source.github.io';
const feed=origin+'/inha-alrimi/data/';
const db=(e,s,...args)=>e.DB.prepare(s).bind(...args);
const validToken=t=>/^[A-Za-z0-9_-]{43}$/.test(t);
const keyOk=e=>typeof e.VAPID_PUBLIC_KEY==='string'&&typeof e.VAPID_PRIVATE_KEY==='string'&&typeof e.VAPID_SUBJECT==='string';
function response(req,status,data){
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 if(req.headers.get('Origin')===origin)Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Methods':'GET,POST,DELETE,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization'});
 return new Response(status===204?null:JSON.stringify(data),{status,headers});
}
async function jsonBody(req){
 if(!req.headers.get('Content-Type')?.startsWith('application/json'))throw Error('content type');
 const reader=req.body?.getReader();if(!reader)throw Error('body');
 const decoder=new TextDecoder();let text='',size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>8192)throw Error('size');text+=decoder.decode(value,{stream:true})}return JSON.parse(text+decoder.decode())}finally{await reader.cancel().catch(()=>{})}
}
async function api(req,e){
 const out=(status,data)=>response(req,status,data),o=req.headers.get('Origin'),path=new URL(req.url).pathname;
 if(o&&o!==origin)return out(403,{error:'origin'});
 if(req.method==='OPTIONS')return out(o===origin?204:403,null);
 if(req.method==='GET'&&path==='/health'){
  const row=await db(e,"SELECT value FROM meta WHERE key='lastSuccess'").first();
  return out(keyOk(e)?200:503,{ok:keyOk(e),lastSuccess:row?.value||0});
 }
 if(req.method==='GET'&&path==='/key')return out(keyOk(e)?200:503,keyOk(e)?{publicKey:e.VAPID_PUBLIC_KEY}:{error:'keys not configured'});
 if(o!==origin)return out(403,{error:'origin'});
 const token=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');
 if(!validToken(token))return out(401,{error:'token'});
 const id=hash(token);
 if(path!=='/subscription')return out(404,{error:'not found'});
 if(req.method==='GET'){
  const s=await db(e,'SELECT cls FROM subs WHERE id=?',id).first();
  return out(s?200:404,s?{ok:true,cls:s.cls}:{error:'missing'});
 }
 if(req.method==='DELETE'){
  await db(e,'DELETE FROM subs WHERE id=?',id).run();return out(200,{ok:true});
 }
 if(req.method==='POST'){
  if(!keyOk(e))return out(503,{error:'keys not configured'});
  const v=await jsonBody(req);
  if(!validClass(v.cls)||!validSubscription(v.subscription))return out(400,{error:'invalid subscription'});
  const s={endpoint:v.subscription.endpoint,keys:{p256dh:v.subscription.keys.p256dh,auth:v.subscription.keys.auth}};
  const owner=await db(e,'SELECT id FROM subs WHERE endpoint=?',s.endpoint).first();
  if(owner&&owner.id!==id)return out(409,{error:'endpoint already registered'});
  const now=Date.now(),cap=Math.max(1,Math.min(10,Number(e.MAX_SUBS)||10));
  await db(e,'INSERT INTO subs SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM subs WHERE id=?) OR (SELECT COUNT(*) FROM subs) < ? ON CONFLICT(id) DO UPDATE SET endpoint=excluded.endpoint,subscription=excluded.subscription,cls=excluded.cls,created=CASE WHEN subs.cls=excluded.cls AND subs.endpoint=excluded.endpoint THEN subs.created ELSE excluded.created END,touched=excluded.touched',id,s.endpoint,JSON.stringify(s),v.cls,now,now,id,cap).run();
  const saved=await db(e,'SELECT cls FROM subs WHERE id=?',id).first();
  return out(saved?200:503,saved?{ok:true,cls:saved.cls}:{error:'capacity'});
 }
 return out(405,{error:'method'});
}
async function feedJson(name){
 const r=await fetch(feed+name+'?t='+Date.now(),{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('feed');return r.json();
}
async function poll(e){
 if(!keyOk(e))return;
 const now=Date.now(),cut=now-30*86400000;
 // Atomic lease prevents overlapping scheduled runs.
 const lease=await db(e,"INSERT INTO meta VALUES('lease',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE meta.value < ? RETURNING value",now+4*60000,now).first();
 if(!lease)return;
 try{
  await db(e,'DELETE FROM subs WHERE touched<?',now-180*86400000).run();
  await db(e,'DELETE FROM sent WHERE at<?',cut).run();
  const {results:subs}=await db(e,'SELECT * FROM subs LIMIT 10').all();
  if(!subs.length){await db(e,"INSERT INTO meta VALUES('lastSuccess',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",now).run();return}
  const [a,b]=await Promise.allSettled([feedJson('classes.json'),feedJson('official.json')]);
  if(a.status!=='fulfilled'&&b.status!=='fulfilled')return;
  const events=collectEvents(a.value,b.value,now);
  let attempted=0;
  for(const sub of subs){
   if(attempted>=2)break;
   const {results:rows}=await db(e,'SELECT event FROM sent WHERE sub=?',sub.id).all();
   const known=new Set(rows.map(r=>r.event));
   for(const event of eligible(events,sub.cls,sub.created,known)){
    if(attempted>=2)break;
    attempted++;
    const current=await db(e,'SELECT cls FROM subs WHERE id=?',sub.id).first();
    if(current?.cls!==event.cls)break;
    try{
      const payload=JSON.stringify({type:'timetable-change',id:event.id,cls:event.cls,date:event.date,period:event.period,before:event.before,after:event.after});
      const details=webpush.generateRequestDetails(JSON.parse(sub.subscription),payload,{vapidDetails:{subject:e.VAPID_SUBJECT,publicKey:e.VAPID_PUBLIC_KEY,privateKey:e.VAPID_PRIVATE_KEY},TTL:3600,urgency:'high',topic:event.id.slice(0,32)});
      const r=await fetch(details.endpoint,{method:details.method,headers:details.headers,body:details.body,redirect:'error',signal:AbortSignal.timeout(12000)});
      if(r.ok)await db(e,'INSERT OR IGNORE INTO sent VALUES(?,?,?)',sub.id,event.id,Date.now()).run();
      else if(r.status===404||r.status===410){await db(e,'DELETE FROM subs WHERE id=?',sub.id).run();break}
    }catch{ /* retry later; never print keys or endpoints */ }
   }
  }
  await db(e,"INSERT INTO meta VALUES('lastSuccess',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",Date.now()).run();
 }finally{await db(e,"DELETE FROM meta WHERE key='lease' AND value=?",lease.value).run()}
}
export default {
 async fetch(req,env){try{return await api(req,env)}catch{return response(req,503,{error:'temporarily unavailable'})}},
 async scheduled(event,env,ctx){ctx.waitUntil(poll(env))}
};
