/* ================= helpers ================== */
const $ = id => document.getElementById(id);
const dirs = ['UP','DN'];
const DAYS = ['SUN','MON','TUE','WED','THU','FRI','SAT'];   // दिन के नाम (week के keys यही हैं)
const OFF = 14; // ★ बदलाव-बिंदु #3 : UP/DN track का आपस का फ़ासला map पर (px). 0 करने पर दोनों एक track पर आ जाएँगे
let ST, TT, M, SCH = {}, offsetSec = 0, dayOverride = null;
let selected = null; // default station JSON ("defaultStation") se aata hai = KKSO
/* ---- IST date / time ---- */
const istFmt = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'numeric',minute:'numeric',second:'numeric',hourCycle:'h23'});
function istParts(ms){
 const o = {};
 istFmt.formatToParts(new Date(ms)).forEach(x => o[x.type] = x.value);
 return o;
}
function istSec(){
 const o = istParts(Date.now());
 return (+o.hour)*3600 + (+o.minute)*60 + (+o.second);
}
const dateKey = ms => { const o = istParts(ms); return `${o.year}-${o.month}-${o.day}`; };
/* current context: seconds of day + weekday + date */
function nowCtx(){
 const ms = Date.now() + offsetSec*1000;
 const o = istParts(ms);
 let dow = o.weekday.slice(0,3).toUpperCase();
 if(dayOverride) dow = dayOverride;
 return {
 ms, dow, di: DAYS.indexOf(dow),
 sec: (+o.hour)*3600 + (+o.minute)*60 + (+o.second)
 };
}
function toSec(s){
 if(typeof s !== 'string') return null;
 const p = s.trim().split(':').map(Number);
 if(!p.length || p.some(isNaN)) return null;
 return p[0]*3600 + (p[1]||0)*60 + (p[2]||0);
}
const pad = n => String(n).padStart(2,'0');
function fmt(sec){ sec=((Math.round(sec)%86400)+86400)%86400; return pad(Math.floor(sec/3600))+':'+pad(Math.floor(sec%3600/60))+':'+pad(sec%60); }
function fmtCd(sec){
 sec = Math.max(0, Math.round(sec));
 const h=Math.floor(sec/3600), m=Math.floor(sec%3600/60), s=sec%60;
 return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
/* r = 1 (100%, full gap) -> green ... r = 0 -> dark red */
function cdColor(r){ return `hsl(${Math.round(120*r)},90%,${Math.round(40+16*r)}%)`; }
/* test: page_url?time=08:05:00 | page_url?day=SAT | page_url?day=MON&time=08:05:00 */
(function(){
 const qs = new URLSearchParams(location.search);
 const q = qs.get('time');
 if(q){ const t = toSec(q); if(t != null) offsetSec = t - istSec(); }
 const dd = (qs.get('day') || '').slice(0,3).toUpperCase();
 if(DAYS.includes(dd)) dayOverride = dd;
})();
/* ================= data prepare ================= */
function prepare(){
 const list = ST.stations;
 M = {list, by:{}, seq:{}};
 SCH = {};
 list.forEach((s,i)=>{ s.idx=i; M.by[s.code]=s; });
 /* ★ Start / End / Mid अपने-आप active स्टेशनों से तय होते हैं */
 const act = list.filter(s => s.status === 'active');
 M.first = act[0]; M.last = act[act.length-1];
 M.cfg = Object.assign({defaultHeadwaySec:1500, maxHeadwaySec:3600, minTerminalLegSec:150, maxLastLegSec:300, defaultLastLegSec:240}, TT.meta || {});
 M.dwellDef = (typeof ST.defaultDwellSec === 'number') ? ST.defaultDwellSec : 20;
 M.holdDef = (typeof ST.defaultHoldSec === 'number') ? ST.defaultHoldSec : 120;
 /* UP : start(first) + mid stations  (end = last station, उसका समय timetable में नहीं)
    DN : start(last)  + mid stations  (end = first station, उसका समय timetable में नहीं)
    seq[d][0] = उस दिशा का start station, बाक़ी = mid stations */
 M.seq.UP = act.slice(0,-1);
 M.seq.DN = act.slice(1).reverse();
 /* map geometry: UP track (left) & DN track (right) */
 const P = list, n = P.length, N = [];
 for(let i=0;i<n-1;i++){
 const dx=P[i+1].x-P[i].x, dy=P[i+1].y-P[i].y, l=Math.hypot(dx,dy)||1;
 N.push({x:-dy/l, y:dx/l});
 }
 const miter = i => {
 if(i===0) return {x:N[0].x,y:N[0].y,k:1};
 if(i===n-1) return {x:N[n-2].x,y:N[n-2].y,k:1};
 let mx=N[i-1].x+N[i].x, my=N[i-1].y+N[i].y; const l=Math.hypot(mx,my)||1; mx/=l; my/=l;
 const dd = mx*N[i].x+my*N[i].y;
 return {x:mx,y:my,k:Math.min(1/(dd||1),2)};
 };
 M.track = {UP:[],DN:[]};
 for(let i=0;i<n;i++){
 const m = miter(i);
 M.track.UP.push({x:P[i].x-OFF*m.k*m.x, y:P[i].y-OFF*m.k*m.y});
 M.track.DN.push({x:P[i].x+OFF*m.k*m.x, y:P[i].y+OFF*m.k*m.y});
 }
 M.cum = {};
 dirs.forEach(d=>{
 const c=[0];
 for(let i=1;i<n;i++) c.push(c[i-1]+Math.hypot(M.track[d][i].x-M.track[d][i-1].x, M.track[d][i].y-M.track[d][i-1].y));
 M.cum[d]=c;
 });
}
/* स्टेशन-वार dwell (mid पर रुकना) और hold (start/end पर होल्डिंग) — JSON से */
const dwellOf = s => (typeof s.dwellSec === 'number') ? s.dwellSec : M.dwellDef;
const holdOf  = s => (typeof s.holdSec  === 'number') ? s.holdSec  : M.holdDef;

/* ================= day-wise schedule ================= */
/* ★ बदलाव-बिंदु #4 : समय का नियम यहीं लगता है
   S.given[d][code] = timetable JSON में दिया समय (start = Departure, mid = Arrival)
   S.times[d][code] = Departure समय (card में यही दिखता है)
        start station : दिया समय जैसा है
        mid station   : दिया Arrival + dwell (defaultDwellSec = 20 सेकंड)
        end station   : timetable में नहीं (खाली list)                              */
function buildSchedule(name){
 if(SCH[name]) return SCH[name];
 const raw = (TT.schedules || {})[name];
 if(!raw) return null;
 const S = {name, given:{UP:{},DN:{}}, times:{UP:{},DN:{}}, trips:{UP:[],DN:[]}};
 dirs.forEach(d=>{
 const tbl = raw[d] || {};
 const seq = M.seq[d], start = seq[0];
 M.list.forEach(s=>{
 const g = (tbl[s.code] || []).map(toSec);
 S.given[d][s.code] = g;
 if(!seq.includes(s)) S.times[d][s.code] = [];                                   // end / proposed स्टेशन: कोई departure नहीं
 else if(s === start) S.times[d][s.code] = g.slice();                            // start: दिया समय = Departure
 else S.times[d][s.code] = g.map(t => t == null ? null : t + dwellOf(s));        // mid: Arrival + dwell = Departure
 });
 });
 buildTrips(S);
 SCH[name] = S;
 return S;
}
/* kisi din (weekday + date) ka schedule naam; null = service nahi */
function scheduleName(dow, date){
 const ov = TT.overrides || {};
 if(Object.prototype.hasOwnProperty.call(ov, date)) return ov[date] || null;
 return (TT.week || {})[dow] || null;
}
/* k = 0 aaj, 1 kal, 2 parso ... */
function dayInfo(ctx, k){
 const dow = DAYS[(ctx.di + k) % 7];
 const name = scheduleName(dow, dateKey(ctx.ms + k*86400000));
 const S = name ? buildSchedule(name) : null;
 return {k, dow, name, S};
}
/* ★ बदलाव-बिंदु #5 : map पर train की हरकत (हर trip के stops)
   Har trip: stops = [{s, arr, dep}]
     start station : dep = दिया समय ; arr = dep − holdSec (train पहले से खड़ी रहती है)
     mid station   : arr = दिया समय ; dep = arr + dwellSec (इतनी देर station पर रुकती है)
     end station   : arr = opposite दिशा की अगली train से जोड़ी बनाकर अपने-आप                 */
function buildTrips(S){
 const C = M.cfg;
 dirs.forEach(d=>{
 const seq = M.seq[d], start = seq[0];
 const n = Math.max(0, ...seq.map(s => S.given[d][s.code].length));
 for(let i=0;i<n;i++){
 const stops = [];
 seq.forEach(s=>{
 const g = S.given[d][s.code][i];
 if(g == null) return;
 if(s === start) stops.push({s, arr:g - holdOf(s), dep:g});          // start: दिया समय = Departure
 else stops.push({s, arr:g, dep:g + dwellOf(s)});                    // mid: दिया समय = Arrival, Departure = +dwell
 });
 S.trips[d].push({d, no:i+1, stops});
 }
 });
 /* end station पर पहुँचने का समय + अगली opposite दिशा की train से जोड़ी (UP train -> DN train, DN train -> UP train) */
 dirs.forEach(d=>{
 const o = d==='UP' ? 'DN' : 'UP';
 const T = d==='UP' ? M.last : M.first; // end station jahan ye direction khatam hoti hai
 const opp = S.trips[o], used = new Set();
 const lastDep = tr => tr.stops[tr.stops.length-1].dep;
 const order = S.trips[d].filter(t => t.stops.length).sort((a,b)=>lastDep(a)-lastDep(b));
 order.forEach(tr=>{
 const ld = lastDep(tr);
 let D = null, jb = -1;
 opp.forEach((ot,j)=>{
 if(used.has(j) || !ot.stops.length || ot.stops[0].s !== T) return;
 const dep = ot.stops[0].dep;
 if(dep - holdOf(T) >= ld + C.minTerminalLegSec && (D === null || dep < D)){ D = dep; jb = j; }
 });
 let arrival;
 if(jb >= 0){
 used.add(jb);
 arrival = Math.min(D - holdOf(T), ld + C.maxLastLegSec);
 opp[jb].stops[0].arr = arrival; // agli train yahin se stand karti hai
 } else arrival = ld + C.defaultLastLegSec;
 tr.stops.push({s:T, arr:arrival, dep:arrival, final:true});
 });
 });
}
/* ================= train state ================= */
function tripState(tr, now){
 const S = tr.stops;
 if(S.length < 2) return null;
 if(now < S[0].arr || now >= S[S.length-1].arr) return null;
 if(now < S[0].dep) return {st:'stand', k:0, left:S[0].dep-now};
 for(let k=0;k<S.length-1;k++){
 const A=S[k], B=S[k+1];
 if(k>0 && now>=A.arr && now<A.dep) return {st:'dwell', k, left:A.dep-now};
 if(now>=A.dep && now<B.arr) return {st:'run', k, f:(now-A.dep)/(B.arr-A.dep), eta:B.arr-now};
 }
 return null;
}
/* position on the map between station indexes a -> b */
function posAt(d,a,b,f){
 const T=M.track[d], c=M.cum[d];
 const dist = c[a] + (c[b]-c[a])*f;
 const lo=Math.min(a,b), hi=Math.max(a,b);
 let j=lo; while(j<hi-1 && c[j+1] < dist) j++;
 const len = (c[j+1]-c[j]) || 1, t = (dist-c[j])/len;
 const x = T[j].x + (T[j+1].x-T[j].x)*t, y = T[j].y + (T[j+1].y-T[j].y)*t;
 let dx = T[j+1].x-T[j].x, dy = T[j+1].y-T[j].y;
 if(b < a){ dx=-dx; dy=-dy; }
 return {x, y, ang: Math.atan2(dx,-dy)*180/Math.PI};
}
/* ================= cards ================= */
/* aane wali 2 trains (Departure times, S.times se): aaj ke schedule se, na mile to agle dino (max 7 din aage) ke schedule se */
function nextTwo(d, code, ctx){
 const s = M.by[code];
 if((d==='UP' && s===M.last) || (d==='DN' && s===M.first)) return null; // end station: is direction me train nahi (N/A)
 const out = [];
 for(let k=0; k<=7 && out.length<2; k++){
 const di = dayInfo(ctx, k);
 if(!di.S) continue; // is din service nahi
 const e = [];
 (di.S.times[d][code] || []).forEach((t,i)=>{ if(t != null) e.push({sec:t, trip:i}); });
 e.sort((a,b)=>a.sec-b.sec);
 e.forEach(x=>{
 if(out.length < 2 && (k > 0 || x.sec >= ctx.sec)) out.push({sec:x.sec + k*86400, trip:x.trip, day:k, dow:di.dow});
 });
 }
 return out.length ? [out[0], out[1] || null] : null;
}
function renderCard(d, ctx, today){
 const box = $('card'+d);
 const from = d==='UP' ? M.first : M.last, to = d==='UP' ? M.last : M.first;
 const noSvc = today.S ? '' : ` · NO SERVICE TODAY (${ctx.dow})`;
 const head = `<div class="hd"><span class="big">${d==='UP'?'▲':'▼'}</span><div><b>${d} LINE</b><small>${from.name} → ${to.name}${noSvc}</small></div></div>`;
 const nt = nextTwo(d, selected, ctx);
 if(!nt){ box.innerHTML = head + `<div class="na">N/A</div>`; return null; }
 const [a,b] = nt;
 const ca = a.sec - ctx.sec;
 /* Time2 - Time1 = 100% (lambe gap, jaise raat/holiday, ko maxHeadwaySec par cap) */
 const full = Math.min(b ? (b.sec - a.sec) : M.cfg.defaultHeadwaySec, M.cfg.maxHeadwaySec);
 const r = Math.max(0, Math.min(1, ca/full)), col = cdColor(r);
 /* "Tomorrow" / दिन का नाम (MON...) — अब digit के साथ उसी line में */
 const tom = x => !x || x.day===0 ? '' : `<span class="tag">${x.day===1 ? 'Tomorrow' : x.dow}</span>`;
 const has = x => (x && x.day>0) ? ' hasTag' : '';
 box.innerHTML = head + `
 <div class="split">
 <div class="p1">
 <div class="t1${has(a)}">${fmt(a.sec)}${tom(a)}</div>
 <div class="cd" style="color:${col}">${fmtCd(ca)}</div>
 <div class="bar"><i style="width:${(r*100).toFixed(1)}%;background:${col};color:${col}"></i></div>
 </div>
 <div class="p2"><div class="t2${has(b)}">${b ? fmt(b.sec) : '—'}${tom(b)}</div></div>
 </div>`;
 return a.day===0 ? d+':'+a.trip : null;
}
/* ================= map ================= */
function buildMap(){
 const L = M.list;
 /* NOTE: filters userSpaceOnUse -> vertical (zero-width) lines bhi sahi render hoti hain */
 let h = `<defs>
 <filter id="gUP" x="-80%" y="-80%" width="260%" height="260%"><feDropShadow dx="0" dy="0" stdDeviation="3" flood-color="#2bb8ff" flood-opacity=".95"/></filter>
 <filter id="gDN" x="-80%" y="-80%" width="260%" height="260%"><feDropShadow dx="0" dy="0" stdDeviation="3" flood-color="#c653ff" flood-opacity=".95"/></filter>
 <filter id="gOR" filterUnits="userSpaceOnUse" x="0" y="0" width="480" height="760"><feDropShadow dx="0" dy="0" stdDeviation="2.5" flood-color="#ff8a1f" flood-opacity=".85"/></filter>
 </defs>`;
 /* active segments -> ek hi path (continuous orange line), proposed segments -> dashed grey */
 let dAct = '', dOff = '';
 for(let i=0;i<L.length-1;i++){
 const a=L[i], b=L[i+1];
 const seg = `M${a.x} ${a.y}L${b.x} ${b.y}`;
 if(a.status==='active' && b.status==='active') dAct += seg; else dOff += seg;
 }
 if(dOff){
 h += `<path d="${dOff}" fill="none" stroke="#5b6785" stroke-opacity=".18" stroke-width="30" stroke-linecap="round"/>`;
 h += `<path d="${dOff}" fill="none" stroke="#5b6785" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round"/>`;
 }
 if(dAct){
 h += `<path d="${dAct}" fill="none" stroke="#ff8a1f" stroke-opacity=".14" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>`;
 h += `<path d="${dAct}" fill="none" stroke="#ff8a1f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" filter="url(#gOR)"/>`;
 }
 /* UP / DN tracks */
 for(let i=0;i<L.length-1;i++){
 if(L[i].status==='active' && L[i+1].status==='active') dirs.forEach(d=>{
 const p=M.track[d][i], q=M.track[d][i+1];
 h += `<line class="trk t${d}" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}"/>`;
 });
 }
 /* stations */
 L.forEach(s=>{
 const off = s.status!=='active', ic = !!s.interchange;
 const icCol = s.interchangeColor || '#ffe500';
 let sub = '';
 if(ic) sub += `<tspan style="fill:${icCol}">⇄ ${s.interchange}</tspan>`;
 if(ic && off) sub += ' · ';
 if(off) sub += 'Proposed';
 h += `<g class="stn ${off?'off':''}" data-code="${s.code}" ${off?'opacity=".85"':''}>
 <circle class="pulse" cx="${s.x}" cy="${s.y}" r="13"/>
 <circle cx="${s.x}" cy="${s.y}" r="12" fill="${ic?'#ffe500':'#0a1228'}" stroke="${ic?'#ffffff':(off?'#8a5a2a':'#ff8a1f')}" stroke-width="${ic?3.5:4}" ${off?'stroke-dasharray="4 3"':''} ${off?'':'filter="url(#gOR)"'}/>
 <text class="sn" x="${s.x+40}" y="${s.y-1}">${s.name} <tspan class="sc">${s.code}</tspan></text>
 ${sub ? `<text class="si" x="${s.x+40}" y="${s.y+13}">${sub}</text>` : ''}
 <rect x="${s.x-14}" y="${s.y-14}" width="300" height="28" fill="transparent"/>
 </g>`;
 });
 h += '<g id="trains"></g>';
 $('map').innerHTML = h;
 $('map').querySelectorAll('.stn').forEach(g=>{
 g.addEventListener('click',()=>{
 const s=M.by[g.dataset.code];
 if(s.status==='active'){ selected=s.code; $('stationSel').value=s.code; tick(); }
 });
 });
 $('lgUP').textContent = M.last.name;
 $('lgDN').textContent = M.first.name;
}
function drawTrains(ctx, S0, tracked){
 const now = ctx.sec;
 let h='', running=[];
 dirs.forEach(d=>{
 const trips = S0 ? S0.trips[d] : []; // service nahi to koi train nahi
 trips.forEach((tr,i)=>{
 const st = tripState(tr, now);
 if(!st) return;
 const S = tr.stops;
 const f = st.st==='run' ? st.f : 0;
 const p = posAt(d, S[st.k].s.idx, S[st.k+1].s.idx, f);
 const op = st.st==='stand' ? .6 : 1;
 const trk = tracked.has(d+':'+i);
 h += `<g opacity="${op}"><g transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)}) rotate(${p.ang.toFixed(1)})" filter="url(#g${d})">
 ${trk?`<circle class="ring r${d}" r="17"/>`:''}
 <polygon class="a${d}" points="0,-12 9,9 0,4 -9,9" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>
 </g>
 <text class="l${d}" x="${(p.x+(d==='UP'?-15:15)).toFixed(1)}" y="${(p.y+4).toFixed(1)}" text-anchor="${d==='UP'?'end':'start'}" font-size="11" font-weight="800">${d[0]}${tr.no}</text></g>`;
 if(st.st !== 'stand') running.push({d, tr, st});
 });
 });
 $('trains').innerHTML = h;
 let lh = `<h4>🚆 Now Running: ${running.length}</h4><ul>`;
 running.sort((a,b)=>(a.d===b.d ? 0 : a.d==='UP' ? -1 : 1) || a.tr.no-b.tr.no).forEach(r=>{
 const S = r.tr.stops, k = r.st.k;
 const txt = r.st.st==='run'
 ? `${S[k].s.name} → ${S[k+1].s.name} · <b>${fmtCd(r.st.eta)}</b>`
 : `At ${S[k].s.name} · <b>${fmtCd(r.st.left)}</b>`;
 lh += `<li class="${r.d}">${r.d==='UP'?'▲':'▼'} <b>${r.d[0]}${r.tr.no}</b> · ${txt}</li>`;
 });
 $('runList').innerHTML = lh + '</ul>';
}
/* ================= main loop ================= */
function tick(){
 if(!M) return;
 const ctx = nowCtx();
 const today = dayInfo(ctx, 0);
 const tracked = new Set();
 dirs.forEach(d=>{ const k = renderCard(d, ctx, today); if(k) tracked.add(k); });
 drawTrains(ctx, today.S, tracked);
 document.querySelectorAll('.stn').forEach(g=>g.classList.toggle('sel', g.dataset.code===selected));
}
function fillSelect(){
 const sel = $('stationSel'); sel.innerHTML='';
 M.list.forEach(s=>{
 const o=document.createElement('option');
 o.value=s.code;
 o.textContent = `${s.name} (${s.code})${s.interchange?' ⇄':''}${s.status!=='active'?' — Proposed':''}`;
 if(s.status!=='active') o.disabled=true;
 sel.appendChild(o);
 });
 /* Default: KAVI SUBHASH (KKSO) – har baar page open/refresh par yahi select hoga */
 const def = M.by[ST.defaultStation || 'KKSO'];
 selected = (def && def.status==='active') ? def.code : M.first.code;
 sel.value = selected;
}
$('stationSel').addEventListener('change',e=>{ selected=e.target.value; tick(); });
/* purana (single timetable) format ho to usse day-wise format me badal do */
function normalizeTT(tt){
 if(tt && tt.schedules && tt.week) return tt;
 if(tt && tt.UP && tt.DN){
 const week = {}; DAYS.forEach(d => week[d] = 'ALL');
 return {meta: tt.meta || {}, week, overrides: {}, schedules: {ALL:{UP:tt.UP, DN:tt.DN}}};
 }
 return null;
}
async function init(){
 let st=null, tt=null;
 /* ★ बदलाव-बिंदु #6 : stations.json + timetable.json इसी folder में रखें और http server से खोलें,
    तो ऊपर के HTML वाले JSON की जगह वही फ़ाइलें पढ़ी जाएँगी. (नहीं हों तो HTML वाला JSON चलता है) */
 try{
 const [a,b] = await Promise.all([fetch('stations.json',{cache:'no-store'}), fetch('timetable.json',{cache:'no-store'})]);
 if(a.ok && b.ok){ st = await a.json(); tt = normalizeTT(await b.json()); }
 }catch(e){ st=null; tt=null; }
 if(!st || !tt || !Array.isArray(st.stations)){
 st = JSON.parse($('stationsJson').textContent);
 tt = normalizeTT(JSON.parse($('timetableJson').textContent));
 }
 ST=st; TT=tt;
 prepare(); fillSelect(); buildMap(); tick();
 setInterval(tick,1000);   // ★ स्क्रीन हर 1000 ms (1 सेकंड) में ताज़ा होती है
}
init();
