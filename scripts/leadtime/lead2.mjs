import fs from 'node:fs'
const rows = JSON.parse(fs.readFileSync(new URL('./leadtime_rows.json', import.meta.url)))
const TZ=5*3600e3
function wh(a,b){if(!(b>a))return 0;let t=a,h=0;while(t<b){const d=new Date(t+TZ);const ds=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())-TZ;const s=ds+9*3600e3,e=ds+18*3600e3;if(d.getUTCDay()!==0){const f=Math.max(t,s),to=Math.min(b,e);if(to>f)h+=(to-f)/3600e3}t=ds+864e5}return h}
const q=(a,p)=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);const i=(s.length-1)*p;const lo=Math.floor(i),hi=Math.ceil(i);return s[lo]+(s[hi]-s[lo])*(i-lo)}
const r1=n=>n==null?'—':Math.round(n*10)/10
// Bosma bosqichi: varaq soni bo'yicha
const g={}
for(const r of rows){if(!(r.tPrint&&r.tCut))continue;const sheets=Math.ceil((r.pages||100)/2)*r.qty;const k=sheets<=150?'≤150 varaq':sheets<=1000?'151-1000':sheets<=5000?'1001-5000':'5000+';(g[k]||=[]).push(wh(r.tPrint,r.tCut))}
console.log('Bosma → keyingi (ish soati) varaq bo\'yicha:');for(const [k,v] of Object.entries(g))console.log(' ',k.padEnd(12),'n',v.length,'median',r1(q(v,.5)),'p75',r1(q(v,.75)),'p90',r1(q(v,.9)))
// Hozirgi algoritm (capacity.ts) — riso, printerlar standart (cover 3, riso 1)
const alg=(pages,qty)=>{const inner=Math.ceil(Math.ceil(pages/2)*0.025*qty)+20;const cover=Math.max(1,Math.ceil(Math.ceil(qty*0.167)/3));const tot=30+60+Math.max(cover,inner)+(qty*5+15)+qty*5+60;return {min:tot,days:Math.max(1,Math.ceil(tot/540))}}
const done=rows.filter(r=>r.tReady)
const cmp=done.map(r=>{const a=alg(r.pages||100,r.qty);return {algH:a.min/60,real:wh(r.c,r.tReady),days:a.days}})
console.log('\nHozirgi algoritm taxmini (soat): median',r1(q(cmp.map(c=>c.algH),.5)),'| haqiqiy median',r1(q(cmp.map(c=>c.real),.5)))
console.log('Algoritm "kerakli ish kuni":',Object.entries(cmp.reduce((m,c)=>(m[c.days]=(m[c.days]||0)+1,m),{})).map(([k,v])=>`${k} kun: ${v}`).join(', '))
console.log('Haqiqatda 1 ish kunidan (9 soat) ko\'p ketganlar:',cmp.filter(c=>c.real>9).length,'/',cmp.length,'| 2 kundan (18 soat) ko\'p:',cmp.filter(c=>c.real>18).length)
// Yaratilish soati bo'yicha
const hg={};for(const r of done){const h=new Date(r.c+TZ).getUTCHours();const k=h<12?'09-12':h<15?'12-15':'15-18+';(hg[k]||=[]).push(wh(r.c,r.tReady))}
console.log('\nYaratilgan soati → tayyorgacha (ish soati):');for(const [k,v] of Object.entries(hg))console.log(' ',k,'n',v.length,'median',r1(q(v,.5)),'p90',r1(q(v,.9)))
// Kunlik bir vaqtda faol buyurtmalar (yuklama)
const days=[...new Set(rows.map(r=>new Date(r.c+TZ).toISOString().slice(0,10)))].sort();console.log('\nKun bo\'yicha yaratilgan:',days.map(d=>d+' '+rows.filter(r=>new Date(r.c+TZ).toISOString().slice(0,10)===d).length).join(' | '))
