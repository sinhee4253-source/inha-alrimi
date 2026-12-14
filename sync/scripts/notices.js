import fs from 'node:fs';
import { load } from 'cheerio';
import { pathToFileURL } from 'node:url';
export const boards={
 notice:'https://inha.icehs.kr/boardCnts/list.do?boardID=221208&m=03&s=inhahs',
 letter:'https://inha.icehs.kr/boardCnts/list.do?boardID=221209&m=0302&page=1&searchType=S&type=main'
};
export function parseBoard(html,url){
 const $=load(html), items=[];
 $('table tr').each((_,row)=>{
   const cells=$(row).children('td');
   if(cells.length<4)return;
   const number=$(cells[0]).text().trim();
   if(!/^\d+$|^(공지|필독)$/.test(number))return;
   const title=$(cells[1]).find('a').first().text().replace(/\s+/g,' ').trim()||$(cells[1]).text().replace(/\s+/g,' ').trim();
   const date=cells.toArray().map(c=>$(c).text().trim()).find(t=>/^\d{4}-\d{2}-\d{2}$/.test(t));
   if(!date||!title)return;
   let link=url;
   const href=$(cells[1]).find('a').first().attr('href');
   if(href){try{const u=new URL(href,url);if(u.origin===new URL(url).origin&&/\/boardCnts\/(view|viewBoard)\.do$/.test(u.pathname))link=u.href}catch{}}
   items.push({id:number+':'+date+':'+title,title,date,pinned:!(/^\d+$/.test(number)),url:link});
 });
 if(!items.length)throw Error('공개 게시판 목록을 확인하지 못함');
 return items.slice(0,12);
}
async function run(){
 const out=process.argv[2]||'data/notices.json';
 let old={boards:{}};try{old=JSON.parse(fs.readFileSync(out,'utf8'))}catch{}
 const result={boards:{...old.boards},checkedAt:new Date().toISOString()};
 for(const [kind,url] of Object.entries(boards)){
   const prev=old.boards?.[kind];
   if(prev?.status==='ok'&&Date.now()-Date.parse(prev.fetchedAt)<6*3600e3&&!process.env.FORCE_NOTICES)continue;
   try{
     const r=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{'User-Agent':'InhaAlrimi/3.0 public notice index'}});
     if(!r.ok)throw Error('HTTP '+r.status);
     if(new URL(r.url).origin!==new URL(url).origin)throw Error('외부 사이트 이동');
     const items=parseBoard(await r.text(),url);
     result.boards[kind]={status:'ok',source:url,items,fetchedAt:new Date().toISOString()};
   }catch(e){result.boards[kind]={...prev,source:url,items:prev?.items||[],status:prev?.items?.length?'stale':'unavailable',error:String(e.message||e)}}
 }
 if(JSON.stringify(result.boards)!==JSON.stringify(old.boards)){
   fs.writeFileSync(out+'.tmp',JSON.stringify(result));fs.renameSync(out+'.tmp',out);
 }
 console.log(Object.entries(result.boards).map(([k,v])=>k+': '+v.status+' '+v.items.length).join('\n'));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run();
