const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 let breakData=false, hits={};
 const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost'),p=url.pathname;
 hits[p]=(hits[p]||0)+1;
 if(p==='/wee/'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<title>Wee probe</title>Wee independent')}
 if(breakData&&p.includes('/data/')){res.writeHead(503);return res.end('offline simulation')}
 let f=path.join(process.cwd(),p.endsWith('/')?p+'index.html':p);
 if(!fs.existsSync(f)){res.writeHead(404);return res.end('missing')}
 let type=p.endsWith('.json')?'application/json':p.endsWith('.js')?'application/javascript':p.endsWith('.png')?'image/png':p.endsWith('.webmanifest')?'application/manifest+json':'text/html';
 res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(fs.readFileSync(f));
 }).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port+'/';
 let browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
 let ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2});
 await ctx.addInitScript(()=>{if(!localStorage.getItem('inha17.v1.tasks')){localStorage.setItem('inha17.v1.tasks',JSON.stringify([{id:'keep-test',title:'기존 과제 보존 검사',due:'2027-01-02',done:false,type:'hw',pri:'n'}]));localStorage.setItem('inha17.v1.seenVersion',JSON.stringify('5.0'));}});
 await ctx.route('https://cdn.jsdelivr.net/**',r=>r.abort());
 let page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date(JSON.parse(fs.readFileSync('data/official.json','utf8')).generatedAt));
 await page.goto(url);await page.getByRole('button',{name:'확인',exact:true}).click();
 await page.waitForFunction(()=>window.__public51.classes?.mode==='network'&&window.__public51.official?.mode==='network'&&window.__public51.notices?.mode==='network');
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
 await page.reload();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await page.waitForFunction(()=>window.__public51.classes?.mode==='network');
 assert(await page.getByText('기존 과제 보존 검사',{exact:true}).count()>0);
 await page.locator('nav [data-go="tt"]').click();
 await page.getByLabel('학교 학년').selectOption('2');
 await page.waitForFunction(()=>document.querySelector('.cg-t b')?.textContent.startsWith('2학년 '));
 console.log('Grade selection passed');
 await page.getByLabel('학교 반').selectOption('1');
 await page.waitForFunction(()=>document.querySelector('.cg-t b')?.textContent==='2학년 1반 시간표');
 console.log('Room selection passed');
 assert(await page.locator('.cg').count()===2);
 const primary=page.locator('.cg').first(),secondary=page.locator('.cg').last();
 assert(await secondary.locator('[data-wk]').first().isDisabled());
 await primary.locator('[data-wk="1"]').click();
 assert((await primary.locator('.cg-t').innerText()).includes('다음 주'));
 assert((await secondary.locator('.cg-t').innerText()).includes('이번 주'));
 await page.locator('.quick51 [data-v2="refresh"]').click();
 await page.waitForFunction(()=>document.getElementById('sync').textContent.includes('3종 수신 완료')); console.log('Online refresh passed');
 await page.locator('nav [data-go="more"]').click();
 await page.getByRole('heading',{name:'학교 자료 상태'}).waitFor();
 assert(await page.locator('.health51').count()===5);
 
 await page.locator('.health51').first().getByText(/수집 성공|수집 지연/).waitFor();
 breakData=true;
 await page.locator('#t-more [data-v2="refresh"]').click();
 await page.waitForFunction(()=>document.getElementById('sync').textContent.includes('0/3종 수신'));
 await page.waitForFunction(()=>[...document.querySelectorAll('.health51')].every(x=>x.textContent.includes('저장본'))); console.log('Offline refresh passed');
 await page.reload();
 await page.waitForFunction(()=>window.__public51.official?.mode==='cache'&&window.__public51.classes?.mode==='cache'&&window.__public51.notices?.mode==='cache');
 assert(await page.getByText('기존 과제 보존 검사',{exact:true}).count()>0);
 assert((await page.evaluate(()=>JSON.parse(localStorage.getItem('inha17.v1.v2.pref')))).grade===2);
 await page.locator('nav [data-go="tt"]').click();assert((await page.locator('.cg-t b').first().innerText()).includes('2학년 1반'));
 await page.goto(url+'wee/');assert(await page.title()==='Wee probe');
 assert.deepEqual(errors,[]);
 console.log('PASS: version notice, retained task, 3-source refresh, class selection, two-week comparison, 5 status rows, service worker cached data, offline reload, Wee routing; no uncaught JS errors',hits);
 } finally {await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
