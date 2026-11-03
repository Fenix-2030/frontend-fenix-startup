(function(){
if(window.FenixEngine)return;
const E=window.FenixEngine={};
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,seg=(p,a,b)=>clamp((p-a)/(b-a));
const ease={out:t=>1-Math.pow(1-t,3),inOut:t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2,back:t=>{const c=1.5;return 1+(c+1)*Math.pow(t-1,3)+c*Math.pow(t-1,2)},expo:t=>t>=1?1:1-Math.pow(2,-10*t)};
const bump=t=>Math.sin(clamp(t)*Math.PI);
E.util={clamp,lerp,seg,ease,bump};
const TAU=Math.PI*2,DEG=Math.PI/180;
const sub=(a,b,st=16)=>{const n=Math.max(2,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/st)),o=[];for(let i=0;i<=n;i++)o.push([lerp(a[0],b[0],i/n),lerp(a[1],b[1],i/n)]);return o};
const poly=(pts,closed)=>{const P=closed?pts.concat([pts[0]]):pts;let o=[];for(let i=0;i<P.length-1;i++){const s=sub(P[i],P[i+1]);if(i)s.shift();o=o.concat(s)}return o};
const rect=(a,b,c,d)=>poly([[a,b],[c,b],[c,d],[a,d]],true);
const arc=(cx,cy,r,a0,a1)=>{const n=Math.max(10,Math.ceil(Math.abs(a1-a0)*r/12)),o=[];for(let i=0;i<=n;i++){const a=lerp(a0,a1,i/n);o.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r])}return o};
const mir=l=>l.map(p=>[1000-p[0],p[1]]);
function linesFor(s){
  const L=[rect(30,30,970,570),sub([500,30],[500,570])];const both=l=>{L.push(l,mir(l))};
  if(s==='futbol'){L.push(arc(500,300,80,0,TAU));both(poly([[30,170],[170,170],[170,430],[30,430]]));both(poly([[30,255],[12,255],[12,345],[30,345]]));both(arc(125,300,5,0,TAU))}
  else{L.push(arc(500,300,70,0,TAU));both(poly([[30,225],[215,225],[215,375],[30,375]]));both(arc(215,300,60,0,TAU));const a=arc(75,300,250,-72*DEG,72*DEG),f=a[0],e=a[a.length-1];both(sub([30,f[1]],f).concat(a.slice(1),sub(e,[30,e[1]]).slice(1)));both(arc(60,300,9,0,TAU));both(sub([45,272],[45,328]))}
  return L;
}
E.FORMS={futbol:[[330,150],[95,300],[225,300],[330,450],[430,300]],basket:[[390,300],[305,135],[305,465],[185,210],[165,400]]};
E.WINDOWS=[[-1,.2],[.24,.48],[.52,.74],[.78,2]];
E.STOPS=[0,.47,.73,1];
E.mount=function(root,o){
  o=Object.assign({sport:'futbol',line:'#F2C230',lineWidth:2.5,mesh:1},o||{});
  const q=s=>root.querySelector('[data-fx="'+s+'"]'),qa=s=>Array.from(root.querySelectorAll('[data-fx="'+s+'"]'));
  const track=q('track'),stage=q('stage'),area=q('area'),field=q('field'),svg=q('svg'),map=q('map');
  if(!track||!stage||!area||!field||!svg)return{destroy(){}};
  const chips=qa('chip'),slots=qa('slot'),caps=qa('cap'),progs=qa('prog'),tiles=qa('tile'),pins=qa('pin'),details=qa('detail'),minis=qa('mini'),magnets=qa('magnet'),trail=qa('trail'),lates=qa('late'),sportBtns=Array.from(root.querySelectorAll('[data-sport-btn]'));
  const $={};['count','counter','card-a','card-b','vsdisc','pulse','details','stamp','link','home','ball','ball-futbol','ball-basket','pending','ok','ring'].forEach(k=>$[k]=q(k));
  const chipIn=chips.map(c=>c.querySelector('[data-fx="chip-in"]')),chipEye=chips.map(c=>c.querySelector('[data-fx="chip-eye"]'));
  const NS='http://www.w3.org/2000/svg';
  let sport=o.sport==='basket'?'basket':'futbol',prev=null,sportAt=-1e9,L=null,P=0,raf=0,t0=performance.now(),last=t0,hopAt=-1e9,hopped=false,tilt=null,asked=false,lastCount='';
  const G={};
  ['futbol','basket'].forEach(s=>{const g=document.createElementNS(NS,'g');g.setAttribute('fill','none');g.setAttribute('stroke',o.line);g.setAttribute('stroke-linecap','round');g.setAttribute('stroke-linejoin','round');g.style.strokeDasharray='1 1';g.style.strokeDashoffset='1';svg.insertBefore(g,svg.firstChild);G[s]={g,raw:[],paths:[],flat:false}});
  function build(port){['futbol','basket'].forEach(s=>{const R=G[s];R.g.innerHTML='';R.flat=false;R.raw=linesFor(s).map(l=>port?l.map(p=>[p[1],p[0]]):l);R.paths=R.raw.map(()=>{const pa=document.createElementNS(NS,'path');pa.setAttribute('pathLength','1');R.g.appendChild(pa);return pa})})}
  function drawGroup(R,cx,cy,amt,rad){const flat=amt<.002;if(flat&&R.flat)return;R.flat=flat;for(let j=0;j<R.raw.length;j++){const pts=R.raw[j];let d='';for(let i=0;i<pts.length;i++){let x=pts[i][0],y=pts[i][1];if(!flat){const dx=cx-x,dy=cy-y,f=amt*Math.exp(-(dx*dx+dy*dy)/(2*rad*rad));x+=dx*f;y+=dy*f}d+=(i?'L':'M')+x.toFixed(1)+','+y.toFixed(1)}R.paths[j].setAttribute('d',d)}}
  const CS=chips.map(()=>({x:0,y:0,vx:0,vy:0,px:0,py:0,vpx:0,vpy:0,ang:0,ok:false}));
  const ptr={x:innerWidth/2,y:innerHeight/2,mouse:false,inside:false,touchAt:-1e9};
  const mc={x:500,y:300,vx:0,vy:0,a:0,va:0},ball={x:innerWidth/2,y:innerHeight/2,vx:0,vy:0,rot:0,o:0,s:1};
  const tr=trail.map(()=>({x:innerWidth/2,y:innerHeight/2}));
  const spr=(s,k,v,t,K,C,dt)=>{s[v]+=(K*(t-s[k])-C*s[v])*dt;s[k]+=s[v]*dt};
  function layout(){
    const sr=stage.getBoundingClientRect(),a=o.area(stage,sr);
    Object.assign(area.style,{left:a.x+'px',top:a.y+'px',width:a.w+'px',height:a.h+'px'});
    let cs=Math.round(clamp(Math.min(a.w,a.h)*.095,32,54)),bench=cs*1.75,bh=Math.max(60,a.h-bench);
    const sL=Math.min(a.w/1000,bh/600),sP=Math.min(a.w/600,bh/1000),port=sP>sL*1.1,s=port?sP:sL;
    const VW=port?600:1000,VH=port?1000:600,fw=VW*s,fh=VH*s,fl=(a.w-fw)/2,ft=Math.max(0,(bh-fh)/2);
    Object.assign(field.style,{left:fl+'px',top:ft+'px',width:fw+'px',height:fh+'px'});
    cs=Math.round(clamp(Math.min(cs,Math.min(fw,fh)*.17),26,54));
    svg.setAttribute('viewBox','0 0 '+VW+' '+VH);
    if(!L||L.port!==port)build(port);else{G.futbol.flat=false;G.basket.flat=false}
    G.futbol.g.setAttribute('stroke-width',o.lineWidth/s);G.basket.g.setAttribute('stroke-width',o.lineWidth/s);
    chips.concat(slots).forEach(c=>{c.style.width=c.style.height=cs+'px';c.style.fontSize=Math.round(cs*.36)+'px'});
    const by=fh+bench*.52,bench5=[0,1,2,3,4].map(j=>[fw-cs*.55-(4-j)*cs*1.1,by]);
    if($.counter)$.counter.style.transform='translate3d('+(bench5[0][0]-cs*.6-$.counter.offsetWidth)+'px,'+(by-$.counter.offsetHeight/2)+'px,0)';
    const t=Math.min(a.w,a.h)/6.4,gx=Math.max(0,(a.w-6*t)/2-t*.6),gy=(a.h-6*t)/2,gap=Math.max(3,t*.08),tc=(c,r)=>({x:gx+(c+.5)*t,y:gy+(r+.5)*t});
    let home=tc(3,1);
    tiles.forEach(el=>{const c=+el.dataset.c,r=+el.dataset.r;Object.assign(el.style,{left:gx+c*t+gap/2+'px',top:gy+r*t+gap/2+'px',width:t-gap+'px',height:t-gap+'px',fontSize:Math.max(9,Math.round(t*.14))+'px'});el._d=Math.hypot(c-3,r-1);if(el.dataset.home)home=tc(c,r)});
    pins.forEach(el=>{el._p=tc(+el.dataset.c,+el.dataset.r)});
    const hl=pins.find(el=>el.dataset.hl)||pins[0];
    if($.link&&hl){$.link.setAttribute('x1',home.x);$.link.setAttribute('y1',home.y);$.link.setAttribute('x2',hl._p.x);$.link.setAttribute('y2',hl._p.y)}
    if($.home)$.home.style.transform='translate3d('+home.x+'px,'+home.y+'px,0)';
    const cw=Math.round(Math.min(260,a.w*.44));[$['card-a'],$['card-b']].forEach(c=>c&&(c.style.width=cw+'px'));
    const ch=Math.max($['card-a']?$['card-a'].offsetHeight:0,$['card-b']?$['card-b'].offsetHeight:0)||160;
    const vr=Math.round(clamp(cw*.19,22,40));[$.vsdisc,$.pulse].forEach(e=>{if(e)e.style.width=e.style.height=vr*2+'px'});if($.vsdisc)$.vsdisc.style.fontSize=Math.round(vr*.78)+'px';
    L={a,cs,port,s,VW,VH,fw,fh,fl,ft,fc:{x:fl+fw/2,y:ft+fh/2},bench5,t,home,cw,ch,vr,stw:$.stamp?$.stamp.offsetWidth:0,sth:$.stamp?$.stamp.offsetHeight:0};
    if($.details)$.details.style.width=a.w+'px';
    o.onLayout&&o.onLayout(L);
  }
  function styleBtns(){sportBtns.forEach(b=>{const on=b.dataset.sportBtn===sport;b.setAttribute('aria-pressed',on?'true':'false');Object.assign(b.style,on?o.btnOn||{}:o.btnOff||{})})}
  function setSport(s,silent){if(!silent&&s===sport)return;if(!silent){prev=sport;sportAt=performance.now()}sport=s;root.dataset.sport=s;styleBtns();if($['ball-futbol'])$['ball-futbol'].style.display=s==='futbol'?'block':'none';if($['ball-basket'])$['ball-basket'].style.display=s==='basket'?'block':'none';o.onSport&&o.onSport(s)}
  const onBtn=e=>setSport(e.currentTarget.dataset.sportBtn);
  sportBtns.forEach(b=>b.addEventListener('click',onBtn));
  const onProg=e=>{const r=track.getBoundingClientRect(),top=scrollY+r.top,tot=r.height-innerHeight;scrollTo({top:top+E.STOPS[+e.currentTarget.dataset.s]*tot,behavior:'smooth'})};
  progs.forEach(el=>el.addEventListener('click',onProg));
  const onMove=e=>{ptr.x=e.clientX;ptr.y=e.clientY;if(e.pointerType==='mouse'){ptr.mouse=true;ptr.inside=true}else ptr.touchAt=performance.now()};
  const onDown=e=>{ptr.x=e.clientX;ptr.y=e.clientY;if(e.pointerType!=='mouse'){ptr.touchAt=performance.now();ptr.mouse=false}};
  const onLeave=()=>{ptr.inside=false};
  const onOri=e=>{if(e.gamma==null)return;tilt={x:clamp(e.gamma/30,-1,1),y:clamp((e.beta-45)/30,-1,1)}};
  const onTouchEnd=()=>{if(asked)return;asked=true;try{if(window.DeviceOrientationEvent&&DeviceOrientationEvent.requestPermission)DeviceOrientationEvent.requestPermission().catch(()=>{})}catch(_){}};
  addEventListener('pointermove',onMove,{passive:true});addEventListener('pointerdown',onDown,{passive:true});document.documentElement.addEventListener('mouseleave',onLeave);addEventListener('deviceorientation',onOri);addEventListener('touchend',onTouchEnd,{passive:true});
  let dead=false;const tick=f=>document.hidden?setTimeout(()=>{if(!dead)f(performance.now())},32):requestAnimationFrame(t=>{if(!dead)f(t)});
  function frame(now){
    raf=tick(frame);
    const dt=Math.min(.05,Math.max(.001,(now-last)/1000));last=now;if(!L)return;
    const it=now-t0,r=track.getBoundingClientRect(),raw=typeof window.__fxP==='number'?window.__fxP:clamp(-r.top/Math.max(1,r.height-innerHeight));
    P+=(raw-P)*(1-Math.exp(-dt*9));if(typeof window.__fxP==='number')P=raw;if(Math.abs(raw-P)<1e-4)P=raw;const p=P;
    const scene=p<.22?0:p<.5?1:p<.75?2:3;
    const z=ease.inOut(seg(p,.23,.36))*(1-ease.inOut(seg(p,.5,.6)));
    const fs=lerp(1,L.t*.6/L.fw,z);
    field.style.transform='translate3d('+(L.home.x-L.fc.x)*z+'px,'+(L.home.y-L.fc.y)*z+'px,0) scale('+fs+')';
    field.style.opacity=1-.6*ease.out(seg(p,.52,.62));
    const fr=field.getBoundingClientRect();
    let tx=null,ty=null,at=0;
    if(ptr.mouse&&ptr.inside){tx=ptr.x;ty=ptr.y;at=1}else if(now-ptr.touchAt<1200){tx=ptr.x;ty=ptr.y;at=1}else if(tilt){tx=fr.left+fr.width*(.5+tilt.x*.4);ty=fr.top+fr.height*(.5+tilt.y*.4);at=.7}
    if(tx!==null){spr(mc,'x','vx',(tx-fr.left)/fr.width*L.VW,110,11,dt);spr(mc,'y','vy',(ty-fr.top)/fr.height*L.VH,110,11,dt)}
    spr(mc,'a','va',at*(1-z)*.32*o.mesh,60,12,dt);
    const sd=ease.out(clamp((now-sportAt)/900)),intro=ease.out(clamp((it-100)/1100)),gA=G[sport];
    gA.g.style.opacity=1;gA.g.style.strokeDashoffset=1-Math.min(intro,sd);
    if(prev){const f=1-clamp((now-sportAt)/380);G[prev].g.style.opacity=f;if(f<=0)prev=null}
    ['futbol','basket'].forEach(s=>{if(s!==sport&&s!==prev)G[s].g.style.opacity=0});
    const am=Math.max(0,mc.a),rad=L.VW*.15;drawGroup(gA,mc.x,mc.y,am,rad);if(prev)drawGroup(G[prev],mc.x,mc.y,am,rad);
    const form=E.FORMS[sport],cOut=seg(p,.24,.31),fsx=fr.width/L.fw;let landed=0,mx=0,my=0;
    if(tx!==null){mx=clamp((tx-(fr.left+fr.width/2))/(fr.width/2),-1.3,1.3);my=clamp((ty-(fr.top+fr.height/2))/(fr.height/2),-1.3,1.3)}
    chips.forEach((c,i)=>{
      const S=CS[i];let gx,gy,sc=1;
      if(i<5){const f=form[i];gx=(L.port?f[1]/600:f[0]/1000)*L.fw;gy=(L.port?f[0]/1000:f[1]/600)*L.fh}else{gx=L.bench5[i-5][0];gy=L.bench5[i-5][1];sc=.84}
      if(!S.ok){S.x=gx;S.y=gy;S.ok=true}
      spr(S,'x','vx',gx,120,16,dt);spr(S,'y','vy',gy,120,16,dt);
      const e0=clamp((it-380-i*95)/650),e=ease.back(e0),dx=S.x-L.fw/2,dy=S.y-L.fh/2,dl=Math.hypot(dx,dy)||1,far=Math.max(L.a.w,L.a.h)*.85;
      c.style.transform='translate3d('+(S.x+dx/dl*far*(1-e)-L.cs/2)+'px,'+(S.y+dy/dl*far*(1-e)-L.cs/2)+'px,0) rotate('+(i%2?1:-1)*140*(1-e)+'deg) scale('+sc+')';
      c.style.opacity=e0>0?1-cOut:0;if(e0>=1)landed++;
      const dep=(4+(i%3)*4)*(L.cs/44),K=36+i*14,idle=tx===null?Math.sin(now/900+i*1.7)*.25:0;
      spr(S,'px','vpx',(mx+idle)*dep,K,9+i*.6,dt);spr(S,'py','vpy',(my+idle*.6)*dep,K,9+i*.6,dt);
      if(chipIn[i])chipIn[i].style.transform='translate3d('+S.px+'px,'+S.py+'px,0)';
      if(chipEye[i]){const ang=tx!==null?Math.atan2(ty-(fr.top+S.y*fsx),tx-(fr.left+S.x*fsx)):(L.port?Math.PI/2:0);let d=ang-S.ang;d=((d+Math.PI)%TAU+TAU)%TAU-Math.PI;S.ang+=d*(1-Math.exp(-dt*10));chipEye[i].style.transform='rotate('+S.ang+'rad)'}
    });
    slots.forEach((el,j)=>{const b=L.bench5[3+j],e0=clamp((it-1300-j*120)/500);el.style.transform='translate3d('+(b[0]-L.cs/2)+'px,'+(b[1]-L.cs/2)+'px,0) scale('+.84*ease.back(e0)+')';el.style.opacity=e0>0?1-cOut:0});
    const ct=landed+'/10';if($.count&&ct!==lastCount){$.count.textContent=ct;lastCount=ct}
    if($.counter)$.counter.style.opacity=clamp((it-500)/400)*(1-cOut);
    if(map){const mi=ease.out(seg(p,.27,.37)),mo=ease.inOut(seg(p,.5,.57)),op=mi*(1-mo);map.style.opacity=op;map.style.visibility=op<.01?'hidden':'visible';map.style.transform='scale('+lerp(.94,1,mi)*lerp(1,1.28,mo)+')';
      if(op>.01){tiles.forEach(el=>{const t=ease.out(seg(p,.27+el._d*.013,.33+el._d*.013));el.style.opacity=t;el.style.transform='scale('+lerp(.5,1,t)+')'});
        const h=ease.out(seg(p,.43,.47));
        pins.forEach((el,i)=>{const t=seg(p,.36+i*.022,.41+i*.022),hl=!!el.dataset.hl;el.style.opacity=clamp(t*2)*(hl?1:1-.55*h);el.style.transform='translate3d('+el._p.x+'px,'+(el._p.y+(1-ease.back(t))*-30)+'px,0) scale('+(hl?1+.08*h:1)+')'});
        if($.ring){const f=(now/1300)%1;$.ring.style.transform='scale('+(1+f*1.8)+')';$.ring.style.opacity=(1-f)*h}
        if($.home)$.home.style.opacity=ease.out(seg(p,.33,.37));
        if($.link)$.link.style.strokeDashoffset=1-ease.inOut(seg(p,.44,.49))}}
    const A=$['card-a'],B=$['card-b'];
    if(A&&B){const fa=seg(p,.56,.66),fly=Math.pow(fa,1.7),rec=bump(seg(p,.66,.71))*12,dip=bump(seg(p,.835,.875))*6,off=L.a.w*.8,ax=L.fc.x-L.vr*.55-L.cw,bx=L.fc.x+L.vr*.55,cy=L.fc.y-L.ch/2+dip,ro=lerp(12,0,ease.out(fa));
      A.style.transform='translate3d('+(ax-(1-fly)*off-rec)+'px,'+cy+'px,0) rotate('+(-ro)+'deg)';B.style.transform='translate3d('+(bx+(1-fly)*off+rec)+'px,'+cy+'px,0) rotate('+ro+'deg)';
      const co=clamp(fa*5);A.style.opacity=co;B.style.opacity=co}
    if($.vsdisc){const vi=seg(p,.55,.61),s=ease.back(vi)*(1+.22*bump(seg(p,.655,.7)));$.vsdisc.style.transform='translate3d('+(L.fc.x-L.vr)+'px,'+(L.fc.y-L.vr)+'px,0) scale('+s+')';$.vsdisc.style.opacity=clamp(vi*2)}
    if($.pulse){const pt=seg(p,.66,.73);$.pulse.style.transform='translate3d('+(L.fc.x-L.vr)+'px,'+(L.fc.y-L.vr)+'px,0) scale('+lerp(.9,3.2,ease.out(pt))+')';$.pulse.style.opacity=pt>0&&pt<1?(1-pt)*.9:0}
    if($.details){$.details.style.transform='translate3d(0,'+(L.fc.y+L.ch/2+16)+'px,0)';details.forEach((el,i)=>{const t=ease.out(seg(p,.68+i*.02,.73+i*.02));el.style.opacity=t;el.style.transform='translate3d(0,'+(1-t)*14+'px,0)'})}
    if($.stamp){const st=seg(p,.78,.84),e=ease.expo(st);$.stamp.style.transform='translate3d('+(L.fc.x-L.stw/2)+'px,'+(L.fc.y-L.sth/2)+'px,0) rotate('+lerp(-26,-8,e)+'deg) scale('+lerp(2.6,1,e)+')';$.stamp.style.opacity=clamp(st*3)}
    if($.ok){const k=seg(p,.79,.81);$.ok.style.opacity=k;if($.pending)$.pending.style.opacity=1-k}
    if(p>.84&&!hopped){hopped=true;hopAt=now}if(p<.8)hopped=false;
    minis.forEach((el,i)=>{const t=(now-hopAt-i*40)/650;el.style.transform='translate3d(0,'+(t>0&&t<1?-Math.abs(Math.sin(t*TAU))*(1-t)*12:0)+'px,0)'});
    caps.forEach(el=>{const s=+el.dataset.s,w=E.WINDOWS[s],i=s===0?1:ease.out(seg(p,w[0]-.035,w[0]+.005)),out=ease.inOut(seg(p,w[1],w[1]+.035)),op=i*(1-out);el.style.opacity=op;el.style.transform='translate3d(0,'+((1-i)*28-out*28)+'px,0)';el.style.visibility=op<.02?'hidden':'visible';o.capFx&&o.capFx(el,i,out)});
    lates.forEach(el=>{const t=ease.out(seg(p,.86,.93));el.style.opacity=t;el.style.transform='translate3d(0,'+(1-t)*16+'px,0)'});
    progs.forEach(el=>{const s=+el.dataset.s,f=el.querySelector('[data-fx="prog-fill"]'),w=[[0,.2],[.24,.48],[.52,.74],[.78,.98]][s];if(f)f.style.transform='scaleX('+Math.max(.0001,s===0?Math.max(seg(p,0,.2),.04):seg(p,w[0],w[1]))+')';el.style.opacity=s===scene?1:.62;el.setAttribute('aria-current',s===scene?'step':'false')});
    const bOn=ptr.mouse&&ptr.inside;root.dataset.ballcursor=bOn?'on':'off';
    let bx=ptr.x,by=ptr.y,bk=0;const f12=1-Math.exp(-dt*12);
    magnets.forEach(m=>{const cap=m.closest('[data-fx="cap"]'),late=m.closest('[data-fx="late"]'),hidden=(cap&&cap.style.visibility==='hidden')||(late&&+late.style.opacity<.5);let txm=0,tym=0,rm=0,sm=1;
      if(bOn&&!hidden){const rr=m.parentElement.getBoundingClientRect(),cx=rr.left+rr.width/2,cy=rr.top+rr.height/2,dx=ptr.x-cx,dy=ptr.y-cy,R=Math.max(rr.width,rr.height)*.5+46;if(Math.hypot(dx,dy)<R){txm=dx*.22;tym=dy*.3;rm=dx/rr.width*7;sm=1.04;bk=1;bx=lerp(ptr.x,cx,.45);by=lerp(ptr.y,cy,.45)}}
      m._x=lerp(m._x||0,txm,f12);m._y=lerp(m._y||0,tym,f12);m._r=lerp(m._r||0,rm,f12);m._s=lerp(m._s||1,sm,f12);m.style.transform='translate3d('+m._x+'px,'+m._y+'px,0) rotate('+m._r+'deg) scale('+m._s+')'});
    if($.ball){spr(ball,'x','vx',bx,520,34,dt);spr(ball,'y','vy',by,520,34,dt);ball.o+=((bOn?1:0)-ball.o)*f12;ball.s+=((bk?1.35:1)-ball.s)*f12;ball.rot+=ball.vx*dt*5.2;
      $.ball.style.transform='translate3d('+(ball.x-11)+'px,'+(ball.y-11)+'px,0) scale('+ball.s+')';$.ball.style.opacity=ball.o;
      const lk=$['ball-'+sport];if(lk)lk.style.transform='rotate('+ball.rot+'deg)';
      const spd=Math.hypot(ball.vx,ball.vy);tr.forEach((t,i)=>{const pv=i?tr[i-1]:ball,f=1-Math.exp(-dt*(30-i*3));t.x+=(pv.x-t.x)*f;t.y+=(pv.y-t.y)*f;trail[i].style.transform='translate3d('+(t.x-5)+'px,'+(t.y-5)+'px,0) scale('+(1-i*.12)+')';trail[i].style.opacity=ball.o*clamp(spd/900)*(.42-i*.07)})}
    o.onFrame&&o.onFrame({p,scene,now,it,L});
  }
  setSport(sport,true);layout();
  const ro=new ResizeObserver(()=>layout());ro.observe(stage);
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(layout);
  raf=tick(frame);
  return{setSport,layout,destroy(){dead=true;cancelAnimationFrame(raf);clearTimeout(raf);ro.disconnect();removeEventListener('pointermove',onMove);removeEventListener('pointerdown',onDown);document.documentElement.removeEventListener('mouseleave',onLeave);removeEventListener('deviceorientation',onOri);removeEventListener('touchend',onTouchEnd);sportBtns.forEach(b=>b.removeEventListener('click',onBtn));progs.forEach(el=>el.removeEventListener('click',onProg));root.dataset.ballcursor='off'}};
};
})();
