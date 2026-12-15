import fs from 'node:fs/promises';
import {load} from 'cheerio';
import {pathToFileURL} from 'node:url';
export const SOURCE='https://inpei.ice.go.kr/iwee/na/ntt/selectNttList.do?bbsId=1666&mi=10033';
export function parseIncheon(html){
 const $=load(html),items=[];
 $('tr').each((_,tr)=>{
 const cells=$(tr).children('td');if(cells.length<4)return;
 const texts=cells.toArray().map(c=>$(c).text().replace(/\s+/g,' ').trim());
 const raw=texts.find(t=>/^\d{4}[.-]\d{2}[.-]\d{2}\.?$/.test(t));
 const title=texts[1],date=raw?.replace(/\.$/,'').replaceAll('.','-');
 if(!date||!title||title.length<4||title.length>300||!(/^\d+$|^공지$/.test(texts[0])))return;
 items.push({id:date+':'+title,title,date,url:SOURCE,source:'인천 통합 위센터',pinned:texts[0]==='공지'});
 });
 return [...new Map(items.map(x=>[x.id,x])).values()].slice(0,20);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const out=process.argv[2];if(!out)throw Error('Output path required');
 const res=await fetch(SOURCE,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'Wee-Alrimi/0.8 public bulletin reader'}});
 if(!res.ok)throw Error('HTTP '+res.status);
 const items=parseIncheon(await res.text());if(!items.length)throw Error('No valid public rows; previous file untouched');
 await fs.writeFile(out+'.tmp',JSON.stringify({status:'ok',source:SOURCE,checkedAt:new Date().toISOString(),items},null,2));await fs.rename(out+'.tmp',out);
 console.log('Incheon notices fetched:',items.length);
}