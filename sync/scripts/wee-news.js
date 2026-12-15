import fs from 'node:fs/promises';
import {load} from 'cheerio';
const SOURCE='https://www.wee.go.kr/board?bbsId=BOARD00001&menuKey=OqsCyukvsk';
export function parseBoard(html){
 const $=load(html),items=[];
 $('tr').each((_,tr)=>{const cells=$(tr).find('td');if(cells.length<3)return;const texts=cells.toArray().map(c=>$(c).text().replace(/\s+/g,' ').trim());const date=texts.find(x=>/^\d{4}-\d{2}-\d{2}$/.test(x));if(!date)return;const title=texts[1];if(!title||title.length<4||title.length>300)return;items.push({id:date+':'+title,title,date,url:SOURCE,source:'위(Wee) 프로젝트'})});
 return [...new Map(items.map(x=>[x.id,x])).values()].slice(0,20)
}
if(process.argv[2]){
 const output=process.argv[2];const response=await fetch(SOURCE,{signal:AbortSignal.timeout(25000),headers:{'User-Agent':'Wee-Alrimi/0.7 (public notice reader)'}});if(!response.ok)throw Error('HTTP '+response.status);
 const items=parseBoard(await response.text());if(!items.length)throw Error('No verified board rows; old data retained');
 const tmp=output+'.tmp';await fs.writeFile(tmp,JSON.stringify({status:'ok',source:SOURCE,checkedAt:new Date().toISOString(),items},null,2));await fs.rename(tmp,output);console.log('Public notices fetched:',items.length);
}