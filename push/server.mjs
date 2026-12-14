import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import webpush from 'web-push';
import { hash, validClass, validSubscription, collectEvents, eligible } from './core.mjs';

const origin='https://sinhee4253-source.github.io';
const appUrl=origin+'/inha-alrimi/';
const feed=appUrl+'data/';
const { VAPID_PUBLIC_KEY:publicKey,VAPID_PRIVATE_KEY:privateKey,VAPID_SUBJECT:contact }=process.env;
if(!publicKey||!privateKey||!contact)throw Error('Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT');
webpush.setVapidDetails(contact,publicKey,privateKey);
const file=process.env.DB_PATH||'./private/push.sqlite';
mkdirSync(dirname(file),{recursive:true,mode:0o700});
const db=new DatabaseSync(file);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS subs(id TEXT PRIMARY KEY,endpoint TEXT UNIQUE NOT NULL,subscription TEXT NOT NULL,cls TEXT NOT NULL,created INTEGER NOT NULL,touched INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS sent(sub TEXT NOT NULL,event TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(sub,event),FOREIGN KEY(sub) REFERENCES subs(id) ON DELETE CASCADE)');
const q=(s)=>db.prepare(s);
const tokenOk=t=>typeof t==='string'&&/^[A-Za-z0-9_-]{43}$/.test(t);
const maxSubs=Math.max(1,Math.min(10000,Number(process.env.MAX_SUBS)||500));
const limits=new Map();
const rate=(key,max=30)=>{const now=Date.now();if(limits.size>10000)limits.clear();const p=limits.get(key);if(!p||now-p.at>60000){limits.set(key,{at:now,n:1});return true}return ++p.n<=max};
let lastPoll=0,lastSuccess=0,running=false;
async function fetchJson(name){const r=await fetch(feed+name+'?t='+Date.now(),{signal:AbortSignal.timeout(15000),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('feed');const value=await r.json();if(!value||typeof value!=='object')throw Error('feed shape');return value}
async function poll(){
 if(running)return;running=true;lastPoll=Date.now();
 try{
  const [classes,official]=await Promise.allSettled([fetchJson('classes.json'),fetchJson('official.json')]);
  if(classes.status!=='fulfilled'&&official.status!=='fulfilled')return;
  const events=collectEvents(classes.value,official.value);
  const now=Date.now();
  q('DELETE FROM subs WHERE touched < ?').run(now-180*86400000);
  q('DELETE FROM sent WHERE at < ?').run(now-30*86400000);
  for(const sub of q('SELECT * FROM subs').all()){
   const known=new Set(q('SELECT event FROM sent WHERE sub=?').all(sub.id).map(x=>x.event));
   for(const e of eligible(events,sub.cls,sub.created,known).slice(0,10)){
    try{
     const current=q('SELECT cls FROM subs WHERE id=?').get(sub.id);if(!current||current.cls!==e.cls)break;
     const msg=JSON.stringify({type:'timetable-change',id:e.id,cls:e.cls,date:e.date,period:e.period,before:e.before,after:e.after});
     await webpush.sendNotification(JSON.parse(sub.subscription),msg,{TTL:3600,urgency:'high',topic:e.id.slice(0,32),timeout:12000});
     q('INSERT OR IGNORE INTO sent VALUES(?,?,?)').run(sub.id,e.id,Date.now());
    }catch(err){if([404,410].includes(err?.statusCode)){q('DELETE FROM subs WHERE id=?').run(sub.id);break}}
   }
  }
  lastSuccess=Date.now();
 }catch{console.warn('Push polling did not finish; will retry on next interval.')}finally{running=false}
}
const send=(res,status,json)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(json))};
async function body(req){if(!String(req.headers['content-type']||'').startsWith('application/json'))throw Error('content-type');let n=0,parts=[];for await(const c of req){n+=c.length;if(n>8192)throw Error('size');parts.push(c)}return JSON.parse(Buffer.concat(parts).toString('utf8'))}
const server=http.createServer(async(req,res)=>{
 const o=req.headers.origin;
 if(o&&o!==origin)return send(res,403,{error:'origin'});
 if(o===origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET,POST,DELETE,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type,Authorization')}
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
 const path=new URL(req.url,'http://localhost').pathname;
 if(req.method==='GET'&&path==='/health')return send(res,200,{ok:true,lastPoll,lastSuccess});
 if(req.method==='GET'&&path==='/key')return send(res,200,{publicKey});
 if(o!==origin)return send(res,403,{error:'origin'});
 if(!rate(req.socket.remoteAddress||'unknown'))return send(res,429,{error:'rate'});
 const token=String(req.headers.authorization||'').replace(/^Bearer /,'');
 if(!tokenOk(token))return send(res,401,{error:'token'});
 const id=hash(token);
 try{
  if(req.method==='DELETE'&&path==='/subscription'){q('DELETE FROM subs WHERE id=?').run(id);return send(res,200,{ok:true})}
  if(req.method==='POST'&&path==='/subscription'){
   const v=await body(req);if(!validClass(v.cls)||!validSubscription(v.subscription))return send(res,400,{error:'invalid subscription'});
   const sub={endpoint:v.subscription.endpoint,keys:{p256dh:v.subscription.keys.p256dh,auth:v.subscription.keys.auth}};
   const existing=q('SELECT id,cls,endpoint,created FROM subs WHERE id=?').get(id);
   const owner=q('SELECT id FROM subs WHERE endpoint=?').get(sub.endpoint);
   if(owner&&owner.id!==id)return send(res,409,{error:'endpoint already registered'});
   if(!existing&&q('SELECT count(*) AS n FROM subs').get().n>=maxSubs)return send(res,503,{error:'capacity'});
   const now=Date.now(),created=existing?.cls===v.cls&&existing?.endpoint===sub.endpoint?existing.created:now;
   q('INSERT INTO subs VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET endpoint=excluded.endpoint,subscription=excluded.subscription,cls=excluded.cls,created=excluded.created,touched=excluded.touched').run(id,sub.endpoint,JSON.stringify(sub),v.cls,created,now);
   return send(res,200,{ok:true,cls:v.cls});
  }
  if(req.method==='GET'&&path==='/subscription'){const s=q('SELECT cls,touched FROM subs WHERE id=?').get(id);return send(res,s?200:404,s?{ok:true,cls:s.cls}:{error:'missing'})}
  return send(res,404,{error:'not found'});
 }catch{return send(res,400,{error:'request failed'})}
});
server.requestTimeout=15000;server.headersTimeout=10000;
server.listen(Number(process.env.PORT)||8080,()=>{console.log('Push service started');poll()});
setInterval(poll,120000).unref();
