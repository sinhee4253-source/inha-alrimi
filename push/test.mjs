import test from 'node:test';
import assert from 'node:assert/strict';
import { collectEvents, eligible, validSubscription, validClass, dayKst } from './core.mjs';
const now=Date.parse('2026-12-14T02:00:00Z');
const e={date:'2026-12-14',period:2,before:{subject:'수학',teacher:'A'},after:{subject:'영어',teacher:'B'},detectedAt:new Date(now-1000).toISOString()};
test('class filters and baseline prevent old or cross-class push',()=>{
 const items=collectEvents({classes:{'1-7':{items:[e,{...e,key:'different'}]},'2-1':{items:[e]},'1-8':{items:[{...e,date:'2026-12-13'}]}}},{docs:{'official/changes':{items:[e]}}},now);
 assert.equal(items.length,2);
 const own=eligible(items,'1-7',now-2000,new Set());
 assert.equal(own.length,1);
 assert.equal(eligible(items,'1-7',now,new Set()).length,0);
 assert.equal(eligible(items,'1-7',now-2000,new Set([own[0].id])).length,0);
});
test('allow only known HTTPS push services and valid keys',()=>{
 const sub={endpoint:'https://fcm.googleapis.com/fcm/send/example',keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}};
 assert.equal(validSubscription(sub),true);
 for(const endpoint of ['http://fcm.googleapis.com/x','https://fcm.googleapis.com.evil.test/x','https://127.0.0.1/x','https://fcm.googleapis.com@evil.test/x','https://fcm.googleapis.com:8443/x'])assert.equal(validSubscription({...sub,endpoint}),false);
 assert.equal(validSubscription({...sub,keys:{}}),false);
 assert.equal(validClass('1-7'),true);assert.equal(validClass('4-1'),false);
});
test('Korean date at UTC midnight boundary',()=>assert.equal(dayKst(Date.parse('2026-12-14T16:00:00Z')),'2026-12-15'));
