import { createHash } from 'node:crypto';
export const hash=s=>createHash('sha256').update(s).digest('hex');
export const dayKst=(t=Date.now())=>new Date(t+9*3600000).toISOString().slice(0,10);
export const validClass=s=>typeof s==='string'&&/^[123]-(?:[1-9]|[12][0-9]|30)$/.test(s);
const pushHosts=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','notify.windows.com'];
export function validSubscription(s){
  if(!s||typeof s.endpoint!=='string'||s.endpoint.length>2048)return false;
  try{const u=new URL(s.endpoint);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!pushHosts.some(h=>u.hostname===h||(h==='notify.windows.com'&&u.hostname.endsWith('.'+h))))return false}catch{return false}
  return typeof s.keys?.p256dh==='string'&&/^[A-Za-z0-9_-]{87}$/.test(s.keys.p256dh)&&typeof s.keys?.auth==='string'&&/^[A-Za-z0-9_-]{22}$/.test(s.keys.auth);
}
const clean=s=>String(s||'').trim().slice(0,80);
const subject=x=>clean(x?.subject)||'수업 없음';
const teacher=x=>clean(x?.teacher);
export function collectEvents(data,official,now=Date.now()){
 const start=dayKst(now),end=dayKst(now+13*86400000),map=new Map();
 function add(cls,items){
  if(!validClass(cls)||!Array.isArray(items))return;
  for(const x of items){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(x?.date||'')||x.date<start||x.date>end||!Number.isInteger(x.period)||x.period<1||x.period>12)continue;
   const seen=Date.parse(x.detectedAt);if(!Number.isFinite(seen)||seen>now+600000)continue;
   const before=subject(x.before),after=subject(x.after);
   const id=hash(JSON.stringify([cls,x.date,x.period,before,teacher(x.before),after,teacher(x.after)]));
   if(!map.has(id)||map.get(id).seen<seen)map.set(id,{id,cls,date:x.date,period:x.period,before,after,seen});
  }
 }
 for(const [cls,c] of Object.entries(data?.classes||{}))add(cls,c?.items);
 add('1-7',official?.docs?.['official/changes']?.items);
 return [...map.values()].sort((a,b)=>a.seen-b.seen);
}
export function eligible(events,cls,created,known){return events.filter(e=>e.cls===cls&&e.seen>created&&!known.has(e.id))}
