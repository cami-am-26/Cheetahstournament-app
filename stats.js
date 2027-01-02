'use strict';
// Metrics and Summary. The charts come from the approved mockup; the data comes from stats() in the database.
// Days are numbered from the launch day, January 1, 2027: 0 is the first day and T is today.
const Stats=(()=>{
const P=['C','M'],LV=['Easy','Easy','Medium','Medium','Hard'],TOP=['Pop culture','US and world','History','Current events','Arts','Business'];
const ACT=[['ex','Exercise'],['tr','Trivia'],['ma','Math'],['me','Meals'],['ta','Tasks']];
const S={per:'Month',off:0,pct:0};
let T=0,launch,base,weeks,months,ms;
const blank=()=>({pause:0,ex:0,sp:[],bf:0,ml:0,dn:0,tk:[[0,0],[0,0],[0,0]],tr:null,ma:null,p:{ex:0,tr:0,ea:0,ma:0,me:0,ta:0}});
const gap=(a,b)=>Math.round((utc(b)-utc(a))/864e5),day=i=>addDays(launch,i),wd=i=>(utc(day(i)).getUTCDay()+6)%7;
const date=i=>({getDate:()=>+day(i).slice(8)}),fmt=(i,o={month:'short',day:'numeric'})=>utc(day(i)).toLocaleDateString('en-US',{timeZone:'UTC',...o});
const sum=a=>a.reduce((x,y)=>x+y,0),D=(w,i)=>base[w][i]||blank(),parts=d=>d.p;
// The 5 points for finishing trivia before noon are shown on their own line.
const early=(p,q)=>{const ea=q&&q.hour<12?5:0;return{...p,tr:p.tr-ea,ea}};
const SRC=[...ACT.slice(0,2),['ea','Trivia before noon'],...ACT.slice(2)];
function set(x){
  launch=x.launch;T=gap(launch,x.today);base={C:[],M:[]};weeks={};months=x.months;ms=[];
  for(const d of x.days){
    const quiz=q=>q&&{a:q.correct.map(Number),s:q.seconds,h:+q.hour,t:q.topics};
    // A paused day counts for nothing, so what was logged on it is left out.
    base[d.player][gap(launch,d.day)]=d.paused?{...blank(),pause:1}:{pause:0,ex:+(d.points.ex>0),sp:d.sports,bf:+d.breakfast,ml:+d.lunch,dn:+d.dinner,
      tk:[0,1,2].map(k=>[0,+(k<d.tasks_done)]),tr:quiz(d.quizzes.trivia),ma:quiz(d.quizzes.math),p:early(d.points,d.quizzes.trivia)};
  }
  for(const w of x.weeks)weeks[w.player+gap(launch,w.end)]=w.bonus;
  for(let a=launch;a<=x.today;a=nextMonth(a)){const m=utc(a).toLocaleDateString('en-US',{timeZone:'UTC',month:'long'});
    ms.push([gap(launch,a),Math.min(T,gap(launch,nextMonth(a))-1),m,a.slice(0,4),months.some(y=>y.month===a&&y.closed),a])}
  S.off=Math.max(S.off,low());
}
const low=()=>({Day:-T,Week:-Math.floor((T-wd(T)+6)/7),Month:1-ms.length,History:0})[S.per];
const acts=d=>d.pause?null:[d.ex,+!!d.tr,+!!d.ma,+!!(d.bf||d.ml||d.dn),+(d.p.ta>0)];
const eng=(w,a,b)=>{let x=0,n=0;for(let i=Math.max(0,a);i<=b;i++){const k=acts(D(w,i));if(k){x+=sum(k);n+=5}}return n?x/n:null};
const bonus=(w,i)=>weeks[w+i]||0; // paid on the Sunday that ends the week
const pts=(w,i)=>sum(Object.values(parts(D(w,i))))+bonus(w,i);
const tot=(w,a,b)=>{let s=0;for(let i=Math.max(0,a);i<=b;i++)s+=pts(w,i);return s};
const clock=h=>{let m=Math.round(h*60),H=m/60|0;m%=60;return(H%12||12)+':'+String(m).padStart(2,'0')+(H<12?' am':' pm')};
const mmss=s=>(s/60|0)+':'+String(Math.round(s%60)).padStart(2,'0');
const ring=(size,sw,vals)=>`<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">${vals.map(([w,v],k)=>{const r=size/2-sw/2-k*(sw+3),c=2*Math.PI*r,x=Math.min(1,v);return`<g fill="none" stroke-width="${sw}" transform="rotate(-90 ${size/2} ${size/2})"><circle cx="${size/2}" cy="${size/2}" r="${r}" stroke="var(--${w}d)"/>${x>0?`<circle cx="${size/2}" cy="${size/2}" r="${r}" stroke="var(--${w})" stroke-linecap="round" stroke-dasharray="${x*c} ${c}"/>`:''}</g>`}).join('')}</svg>`;
function range(){
  const o=S.off,k=ms.length-1;let a,b,l,pa=-1,pb=-1;
  if(S.per=='Day'){a=b=T+o;l=fmt(a,{weekday:'long',month:'short',day:'numeric'});pa=pb=a-1}
  else if(S.per=='Week'){a=T-wd(T)+7*o;b=Math.min(a+6,T);l=fmt(Math.max(0,a))+' to '+fmt(a+6);pa=a-7;pb=a-1}
  else if(S.per=='Month'){const m=ms[k+o],q=ms[k+o-1];[a,b]=m;l=m[2]+' '+m[3];if(q)[pa,pb]=q}
  else{a=0;b=T;l='Since '+fmt(0,{month:'long',day:'numeric',year:'numeric'});if(k)[pa,pb]=ms[k-1]}
  return{a:Math.max(0,a),b,l,pa,pb,min:low()};
}
const hb=(w,v,max,t)=>`<div class="hb ${w}"><i data-t="${w}: ${t}"><u style="width:${max?v/max*100:0}%"></u></i><span class="num">${t}</span></div>`;
const pair=(l,vs,max,f=x=>x)=>`<div class="lab">${l}</div>`+P.map((w,k)=>hb(w,vs[k],max,f(vs[k]))).join('');
const leg=(vals=['',''])=>`<div class="leg">${P.map((w,k)=>`<span class="${w}"><i class="dot"></i>${w} <b>${vals[k]}</b></span>`).join('')}</div>`;
const card=(t,s,h)=>`<section class="card"><h3>${t}</h3><p class="mut">${s}</p>${h}</section>`;
const tbl=(ls,V,f)=>`<details><summary>Show as table</summary><div class="wrap"><table><tr><th></th><th>C</th><th>M</th></tr>${ls.map((l,k)=>`<tr><td>${l}</td>${V.map(v=>`<td>${v[k]==null?'Not done':f(v[k])}</td>`).join('')}</tr>`).join('')}</table></div></details>`;
const share=(x,t)=>(t?Math.round(x/t*100):0)+'%';
const sw2=u=>`<div class="seg" role="group" aria-label="Show as" style="margin:12px 0 6px">${[u,'%'].map((t,k)=>`<button data-a="pct" data-v="${k}" aria-pressed="${S.pct==k}">${t}</button>`).join('')}</div>`;
const W=()=>Math.max(240,Math.min(document.documentElement.clientWidth,520)-64);
const nice=(m,f)=>{if(f==mmss)return Math.ceil(m/120)*120;const u=10**Math.floor(Math.log10(m))/2;return Math.max(2,Math.ceil(m/u)*u)};
function line(ls,V,f=x=>x){
  if(ls.length==1){const m=Math.max(...V.map(v=>v[0]||0),1);return P.map((w,k)=>hb(w,V[k][0]||0,m,V[k][0]==null?'None':f(V[k][0]))).join('')}
  const w=W(),h=170,l=40,r=22,b=24,max=nice(Math.max(...V.flat().map(x=>x||0),1),f),x=i=>l+i*(w-l-r)/(ls.length-1),y=v=>16+(h-b-16)*(1-v/max);
  const st=Math.ceil(ls.length/(ls.length>7?4:7));let g='';
  for(const q of[0,.5,1])g+=`<line x1="${l}" x2="${w-r}" y1="${y(max*q)}" y2="${y(max*q)}" stroke="#38383a"/><text x="${l-6}" y="${y(max*q)+4}" text-anchor="end">${f(Math.round(max*q))}</text>`;
  ls.forEach((t,i)=>{if(i%st==0)g+=`<text x="${x(i)}" y="${h-4}" text-anchor="${i==0?'start':'middle'}">${t}</text>`});
  const e=V.map(v=>{for(let i=v.length-1;i>=0;i--)if(v[i]!=null)return[x(i),y(v[i])]}),close=e[0]&&e[1]&&Math.abs(e[0][1]-e[1][1])<14;
  V.forEach((v,k)=>{const p=v.map((q,i)=>q==null?null:x(i)+','+y(q)).filter(Boolean);g+=`<polyline points="${p.join(' ')}" fill="none" stroke="var(--${P[k]})" stroke-width="2.500" stroke-linejoin="round"/>`;
    if(e[k])g+=`<circle cx="${e[k][0]}" cy="${e[k][1]}" r="4.500" fill="var(--${P[k]})" stroke="#1c1c1e" stroke-width="2"/><text x="${e[k][0]+8}" y="${e[k][1]+4+(close?(e[k][1]<e[1-k][1]||(e[k][1]==e[1-k][1]&&k)?-7:7):0)}" style="fill:#fff">${P[k]}</text>`});
  const s=(w-l-r)/(ls.length-1);ls.forEach((t,i)=>g+=`<rect x="${x(i)-s/2}" y="0" width="${s}" height="${h-b}" fill="transparent" data-t="${t}\n${P.map((p,k)=>p+': '+(V[k][i]==null?'none':f(V[k][i]))).join('\n')}"/>`);
  return`<svg width="${w}" height="${h}" role="img" aria-label="Line chart comparing C and M">${g}</svg>`+tbl(ls,V,f);
}
function bars(ls,V,f=x=>x){
  if(ls.length==1)return line(ls,V,f);
  const w=W(),h=150,l=40,b=24,max=nice(Math.max(...V.flat(),1),f),s=(w-l)/ls.length,bw=Math.min(16,s/2-3),y=v=>8+(h-b-8)*(1-v/max);let g='';
  for(const q of[0,.5,1])g+=`<line x1="${l}" x2="${w}" y1="${y(max*q)}" y2="${y(max*q)}" stroke="#38383a"/><text x="${l-6}" y="${y(max*q)+4}" text-anchor="end">${f(Math.round(max*q))}</text>`;
  ls.forEach((t,i)=>{const m=l+s*(i+.5);g+=`<text x="${m}" y="${h-4}" text-anchor="middle">${t}</text>`;V.forEach((v,k)=>{const H=y(0)-y(v[i]);if(H>0)g+=`<path d="M${m+(k?1:-1-bw)} ${y(0)}v${-Math.max(0,H-4)}q0-4 4-4h${bw-8}q4 0 4 4v${Math.max(0,H-4)}z" fill="var(--${P[k]})"/>`});
    g+=`<rect x="${m-s/2}" y="0" width="${s}" height="${h-b}" fill="transparent" data-t="${t}\nC: ${f(V[0][i])}\nM: ${f(V[1][i])}"/>`});
  return`<svg width="${w}" height="${h}" role="img" aria-label="Bar chart comparing C and M">${g}</svg>`+tbl(ls,V,f);
}
function metrics(){
  const{a,b,l,pa,pb,min}=range(),ix=[];for(let i=a;i<=b;i++)ix.push(i);const per=S.per;
  const days=w=>ix.map(i=>D(w,i)),n=x=>x.toLocaleString('en-US');
  let bk=per=='History'?ms.map(m=>[m[0],m[1],m[2].slice(0,3)]):per=='Month'?[]:ix.map(i=>[i,i,per=='Day'?fmt(i):DN[wd(i)]]);
  if(per=='Month')for(let i=a;i<=b;){const e=Math.min(b,i+6-wd(i));bk.push([i,e,date(i).getDate()+(e>i?'–'+date(e).getDate():'')]);i=e+1}
  const each=(f)=>P.map(w=>bk.map(([x,y])=>f(w,x,y))),sm=(w,x,y,f)=>{let s=0;for(let i=x;i<=y;i++)s+=f(D(w,i));return s};
  const T2=P.map(w=>tot(w,a,b));
  let pl,pv;if(per=='History'){pl=bk.map(k=>k[2]);pv=each((w,x,y)=>tot(w,x,y))}else{pl=ix.map(i=>per=='Week'?DN[wd(i)]:fmt(i));pv=P.map(w=>{let s=0;return ix.map(i=>s+=pts(w,i))})}
  // wins
  const win=(rs)=>{const c=[0,0];rs.forEach(([x,y])=>{const p=P.map(w=>tot(w,x,y));if(p[0]!=p[1])c[+(p[1]>p[0])]++});return c};
  const wk=[];for(let i=a;i<=b;i++)if(wd(i)==6&&i<T)wk.push([Math.max(0,i-6),i]);
  const wr=[['Days won',win(ix.filter(i=>i<T).map(i=>[i,i]))]];if(per=='Month'||per=='History')wr.push(['Weeks won',win(wk)]);if(per=='History')wr.push(['Months won',win(ms.filter(x=>x[4]))]);
  // sources
  const src=P.map(w=>{const o={};SRC.forEach(([k])=>o[k]=sum(days(w).map(d=>parts(d)[k])));o.bo=sum(ix.map(i=>bonus(w,i)));return o}),AB=[...SRC,['bo','Weekly bonus']],sx=Math.max(...T2,1);
  // engagement
  const E=P.map(w=>eng(w,a,b)),pc=x=>x==null?'Paused':Math.round(x*100)+'%';
  const cal=w=>{const h=per=='History'?16:per=='Day'?40:26,mx=w=='C'?'255,69,58':'47,140,255';let s=DN.map(x=>`<span>${x[0]}</span>`).join('')+'<i></i>'.repeat(wd(a));ix.forEach(i=>{const k=acts(D(w,i)),v=k?sum(k):0;s+=`<i style="--h:${h}px;background:${k?`rgba(${mx},${[.1,.26,.42,.6,.8,1][v]})`:'repeating-linear-gradient(45deg,#48484a 0 3px,#1c1c1e 3px 6px)'}" data-t="${w}, ${fmt(i)}\n${k?v+' of 5 activities':'Paused'}">${per=='History'?'':date(i).getDate()}</i>`});return`<div><div class="lab ${w}" style="margin:8px 0 6px"><i class="dot"></i>${w}</div><div class="cal">${s}</div></div>`};
  const prog=w=>{const ds=days(w).filter(d=>!d.pause),t=sum(ds.map(d=>sum(d.tk.map(x=>+!!x[1])))),q=sum(ds.map(d=>(d.tr?5:0)+(d.ma?5:0)));return[t,ds.length*3,q,ds.length*10]},pg=P.map(prog);
  const pb2=(t,k)=>`<div class="lab">${t}</div>`+P.map((w,j)=>{const x=pg[j][k],y=pg[j][k+1];return`<div class="hb ${w}" style="grid-template-columns:1fr 128px"><i data-t="${w}: ${x} of ${y}"><u style="width:${y?x/y*100:0}%"></u></i><span class="num">${x} / ${y} · ${share(x,y)}</span></div>`}).join('');
  // improvement
  const rate=(w,x,y,k)=>{let s=0,c=0;for(let i=Math.max(0,x);i<=y;i++){const q=acts(D(w,i));if(q){s+=q[k];c++}}return c?s/c:0},[ca,cb]=per=='History'?ms[ms.length-1]:[a,b],played=(x,y)=>y>=0&&P.some(w=>eng(w,x,y)!=null),cmp=played(pa,pb)&&played(ca,cb);
  const imp=cmp?ACT.map(([k,t],j)=>`<div class="lab">${t}</div>`+P.map(w=>{const v=Math.round((rate(w,ca,cb,j)-rate(w,pa,pb,j))*100);return`<div class="div ${w}" data-t="${w}: ${v>0?'+':''}${v} points"><div>${v<0?`<i class="l" style="width:${-v}%"></i>`:''}</div><div>${v>0?`<i class="r" style="width:${v}%"></i>`:''}</div><span class="num">${v>0?'+':v<0?'−':''}${Math.abs(v)}</span></div>`}).join('')).join(''):'<p style="margin-top:10px">There is nothing to compare yet.</p>';
  // exercise
  const mn=d=>sum(d.sp.map(s=>d.ex?+s[1]||0:0)),em=P.map(w=>sum(days(w).map(mn))),ed=P.map(w=>days(w).filter(d=>d.ex).length);
  const sp={};P.forEach((w,k)=>days(w).forEach(d=>d.ex&&d.sp.forEach(s=>{if(s[0])(sp[s[0]]=sp[s[0]]||[0,0])[k]+=+s[1]||0})));const sl=Object.entries(sp).sort((x,y)=>sum(y[1])-sum(x[1])),sm2=Math.max(...sl.flatMap(x=>x[1]),1);
  // quizzes
  const av=k=>each((w,x,y)=>{const q=[];for(let i=x;i<=y;i++){const d=D(w,i);if(d[k])q.push(d[k].s)}return q.length?sum(q)/q.length:null}),bl=bk.map(k=>k[2]);
  const acc=P.map(w=>{const o={};const add=(k,v)=>{(o[k]=o[k]||[0,0])[0]+=v;o[k][1]++};ix.forEach(i=>{const d=D(w,i);if(d.tr)d.tr.a.forEach((v,k)=>add(d.tr.t[k],v));for(const q of[d.tr,d.ma])if(q)q.a.forEach((v,k)=>add(LV[k],v))});return o});
  const ap=t=>{const v=acc.map(o=>o[t]?o[t][0]/o[t][1]:0);return acc.some(o=>o[t])?`<div class="lab">${t}</div>`+P.map((w,k)=>hb(w,v[k],1,acc[k][t]?pc(v[k]):'None')).join(''):''};
  const dots=()=>{const w=W(),h=190,l=52,r=8,b=24,y=t=>8+(t-6)/(24-6)*(h-b-8),x=i=>ix.length==1?(l+w)/2:l+6+(i-a)*(w-l-r-12)/(ix.length-1);let g=[6,12,18,24].map(t=>`<line x1="${l}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="${t==12?'#fff':'#38383a'}" ${t==12?'stroke-dasharray="4 4"':''}/><text x="${l-6}" y="${y(t)+4}" text-anchor="end" ${t==12?'style="fill:#fff"':''}>${{6:'6 am',12:'Noon',18:'6 pm',24:'12 am'}[t]}</text>`).join('');
    const st=Math.ceil(ix.length/(ix.length>7?4:7));ix.forEach((i,k)=>{if(k%st==0)g+=`<text x="${x(i)}" y="${h-4}" text-anchor="${ix.length==1?'middle':k==0?'start':k==ix.length-1?'end':'middle'}">${per=='Week'?DN[wd(i)]:fmt(i)}</text>`});
    P.forEach((p,k)=>ix.forEach(i=>{const q=D(p,i).tr;if(q){const X=x(i)+(ix.length<8?(k?6:-6):0),Y=y(Math.max(6,q.h));g+=`<circle cx="${X}" cy="${Y}" r="${ix.length>40?3:4.5}" fill="var(--${p})" stroke="#1c1c1e" stroke-width="1"/><circle cx="${X}" cy="${Y}" r="9" fill="transparent" data-t="${p}, ${fmt(i)}\n${clock(q.h)}"/>`}}));
    return`<svg width="${w}" height="${h}" role="img" aria-label="Finish time of trivia by day">${g}</svg>`};
  const bn=P.map(w=>days(w).filter(d=>d.tr&&d.tr.h<12).length),al=P.map(w=>days(w).filter(d=>!d.pause).length),avT=P.map(w=>{const q=days(w).filter(d=>d.tr);return q.length?clock(sum(q.map(d=>d.tr.h))/q.length):'None'});
  const ml=['bf','ml','dn'].map(k=>P.map(w=>sum(days(w).map(d=>d[k])))),mm=Math.max(...ml.flat(),1);
  return head('Metrics')+`<div class="seg" role="group" aria-label="Period">${['Day','Week','Month','History'].map(p=>`<button data-a="per" data-v="${p}" aria-pressed="${p==per}">${p}</button>`).join('')}</div>
  <div class="row" style="margin:6px 0 0"><button class="x" style="width:44px;font-size:28px;${S.off<=min?'visibility:hidden':''}" data-a="off" data-v="-1" aria-label="Previous">‹</button><b class="grow" style="text-align:center">${l}</b><button class="x" style="width:44px;font-size:28px;${S.off>=0?'visibility:hidden':''}" data-a="off" data-v="1" aria-label="Next">›</button></div>
  <h2>Competition</h2>
  ${card('Total points',per=='History'?'Points earned each month':per=='Day'?'Points earned this day':'Running total, including weekly bonuses',leg(T2.map(n))+line(pl,pv,n))}
  ${card('Wins','Who scored more. Ties, today and unfinished periods don\'t count.',wr.map(([t,c])=>pair(t,c,Math.max(sum(c),1),x=>x+' · '+share(x,sum(c)))).join(''))}
  ${card('Where points came from',S.pct?'Share of each person\'s own points':'Points by activity',sw2('Points')+P.map((w,k)=>`<div class="lab ${w}"><i class="dot"></i>${w} · ${n(T2[k])}</div><div class="stack">${AB.map(([c,t])=>src[k][c]?`<i style="--k:var(--${c});width:${src[k][c]/(S.pct?T2[k]:sx)*100}%" data-t="${w}, ${t}\n${n(src[k][c])} points, ${share(src[k][c],T2[k])}"></i>`:'').join('')}</div>`).join('')+`<table><tr><th>Activity</th><th>C</th><th>M</th></tr>${AB.map(([c,t])=>`<tr><td><i class="sq" style="--k:var(--${c})"></i>${t}</td>${[0,1].map(k=>`<td>${S.pct?share(src[k][c],T2[k]):n(src[k][c])}</td>`).join('')}</tr>`).join('')}</table>`)}
  <h2>Engagement</h2>
  ${card('Activities completed','Share of the 5 daily activities. Goal: 70%',`<div class="hero" style="margin-top:12px">${ring(128,17,[['C',E[0]],['M',E[1]]])}<div>${P.map((w,k)=>`<div class="${w}"><span class="mut">${w}</span><div class="num">${pc(E[k])}</div></div>`).join('')}</div></div>`)}
  ${card('Active days','Stronger color means more activities. Stripes are pause days.',`<div class="cols">${P.map(cal).join('')}</div>`)}
  ${card('Tasks and quiz questions','Completed out of the total',pb2('Tasks completed',0)+pb2('Quiz questions answered',2))}
  ${card('Your own improvement',`Change in how often you did each activity, ${{Day:'vs. the day before',Week:'vs. the week before',Month:'vs. the month before',History:ms.length>1?`${ms[ms.length-1][2]} vs. ${ms[ms.length-2][2]}`:'month by month'}[per]}, in percentage points`,imp)}
  <h2>Exercise</h2>
  ${card('Exercise minutes',`C exercised ${ed[0]} ${ed[0]==1?'day':'days'}, M exercised ${ed[1]} ${ed[1]==1?'day':'days'}`,leg(em.map(x=>n(x)+' min'))+bars(bl,each((w,x,y)=>sm(w,x,y,mn)),n))}
  ${card('Minutes by sport',`${P.map((w,k)=>w+': '+sl.filter(s=>s[1][k]).length+(sl.filter(s=>s[1][k]).length==1?' sport':' sports')).join(', ')}`,sl.length?sw2('Minutes')+sl.slice(0,8).map(([t,v])=>S.pct?pair(esc(t),v.map((x,k)=>em[k]?x/em[k]:0),1,pc):pair(esc(t),v,sm2)).join(''):'<p style="margin-top:10px">No exercise logged yet.</p>')}
  <h2>Quizzes</h2>
  ${card('Time spent on trivia','Average minutes per quiz',leg()+line(bl,av('tr'),mmss))}
  ${card('Time spent on math','Average minutes per quiz. Goal: under 10:00',leg()+line(bl,av('ma'),mmss))}
  ${card('Correct answers','By difficulty in both quizzes, then by trivia topic',leg()+['Easy','Medium','Hard',...TOP].map(ap).join(''))}
  ${card('When trivia gets finished',`Before noon: C ${bn[0]} of ${al[0]} days (${share(bn[0],al[0])}), M ${bn[1]} of ${al[1]} days (${share(bn[1],al[1])})`,leg(avT.map(x=>x=='None'?x:x+' avg'))+dots())}
  <h2>Home</h2>
  ${card('Meals cooked for the household','Number of meals, and each person\'s share',pair('Breakfast',ml[0],mm,x=>x+' · '+share(x,sum(ml[0])))+['Lunch','Dinner'].map((t,j)=>pair(t,ml[j+1],mm,x=>x+' · '+share(x,sum(ml[j+1])))).join(''))}`;
}


function summary(){
  const m0=ms[ms.length-1],[a,b,name]=m0,n=x=>x.toLocaleString('en-US'),m=P.map(w=>tot(w,a,b)),dd=Math.abs(m[0]-m[1]),L=P[+(m[1]>m[0])],mon=Math.max(0,T-wd(T));
  // most points possible on the days that were not paused
  const room=(w,x,y)=>{let s=0;for(let i=x;i<=y;i++)s+=D(w,i).pause?0:MAX;return s||1};
  const end=nextMonth(m0[5]),left=gap(day(T),end)-1;
  const mini=(t,x,y)=>{const v=P.map(w=>tot(w,x,y));return`<div class="card" style="padding:14px 12px"><h3>${t}</h3><div class="row" style="margin-top:10px;gap:8px;white-space:nowrap">${ring(56,7,P.map((w,k)=>[w,v[k]/room(w,x,y)]))}<div>${P.map((w,k)=>`<div class="${w}"><i class="dot"></i>${w} <b class="num">${v[k]}</b></div>`).join('')}</div></div></div>`};
  const cat=[...SRC.map(([k,t])=>[t,P.map(w=>{let s=0;for(let i=a;i<=b;i++)s+=parts(D(w,i))[k];return s}),n]),['Engagement',P.map(w=>Math.round(eng(w,a,b)*100)),x=>x+'%']];
  const past=ms.slice(0,-1).reverse().map(x=>{const v=P.map(w=>months.find(y=>y.player===w&&y.month===x[5]).total),w=P[+(v[1]>v[0])];return`<div class="card row"><div class="grow"><h3>${x[2]} ${x[3]}</h3><p class="mut">C ${n(v[0])}, M ${n(v[1])}</p></div>${x[4]?`<span class="${v[0]==v[1]?'':w}" style="font-weight:700">${v[0]==v[1]?'Tie, you both won':`<i class="dot"></i>${w} won by ${n(Math.abs(v[0]-v[1]))}`}</span>`:'<span class="mut">Closes tonight</span>'}</div>`}).join('');
  return head(dd?`${L} leads ${name} by ${n(dd)} ${dd==1?'point':'points'}`:`${name} is tied`)+`<div class="card hero">${ring(158,21,P.map((w,k)=>[w,m[k]/room(w,a,b)]))}<div>${P.map((w,k)=>`<div class="${w}"><span class="mut">${w}</span><div class="num">${n(m[k])}</div></div>`).join('')}</div></div>
  <p class="mut" style="margin:-2px 4px 12px">Rings show points earned out of those available so far, without pause days. ${left?`${left} ${left==1?'day':'days'} left after today`:'Today is the last day'}, and the winner is announced on ${utc(addDays(end,1)).toLocaleDateString('en-US',{timeZone:'UTC',month:'long',day:'numeric'})}.</p>
  <div class="cols" style="gap:12px">${mini('Today',T,T)}${mini('This week',mon,T)}</div>
  <h2>Leading this month</h2><div class="card" style="padding-block:4px"><table style="font-size:16px"><tr><th></th><th>C</th><th>M</th><th style="width:76px">Leader</th></tr>${cat.map(([t,v,f])=>{const w=v[0]==v[1]?'':P[+(v[1]>v[0])];return`<tr><td style="padding-block:11px">${t}</td><td>${f(v[0])}</td><td>${f(v[1])}</td><td class="${w}">${w?`<i class="dot"></i><b>${w}</b>`:'Tie'}</td></tr>`}).join('')}</table></div>
  <h2>Past months</h2>${past||'<div class="card"><p class="mut">This is your first month. Finished months will appear here with their winner.</p></div>'}`;
}
const tip=e=>{const t=e.target.closest?.('[data-t]'),b=el('tip');if(!t){b.style.display='none';return}b.textContent=t.dataset.t;b.style.display='block';b.style.left=Math.max(8,Math.min(innerWidth-b.offsetWidth-8,e.clientX-b.offsetWidth/2))+'px';b.style.top=Math.max(8,e.clientY-b.offsetHeight-16)+'px'};
addEventListener('pointermove',tip);addEventListener('pointerdown',tip);addEventListener('scroll',()=>el('tip').style.display='none',{passive:true});
return{set,ready:()=>!!base,clear:()=>{base=null},metrics,summary,pct:v=>S.pct=+v,per:v=>{S.per=v;S.off=0},off:v=>S.off+=+v};
})();
