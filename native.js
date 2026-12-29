/* ---------- v55: 루닉 매니저 안드로이드 앱과 이어지는 부분. 일반 브라우저에서는 아무 일도 하지 않아요 ---------- */
(function(){
  const IN=/ RuniqApp\/\d/.test(navigator.userAgent);
  const A=window.APPB={in:IN,on:false,st:null};
  let port=null, seq=0; const wait={};
  const DEF_WK={on:true,base:'07:00',sound:'bell',grad:true,esc:true,arr:120,prep:60,trv:90,ask:'21:00',prob:3,vol:90};
  const wk=A.wk=()=>Object.assign({},DEF_WK,S.cfg.wk||{});

  /* 통로: 앱이 첫 화면에만 건네줘요. 다른 창이 보낸 것은 받지 않아요 */
  if(IN) window.addEventListener('message',e=>{
    if(e.data!=='runiq-bridge'||e.source||!e.ports||!e.ports[0]) return;
    port=e.ports[0]; port.onmessage=m=>{ let o; try{ o=JSON.parse(m.data); }catch(x){ return; } if(o.event) return onEvent(o); const w=wait[o.id]; if(w){ delete wait[o.id]; clearTimeout(w.t); w.f(o); } };
    A.call('hello').then(r=>{ A.on=!!r.ok; if(!A.on) return; engine=r.engine||'none'; A.ver=r.ver||1; mode(); (r.events||[]).forEach(onEvent); lastPlan=''; setting(); sync(); status(); setTimeout(autoAsk,1500); });
  });
  A.call=(type,body,ms)=>new Promise(f=>{
    if(!port) return f({ok:false,err:'no_app'});
    const id=A.last='r'+(++seq); wait[id]={f,t:setTimeout(()=>{ delete wait[id]; f({ok:false,err:'timeout'}); },ms||15000)};
    port.postMessage(JSON.stringify(Object.assign({v:1,id,type},body||{})));
  });
  function onEvent(o){
    if(o.event==='nav'&&o.to==='ask') setTimeout(()=>wkOpen(o.id),300);
    else if(o.event==='share'){ closeAll(); tab('inq'); openInq(null,null,true); $('parser').value=o.text; parseKakao(o.text); toast('📩 공유한 카톡 내용을 자동으로 인식했어요'); }
    else if(o.event==='ask.accepted'){ const i=find(o.id); if(i&&plan(i)){ i.wkKey=key(i); if(i.wkTrv==null) i.wkTrv=wk().trv; save(); refresh(); } }
    else if(o.event==='engine.state'){ engine=o.state; mode(); }
    else if(/^ai\./.test(o.event)){ if(job&&job.id===o.id){ if(o.event==='ai.token'){ job.text+=o.text; if(job.tok) job.tok(job.text); } else { const j=job; job=null; mode(); j.f(o.event==='ai.done'?{ok:true,text:j.text,reason:o.reason}:{ok:false,text:j.text,msg:o.msg||'AI가 답하지 못했어요'}); } } }
    else if(o.event==='resume'){ if(o.engine){ engine=o.engine; mode(); } (o.events||[]).forEach(onEvent); status(); sync(); }
  }
  function closeAll(){ document.querySelectorAll('.mod:not(.hide)').forEach(m=>closeM(m.id)); }

  /* ---------- 폰 안 AI: 한 번에 한 가지 ---------- */
  let engine='none', job=null;
  const WHY={busy:'앞의 답을 아직 쓰고 있어요',no_model:'AI 모델 파일이 없어요',too_long:'글이 너무 길어요. 2,000자까지 읽을 수 있어요',timeout:'앱이 응답하지 않아요'};
  A.aiReady=()=>A.on&&['off','loading','ready'].includes(engine);
  A.aiBusy=()=>!!job;
  A.ai=(task,text,tok)=>new Promise(f=>{
    if(job) return f({ok:false,msg:WHY.busy});
    const p=A.call('ai.ask',{task,text,today:todayISO()}); job={id:A.last,text:'',tok,f}; mode();
    p.then(r=>{ if(!r.ok&&job&&job.f===f){ job=null; mode(); f({ok:false,msg:WHY[r.err]||'AI를 부르지 못했어요'}); } });
  });
  A.aiStop=()=>A.call('ai.stop');
  A.model=()=>{ if(A.on&&A.ver>1) A.call('engine.setup'); };
  function mode(){
    const c=document.querySelector('.ai-mode'), g=document.getElementById('ai-go'); if(!c) return;
    c.textContent=engine==='nomodel'?'AI 모델 넣기':engine==='loading'?'AI 켜는 중':A.aiReady()?'AI 켜짐':'규칙 모드';
    c.onclick=A.model; if(g) g.textContent=job?'■':'➤';
  }

  /* ---------- 파일 저장 (계약서 PDF, 백업, 일정) ---------- */
  A.save=(blob,name)=>{
    if(!A.on){ toast('앱 연결을 준비하고 있어요. 잠시 뒤 다시 눌러 주세요'); return; }
    if(blob.size>14*1024*1024){ toast('❌ 파일이 너무 커서 저장하지 못했어요'); return; }
    const r=new FileReader();
    r.onload=()=>A.call('file.save',{name,mime:blob.type||'application/octet-stream',b64:String(r.result).split(',')[1]||''},60000).then(x=>toast(x.ok?'📥 다운로드 > 루닉필름 폴더에 저장했어요':'❌ 파일을 저장하지 못했어요'));
    r.onerror=()=>toast('❌ 파일을 저장하지 못했어요');
    r.readAsDataURL(blob);
  };
  A.clip=()=>A.call('clipboard.read').then(r=>r.ok?r.text:'');
  if(IN){
    window.download=(name,content,type)=>A.save(new Blob([content],{type}),name);
    if(window.RQ) RQ.save=(b,n)=>A.save(b,n);
  }

  /* ---------- 기상 알람 계산: 예식 − 도착 여유 − 이동 − 준비 ---------- */
  const find=id=>S.inquiries.find(x=>x.id===id);
  const key=i=>`${i.date}T${i.time}`;
  const loc=d=>`${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const hm=s=>s.slice(11);
  const dur=m=>{ m=Math.round(m); const h=Math.floor(m/60), r=m%60; return (h?`${h}시간`:'')+(h&&r?' ':'')+(r||!h?`${r}분`:''); };
  const plan=A.plan=(i,trv)=>{
    if(!i||i.status!=='계약금완료'||!/^\d{4}-\d{2}-\d{2}$/.test(i.date||'')||!/^\d{2}:\d{2}$/.test(i.time||'')) return null;
    const C=wk(), done=i.wkKey===key(i), t=trv!=null?trv:(i.wkTrv!=null?i.wkTrv:C.trv);
    const shoot=new Date(key(i)), back=(d,m)=>new Date(d.getTime()-m*60000);
    const arrive=back(shoot,C.arr), depart=back(arrive,t); const calc=loc(back(depart,C.prep)), base=/^\d{2}:\d{2}$/.test(C.base)?`${i.date}T${C.base}`:calc; let wake=new Date(base<calc?base:calc);
    if(trv==null&&done&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(i.wkAt||'')) wake=new Date(i.wkAt);
    const q=new Date(shoot); q.setDate(q.getDate()-1); const [h,m]=C.ask.split(':').map(Number); q.setHours(h,m,0,0);
    return {id:i.id,askAt:loc(q),wakeAt:loc(wake),arriveAt:loc(arrive),departAt:loc(depart),shootAt:loc(shoot),asked:done,trv:t,calc};
  };
  /* 하루에 촬영이 여러 건이면 가장 이른 것 하나만 */
  const plans=A.plans=()=>{
    if(!wk().on) return [];
    const now=loc(new Date()), day={};
    S.inquiries.forEach(i=>{ const p=plan(i); if(!p||p.shootAt<=now) return; const d=p.shootAt.slice(0,10); if(!day[d]||p.shootAt<day[d].shootAt) day[d]=p; });
    return Object.values(day).filter(p=>p.wakeAt>now).sort((a,b)=>a.wakeAt<b.wakeAt?-1:1).slice(0,100);
  };
  let lastPlan='', timer=0, warned=false;
  function sync(){
    if(!A.on) return;
    const items=plans().map(p=>({id:p.id,askAt:p.askAt,wakeAt:p.wakeAt,arriveAt:p.arriveAt,departAt:p.departAt,shootAt:p.shootAt,asked:p.asked})), s=JSON.stringify(items);
    if(s===lastPlan) return;
    A.call('alarm.sync',{items}).then(r=>{ if(r.ok){ lastPlan=s; warned=false; status(); } else if(!warned){ warned=true; toast('⚠️ 기상 알람을 맞추지 못했어요. 앱을 닫았다 다시 열어 주세요'); } });
  }
  A.queue=()=>{ if(!A.on) return; clearTimeout(timer); timer=setTimeout(sync,500); };
  function setting(){ const C=wk(); A.call('app.setting',{problems:C.prob,volume:C.vol,ringMaxMin:30,sound:C.sound,grad:C.grad,esc:C.esc}); }
  function status(){ A.call('alarm.status').then(r=>{ if(r.ok){ A.st=r; drawSet(); } }); }

  /* ---------- 전날 질문: 이동 시간 → 알람 시각 ---------- */
  let cur=null, trv=0;
  function el(id){ return document.getElementById(id); }
  window.wkOpen=id=>{
    const i=find(id), p=plan(i); if(!p){ toast('알람을 맞출 수 있는 예약이 아니에요'); return; }
    if(p.shootAt<=loc(new Date())){ toast('이미 지난 촬영이에요'); return; }
    cur=i; trv=p.trv; el('wk-info').innerHTML=`<b>${esc(kdate(i.date))} ${esc(i.time)} 예식</b><br>${esc(i.venue||'장소 미정')}`;
    const q=encodeURIComponent(i.venue||''); el('wk-map').innerHTML=i.venue?`<a class="btn sm" target="_blank" rel="noopener" href="https://map.naver.com/p/search/${q}">네이버 지도</a><a class="btn sm" target="_blank" rel="noopener" href="https://map.kakao.com/link/search/${q}">카카오맵</a>`:'';
    el('wk-1').classList.remove('hide'); el('wk-2').classList.add('hide'); wkDraw(); if(el('m-trip').classList.contains('hide')) openM('m-trip');
  };
  function wkDraw(){
    el('wk-q').innerHTML=[30,60,90,120,150,180].map(m=>`<button class="btn${m===trv?' on':''}" onclick="wkTrv(${m})">${dur(m)}</button>`).join('');
    el('wk-h').value=Math.floor(trv/60); el('wk-m').value=trv%60;
  }
  window.wkTrv=m=>{ trv=m; wkDraw(); };
  window.wkType=()=>{ trv=Math.min(720,Math.max(0,(parseInt(el('wk-h').value,10)||0)*60+(parseInt(el('wk-m').value,10)||0))); el('wk-q').querySelectorAll('.on').forEach(b=>b.classList.remove('on')); };
  window.wkNext=()=>{
    const p=plan(cur,trv); el('wk-sum').innerHTML=`<div class="irow"><span>출발</span><b>${hm(p.departAt)}</b></div><div class="irow"><span>도착 (${dur(wk().arr)} 전)</span><b>${hm(p.arriveAt)}</b></div><div class="irow"><span>예식</span><b>${hm(p.shootAt)}</b></div>`;
    el('wk-alt').innerHTML=p.calc>p.wakeAt?`<button class="btn bl" style="width:100%;margin-top:8px" onclick="document.getElementById('wk-t').value='${hm(p.calc)}';wkCheck()">${hm(p.calc)}로 맞추기 (준비 ${dur(wk().prep)} 기준)</button>`:'';
    el('wk-t').value=hm(p.wakeAt); el('wk-1').classList.add('hide'); el('wk-2').classList.remove('hide'); wkCheck();
  };
  window.wkBack=()=>{ el('wk-2').classList.add('hide'); el('wk-1').classList.remove('hide'); };
  /* 고른 시각은 출발 전의 가장 가까운 그 시각 (새벽 촬영이면 전날 밤일 수도 있음) */
  function chosen(){ const p=plan(cur,trv), v=el('wk-t').value; if(!/^\d{2}:\d{2}$/.test(v)) return null; const dep=new Date(p.departAt), d=new Date(p.departAt.slice(0,10)+'T'+v); if(d>dep) d.setDate(d.getDate()-1); return {p,at:loc(d),left:(dep-d)/60000}; }
  window.wkCheck=()=>{
    const c=chosen(), w=el('wk-warn'); if(!c){ w.textContent='시각을 골라 주세요'; return; }
    w.textContent=c.left>900?'⚠️ 출발 시각보다 늦거나 너무 일러요. 다시 확인해 주세요':c.at<=loc(new Date())?'⚠️ 이미 지난 시각이에요':c.left<wk().prep?`⚠️ 준비 시간이 ${dur(c.left)}뿐이에요`:`${c.at.slice(0,10)===cur.date?'촬영 당일':'촬영 전날'} ${hm(c.at)}에 울려요`;
  };
  window.wkSave=()=>{
    const c=chosen(); if(!c) return toast('시각을 골라 주세요');
    if(c.at<=loc(new Date())) return toast('이미 지난 시각이에요. 다시 골라 주세요');
    if(c.left>900) return toast('출발 시각보다 늦거나 너무 일러요. 다시 골라 주세요');
    cur.wkTrv=trv; cur.wkAt=c.at; cur.wkKey=key(cur); save(); closeM('m-trip'); refresh(); sync();
    const first=plans().find(p=>p.shootAt.slice(0,10)===cur.date);
    toast(!wk().on?'저장했어요. 지금은 설정에서 기상 알람이 꺼져 있어요':first&&first.id!==cur.id?'저장했어요. 이 날은 더 이른 촬영 기준으로 울려요':`⏰ ${hm(c.at)} 알람을 맞췄어요`);
  };
  /* 질문 시각이 지났는데 아직 답하지 않은 촬영이 있으면 앱을 열 때 물어봄 */
  function autoAsk(){
    if(document.querySelector('.mod:not(.hide)')) return;
    const now=loc(new Date()), p=plans().find(x=>!x.asked&&x.askAt<=now); if(p) wkOpen(p.id);
  }

  /* ---------- 예약 상세 · 설정 ---------- */
  window.wkBlock=i=>{
    if(!IN) return ''; const p=plan(i); if(!p||p.shootAt<=loc(new Date())) return '';
    return `<div class="sec2">⏰ 기상 알람</div><div class="icard"><div class="irow"><span>기상 → 출발 → 도착</span><b>${hm(p.wakeAt)} → ${hm(p.departAt)} → ${hm(p.arriveAt)}</b></div><div class="irow"><span>이동 ${dur(p.trv)}${p.asked?'':' (기본값)'}${wk().on?'':' · 알람 꺼짐'}</span><button class="btn sm" onclick="wkOpen('${esc(i.id)}')">시간 바꾸기</button></div></div>`;
  };
  function drawSet(){
    const b=el('wk-st'); if(!b) return; const s=A.st; if(!s){ b.innerHTML='<p>앱 연결을 확인하고 있어요</p>'; return; }
    const row=(ok,t,w)=>`<div class="irow"><span>${ok?'✅':'⚠️'} ${t}</span>${ok?'<b>됨</b>':`<button class="btn sm am" onclick="APPB.fix('${w}')">켜기</button>`}</div>`;
    b.innerHTML=row(s.notif,'알림 허용','notif')+row(s.fullScreen,'잠금화면 위에 알람 띄우기','fullScreen')+row(s.batteryFree,'배터리 제한 없음','battery')+row(s.exact,'정확한 시각 알람','exact')+`<div class="irow"><span>맞춰진 알람</span><b>${s.count}개</b></div>`;
  }
  A.pick=from=>{
    if(A.ver<2){ toast('앱을 새 버전으로 업데이트해 주세요'); return; }
    A.call('sound.pick',{from},600000).then(r=>{
      if(!r.ok){ if(r.err!=='cancelled') toast('❌ 이 소리는 쓸 수 없어요. 다른 파일을 골라 주세요'); return; }
      S.cfg.wk={...wk(),sound:'custom',soundName:r.name}; save(); setting(); A.fill(); toast(`🎵 알람 소리를 "${r.name}"(으)로 바꿨어요`);
    });
  };
  A.play=()=>A.call('sound.play',{sound:el('wk-snd').value}).then(r=>{ if(!r.ok) toast('소리를 들려주지 못했어요'); });
  A.fix=w=>A.call('alarm.fix',{what:w});
  A.test=()=>A.call('alarm.test',{afterSec:10}).then(r=>toast(r.ok?'⏰ 10초 뒤에 울려요. 지금 화면을 꺼 보세요':'❌ 시험 알람을 맞추지 못했어요'));
  A.fill=()=>{ const C=wk(); el('wk-on').checked=C.on; el('wk-arr').value=C.arr; el('wk-prep').value=C.prep; el('wk-trv').value=C.trv; el('wk-ask').value=C.ask; el('wk-prob').value=C.prob; el('wk-vol').value=C.vol; el('wk-base').value=C.base; el('wk-grad').checked=C.grad; el('wk-esc').checked=C.esc; el('wk-custom').textContent=C.soundName?'🎵 '+C.soundName:'🎵 고른 소리 (아직 없음)'; el('wk-custom').disabled=!C.soundName; el('wk-snd').value=C.sound; drawSet(); };
  A.saveSet=()=>{
    const n=(id,d,lo,hi)=>{ const v=parseInt(el(id).value,10); return isNaN(v)?d:Math.min(hi,Math.max(lo,v)); };
    S.cfg.wk={...wk(),on:el('wk-on').checked,base:el('wk-base').value,sound:el('wk-snd').value,grad:el('wk-grad').checked,esc:el('wk-esc').checked,arr:n('wk-arr',120,0,480),prep:n('wk-prep',60,0,480),trv:n('wk-trv',90,0,720),ask:/^\d{2}:\d{2}$/.test(el('wk-ask').value)?el('wk-ask').value:'21:00',prob:n('wk-prob',3,0,10),vol:n('wk-vol',90,30,100)};
    save(); setting(); sync(); A.fill(); toast('⏰ 기상 알람 설정을 저장했어요');
  };
  if(IN) document.addEventListener('DOMContentLoaded',()=>{ el('wk-card').classList.remove('hide'); A.fill(); });
  if(IN) setInterval(()=>A.queue(),60000);
})();
