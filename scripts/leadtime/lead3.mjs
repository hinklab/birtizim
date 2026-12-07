import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire('D:/EduSystem/printflow/package.json')
const { createClient } = require('@supabase/supabase-js')
const env = Object.fromEntries(fs.readFileSync('D:/EduSystem/printflow/.env.local','utf8').split(/\r?\n/).filter(l=>/^[A-Z0-9_]+=/.test(l)).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1).trim().replace(/^"|"$/g,'')]))
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY)
const TZ=5*3600e3
const q=(a,p)=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);const i=(s.length-1)*p;const lo=Math.floor(i),hi=Math.ceil(i);return s[lo]+(s[hi]-s[lo])*(i-lo)}
const r1=n=>n==null?'—':Math.round(n*10)/10
// 1) Faollik soatlari va hafta kunlari (work_logs + stage history)
const {data:h}=await db.from('order_stage_history').select('changed_at').limit(5000)
const {data:w}=await db.from('work_logs').select('created_at,track,order_id,voided_at').limit(5000)
const ev=[...h.map(x=>x.changed_at),...w.map(x=>x.created_at)].map(t=>new Date(Date.parse(t)+TZ))
const hours={},days={}
for(const d of ev){hours[d.getUTCHours()]=(hours[d.getUTCHours()]||0)+1;days[d.getUTCDay()]=(days[d.getUTCDay()]||0)+1}
console.log('Soat bo\'yicha hodisalar:',Object.entries(hours).map(([k,v])=>`${k}:${v}`).join(' '))
console.log('Hafta kuni (0=Yak):',JSON.stringify(days))
// 2) tracks_started shakli va ish boshlanish → tugash (har ish turi)
const {data:o}=await db.from('orders').select('id,order_number,tracks_started,created_at').not('tracks_started','is',null).limit(300)
console.log('tracks_started namunasi:',JSON.stringify(o.find(x=>x.tracks_started&&Object.keys(x.tracks_started).length)?.tracks_started))
const started={};for(const x of o)for(const [t,v] of Object.entries(x.tracks_started||{})){const at=typeof v==='string'?v:(v&&(v.at||v.started_at));if(at)started[x.id+'|'+t]=Date.parse(at)}
const dur={}
for(const l of w){if(l.voided_at)continue;const s=started[l.order_id+'|'+l.track];if(!s)continue;const m=(Date.parse(l.created_at)-s)/60000;if(m>=0&&m<24*60)(dur[l.track]||=[]).push(m)}
console.log('Ish boshlandi → Bajarildi (daqiqa, kalendar):');for(const [t,v] of Object.entries(dur))console.log(' ',t.padEnd(12),'n',v.length,'median',r1(q(v,.5)),'p75',r1(q(v,.75)),'p90',r1(q(v,.9)))
console.log('boshlanishi belgilangan juftlar:',Object.keys(started).length,'| work_logs:',w.length)
// 3) Kun oxirida ochiq qolgan (tunab qolgan) buyurtmalar ulushi: bosmaga kirgan kunida chiqqanmi
const {data:hh}=await db.from('order_stage_history').select('order_id,stage,changed_at').order('changed_at').limit(5000)
const by={};for(const x of hh)(by[x.order_id]||=[]).push(x)
let same=0,next=0,more=0
for(const hs of Object.values(by)){const p=hs.find(x=>x.stage==='print'),c=hs.find(x=>x.stage==='cutting');if(!p||!c)continue;const d1=new Date(Date.parse(p.changed_at)+TZ).toISOString().slice(0,10),d2=new Date(Date.parse(c.changed_at)+TZ).toISOString().slice(0,10);if(d1===d2)same++;else if((Date.parse(d2)-Date.parse(d1))/864e5===1)next++;else more++}
console.log('Bosma: shu kuni chiqdi',same,'| ertasi',next,'| undan keyin',more)
// bosmaga kirgan soat → shu kuni chiqish ehtimoli
const g={};for(const hs of Object.values(by)){const p=hs.find(x=>x.stage==='print'),c=hs.find(x=>x.stage==='cutting');if(!p||!c)continue;const hr=new Date(Date.parse(p.changed_at)+TZ).getUTCHours();const k=hr<12?'<12':hr<15?'12-15':'15+';const sd=new Date(Date.parse(p.changed_at)+TZ).toISOString().slice(0,10)===new Date(Date.parse(c.changed_at)+TZ).toISOString().slice(0,10);(g[k]||=[0,0]);g[k][sd?0:1]++}
console.log('Bosmaga kirgan soat → [shu kuni, keyin]:',JSON.stringify(g))
// 4) navbat: bosmaga kirgan paytda bosmada nechta buyurtma bor edi ↔ bosma vaqti
const ivs=Object.values(by).map(hs=>{const p=hs.find(x=>x.stage==='print'),c=hs.find(x=>x.stage==='cutting');return p?[Date.parse(p.changed_at),c?Date.parse(c.changed_at):Date.now()]:null}).filter(Boolean)
const pts=ivs.filter(i=>i[1]<Date.now()-1000).map(i=>({queue:ivs.filter(j=>j[0]<i[0]&&j[1]>i[0]).length,hrs:(i[1]-i[0])/3600e3}))
const qb={};for(const p of pts){const k=p.queue<=5?'0-5':p.queue<=12?'6-12':'13+';(qb[k]||=[]).push(p.hrs)}
console.log('Navbat (kirgan paytda bosmadagi buyurtmalar) → bosma kalendar soati median:',Object.entries(qb).map(([k,v])=>`${k}: ${r1(q(v,.5))} (n=${v.length})`).join(' | '))
