import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import webpush from 'web-push';

const dir=mkdtempSync(join(tmpdir(),'inha-worker-test-'));
const env={...process.env,CI:'true',WRANGLER_SEND_METRICS:'false'};
const cli=join(process.cwd(),'node_modules','wrangler','bin','wrangler.js');
const vars='.dev.vars';
if(existsSync(vars))throw Error('Refusing to overwrite existing local secrets');
const keys=webpush.generateVAPIDKeys();
let child,logs='';
try{
 const migration=spawnSync(process.execPath,[cli,'d1','migrations','apply','DB','--local','--persist-to',dir],{env,encoding:'utf8',input:'y\n',timeout:60000});
 assert.equal(migration.status,0,migration.stderr||migration.stdout);
 writeFileSync(vars,'VAPID_PUBLIC_KEY='+keys.publicKey+'\nVAPID_PRIVATE_KEY='+keys.privateKey+'\nVAPID_SUBJECT=mailto:test@example.invalid\n',{mode:0o600});
 child=spawn(process.execPath,[cli,'dev','--local','--ip','127.0.0.1','--port','8767','--persist-to',dir],{env,stdio:['ignore','pipe','pipe']});
 for(const stream of [child.stdout,child.stderr])stream.on('data',x=>{logs=(logs+String(x)).slice(-8000)});
 const base='http://127.0.0.1:8767';
 let ready=false;
 for(let i=0;i<90;i++){
  if(child.exitCode!==null)break;
  try{ready=(await fetch(base+'/health',{signal:AbortSignal.timeout(1500)})).ok;if(ready)break}catch{}
  await new Promise(r=>setTimeout(r,500));
 }
 assert.ok(ready,'Worker/D1 startup failed: '+logs.replaceAll(keys.privateKey,'[redacted]'));
 assert.equal((await (await fetch(base+'/key')).json()).publicKey,keys.publicKey);
 const origin='https://sinhee4253-source.github.io';
 const token=randomBytes(32).toString('base64url');
 const headers={Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/local-test',keys:{p256dh:keys.publicKey,auth:randomBytes(16).toString('base64url')}};
 const post=(h,cls='1-7',sub=subscription)=>fetch(base+'/subscription',{method:'POST',headers:h,body:JSON.stringify({cls,subscription:sub})});
 assert.equal((await post({...headers,Origin:'https://example.invalid'})).status,403);
 assert.equal((await post(headers,'1-7',{...subscription,endpoint:'https://127.0.0.1/'})).status,400);
 assert.equal((await post(headers)).status,200);
 assert.deepEqual(await (await fetch(base+'/subscription',{headers})).json(),{ok:true,cls:'1-7'});
 assert.equal((await post({...headers,Authorization:'Bearer '+randomBytes(32).toString('base64url')})).status,409);
 assert.equal((await post(headers,'2-1')).status,200);
 assert.deepEqual(await (await fetch(base+'/subscription',{headers})).json(),{ok:true,cls:'2-1'});
 assert.equal((await fetch(base+'/subscription',{method:'DELETE',headers})).status,200);
 assert.equal((await fetch(base+'/subscription',{headers})).status,404);
 console.log('Cloudflare local runtime + D1 migration + subscription lifecycle passed');
}finally{
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>{child.once('exit',r);setTimeout(r,3000).unref()})}
 rmSync(vars,{force:true});rmSync(dir,{recursive:true,force:true});
}
