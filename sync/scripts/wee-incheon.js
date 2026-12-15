import fs from 'node:fs/promises';
import {load} from 'cheerio';
import {pathToFileURL} from 'node:url';
export const SOURCE='https://inpei.ice.go.kr/iwee/na/ntt/selectNttList.do?bbsId=1666&mi=10033';
const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
function normalizeDate(s){
 const m=clean(s).match(/\b(\d{4})[.-](\d{1,2})[.-](\d{1,2})\.?/);
 if(!m)return null;
 const date=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
 const d=new Date(date+'T00:00:00Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date?date:null;
}
export function parseIncheon(html){
 const $=load(html),items=[];
 function add(title,date,id,pinned=false){
  if(!date||title.length<4||title.length>300)return;
  items.push({id:id||date+':'+title,title,date,url:SOURCE,source:'인천 통합 위센터',pinned});
 }
 // The live Centre News board is a gallery, not a table. Never execute onclick.
 $('#subContent a[onclick]').each((_,a)=>{
  const el=$(a),id=el.attr('onclick')?.match(/\bgoDetail\([^;]*?,\s*['"](\d+)['"]\s*\)/)?.[1];
  if(!id||!el.find('.date').length)return;
  const title=clean(el.attr('title')||el.find('p em').first().text());
  const date=normalizeDate(el.find('.date').first().text());
  add(title,date,'incheon:'+id);
 });
 // Preserve support for table-style layouts if the provider changes format.
 if(!items.length)$('tr').each((_,tr)=>{
  const cells=$(tr).children('td');if(cells.length<4)return;
  const texts=cells.toArray().map(c=>clean($(c).text()));
  if(!/^\d+$|^공지$/.test(texts[0]))return;
  const raw=texts.find(t=>/^\d{4}[.-]\d{1,2}[.-]\d{1,2}\.?$/.test(t));
  add(texts[1],normalizeDate(raw),null,texts[0]==='공지');
 });
 return [...new Map(items.map(x=>[x.id,x])).values()].slice(0,20);
}
async function write(out,data){await fs.writeFile(out+'.tmp',JSON.stringify(data,null,2));await fs.rename(out+'.tmp',out)}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const out=process.argv[2];if(!out)throw Error('Output path required');
 try{
  const res=await fetch(SOURCE,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'Wee-Alrimi/0.10 public bulletin reader'}});
  if(!res.ok)throw Error('HTTP '+res.status);
  const items=parseIncheon(await res.text());if(!items.length)throw Error('No valid public rows');
  const checkedAt=new Date().toISOString();
  await write(out,{status:'ok',source:SOURCE,checkedAt,lastAttemptAt:checkedAt,lastAttemptStatus:'ok',items});
  console.log('Incheon notices fetched:',items.length);
 }catch(e){
  let previous;try{previous=JSON.parse(await fs.readFile(out,'utf8'))}catch{}
  const valid=previous?.status==='ok'&&Array.isArray(previous.items)&&previous.items.length;
  await write(out,{...(valid?previous:{status:'error',source:SOURCE,items:[]}),lastAttemptAt:new Date().toISOString(),lastAttemptStatus:'error'});
  throw e;
 }
}