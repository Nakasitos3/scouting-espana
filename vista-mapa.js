'use strict';
const terrain=new Map();
function polygon(p){
  const xs=p.filter((_,i)=>!(i%2)),ys=p.filter((_,i)=>i%2);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  function inside(x,y){
    if(x<left||x>right||y<top||y>bottom)return false;
    let hit=false;
    for(let i=0,j=p.length-2;i<p.length;j=i,i+=2){
      if((p[i+1]>y)!==(p[j+1]>y)&&x<p[i]+(y-p[i+1])*(p[j]-p[i])/(p[j+1]-p[i+1]))hit=!hit;
    }
    return hit;
  }
  return {p,left,right,top,bottom,inside};
}
function prepare(name,paths,step){
  const parts=paths.map(polygon),points=[];
  for(const a of parts){
    for(let x=Math.ceil(a.left/step)*step;x<=a.right;x+=step)
      for(let y=Math.ceil(a.top/step)*step;y<=a.bottom;y+=step)
        if(a.inside(x,y))points.push([x,y]);
  }
  const min=k=>Math.min(...parts.map(a=>a[k])),max=k=>Math.max(...parts.map(a=>a[k]));
  const w=max('right')-min('left'),h=max('bottom')-min('top');
  terrain.set(name,{parts,points,w,h,x:min('left')+w/2,y:min('top')+h/2});
}
function layout(region,rows){
  const groups=new Map();
  for(const m of rows){
    const name=m.p||m.l;
    if(!groups.has(name))groups.set(name,{name,n:0,red:false,games:[]});
    const group=groups.get(name);
    group.n++;group.games.push(m);group.red ||= assigned(m).length>0;
  }
  const items=[...groups.values()].sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name)).slice(0,400);
  if(!items.length)return [];
  const {x,y,w,h,parts}=region;
  let step=Math.sqrt(w*h/items.length),slots=[];
  while(slots.length<items.length&&step>0.001){
    slots=[];
    for(let i=0;i<=h/2/step;i++)for(let j=0;j<=w/2/step;j++){
      for(const dx of j?[j,-j]:[0])for(const dy of i?[i,-i]:[0]){
        const u=x+dx*step,v=y+dy*step;
        if(parts.some(a=>a.inside(u,v)))slots.push({u,v,step,d:i*i+j*j});
      }
    }
    step*=0.84;
  }
  // Se ocupan los huecos centrales y se barajan siempre igual, para que las alturas queden repartidas.
  slots=slots.sort((a,b)=>a.d-b.d).slice(0,items.length);
  const mix=i=>{const v=Math.sin((i+1)*12.9898)*43758.5453;return v-Math.floor(v)};
  slots=slots.map((slot,i)=>[mix(i),slot]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
  return items.map((item,i)=>({...item,...slots[i]})).sort((a,b)=>a.v-b.v);
}
// Cada categoría con su tono: cara izquierda, derecha y techo.
const blockTones={Juvenil:['#2a2e35','#4b515c','#a9aeb8'],Cadete:['#6e4800','#a96f00','#e0b05a'],Infantil:['#005c41','#007d58','#69bfa3'],Alevín:['#4f2a5e','#74407f','#b993c2']};
function drawMap(zone,rows,ranking,choose,open,focus){
  const data=window.MAPA.zonas;
  if(!terrain.size){
    prepare('',window.MAPA.vecinos,14);
    for(const [name,r] of Object.entries(data))prepare(name,r.p,8);
  }
  const canvas=document.querySelector('#map canvas'),ctx=canvas.getContext('2d');
  const tip=$('tip'),pins=$('pins'),region=terrain.get(zone);
  const blocks=zone?layout(region,rows):[];
  for(const block of blocks){ // con una división abierta, solo se levantan sus campos
    const shown=focus?block.games.filter(m=>leagueKey(m)===focus):block.games;
    block.shown=shown;
    block.red=shown.some(m=>assigned(m).length>0);
    block.parts=Object.keys(blockTones).map(e=>[e,shown.filter(m=>m.e===e).length]).filter(x=>x[1]);
  }
  if(region&&!region.fine){ // retícula más fina para la zona ampliada
    const step=Math.max(.35,Math.max(region.w,region.h)/62);
    region.fine=[];
    for(const a of region.parts)for(let x=a.left;x<=a.right;x+=step)for(let y=a.top;y<=a.bottom;y+=step)
      if(a.inside(x,y))region.fine.push([x,y]);
  }
  const map=$('map'),buttons=new Map(),counts=new Map(ranking);
  const controller=new AbortController(),signal=controller.signal;
  const on=(el,type,fn,opts={})=>el.addEventListener(type,fn,{...opts,signal});
  const initial={zone,dx:0,dy:0,zoom:1,angle:0,tilt:.72};
  const entering=camera?.zone!==zone;
  if(entering)camera={...initial};
  if(entering&&zone&&!reduced.matches&&canvas.animate)
    canvas.animate([{transform:'scale(.82)',opacity:.35},{transform:'scale(1)',opacity:1}],{duration:320,easing:'ease-out'});
  const cam=camera;
  const peak=Math.max(1,...counts.values());
  const weight=name=>Math.sqrt((counts.get(name)||0)/peak);
  const lift=name=>zone?10:4+24*weight(name);
  let width,height,frame,hits=[],plates=[],labelHits=[],centers=[];
  if(!zone)for(const [name,n] of ranking){
    const button=document.createElement('button');
    if(n){
      const label=document.createElement('span');
      label.textContent=name+' '+fmt(n);
      button.append(label);
    }
    on(button,'click',()=>choose(name));
    pins.append(button);buttons.set(name,button);
  }
  function labels(project){
    labelHits=[];
    const at=new Map(ranking.map(([name])=>[name,project(...data[name].c,lift(name))]));
    // Los puntos también ocupan sitio: ninguna etiqueta puede taparlos.
    const used=[...at.values()].map(([x,y])=>[x-9,y-9,x+9,y+9]);
    used.push([width-60,height-166,width,height]);
    const dots=used.length-1;
    for(const [index,[name,n]] of ranking.entries()){
      const [x,y]=at.get(name);
      const b=buttons.get(name);
      b.className='pin'+(n?' live':'');
      b.style.left=x+'px';b.style.top=y+'px';
      b.setAttribute('aria-label',name+', '+n+' partidos');

      b.style.zIndex=String(20-ranking.findIndex(r=>r[0]===name));

      if(!n)continue;
      const label=b.firstChild;label.hidden=false;
      
      const w=Number(label.dataset.width)||label.offsetWidth;
      label.dataset.width=w;
      let placed=false;
      const spots=[[-w/2,-40],[-w/2,12],[13,-14],[-w-13,-14],[4,-42],[-w-4,-42],[4,14],[-w-4,14]];
      // Las tres zonas con más partidos siempre llevan etiqueta, aunque tape algún punto vecino.
      for(const [dx,dy,over] of index<3?[...spots,...spots.map(p=>[...p,true])]:spots){
        const l=x+dx,t=y+dy;
        if(placed||l<2||l+w>width-2||t<0||t+29>height)continue;
        if((over?used.slice(dots):used).some(([a,c,d,e])=>l<d&&l+w>a&&t<e&&t+29>c))continue;
        used.push([l-2,t-2,l+w+2,t+31]);placed=true;labelHits.push({name,l,t,w});
        label.style.left=22+dx+'px';label.style.top=22+dy+'px';break;
      }
      if(!placed)label.hidden=true;
    }
  }
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function paint(){
    frame=0;
    ctx.clearRect(0,0,width,height);
    const {angle,zoom,tilt}=cam;
    const c=Math.cos(angle),s=Math.sin(angle);
    const x=zone?region.x:-315,y=zone?region.y:-3930;
    const w=zone?region.w:1300,h=zone?region.h:1000;
    const scale=zoom*Math.min(width/(w*(zone?1.1:1.02)),(height-65)/(h*tilt*1.14));
    const depth=(u,v)=>(u-x)*s+(v-y)*c;
    function project(u,v,z=0){
      return [width/2+cam.dx+scale*((u-x)*c-(v-y)*s),height*.55+cam.dy+scale*tilt*depth(u,v)-z];
    }
    const names=zone?[zone]:ranking.map(([name])=>name);
    names.sort((a,b)=>depth(...data[a].c)-depth(...data[b].c));
    // Mantener al menos un punto del terreno dentro del marco, incluso al girar.
    let closest=Infinity,correction;
    for(const name of names){
      const r=terrain.get(name);
      const points=zone?r.fine:r.points;
      for(let i=0;i<points.length;i+=8){
        const [px,py]=project(...points[i],lift(name));
        const dx=clamp(px,36,width-36)-px,dy=clamp(py,36,height-36)-py;
        const d=dx*dx+dy*dy;
        if(d<closest){closest=d;correction=[dx,dy]}
        if(!d)break;
      }
      if(!closest)break;
    }
    if(closest&&correction){cam.dx+=correction[0];cam.dy+=correction[1]}
    plates=[];centers=[];hits=[];
    for(const name of names){
      const r=terrain.get(name),z=lift(name),intensity=weight(name);
      const path=new Path2D(),walls=new Path2D();
      for(const {p} of r.parts){
        let last=project(p.at(-2),p.at(-1),z);
        path.moveTo(...last);
        for(let i=0;i<p.length;i+=2){
          const pt=project(p[i],p[i+1],z);
          path.lineTo(...pt);
          walls.moveTo(...last);walls.lineTo(...pt);
          walls.lineTo(pt[0],pt[1]+z);walls.lineTo(last[0],last[1]+z);
          walls.closePath();last=pt;
        }
        path.closePath();
      }
      ctx.save();ctx.translate(0,z);
      ctx.shadowColor='#001a7040';ctx.shadowBlur=10;ctx.shadowOffsetY=4;
      ctx.fillStyle='#8091b0';ctx.fill(path);ctx.restore();
      ctx.fillStyle=intensity?'#ac302c':'#526891';
      ctx.fill(walls);
      ctx.fillStyle=zone?'#fbeceb':intensity?'hsl(3 82% '+(94-44*intensity)+'%)':'#e7ebf4';
      ctx.fill(path);ctx.strokeStyle='#fff';ctx.stroke(path);
      ctx.fillStyle=zone?'#a0231930':intensity?'#80101966':'#001a7050';
      ctx.beginPath();
      const radius=clamp(scale*2,.75,1.8);
      for(const [u,v] of zone?r.fine:r.points){
        const [a,b]=project(u,v,z);
        if(a<0||b<0||a>width||b>height)continue;
        ctx.moveTo(a+radius,b);ctx.arc(a,b,radius,0,Math.PI*2);
      }
      ctx.fill();
      plates.push({name,path,walls});
      centers.push({name,point:project(...data[name].c,z)});
    }
    function face(color,...points){
      ctx.beginPath();for(const p of points)ctx.lineTo(...p);
      ctx.closePath();ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#11131822';ctx.stroke();
    }
    const max=Math.max(1,...blocks.map(b=>b.shown.length));
    for(const block of blocks.sort((a,b)=>depth(a.u,a.v)-depth(b.u,b.v))){
      const {u,v,red,shown,parts,step}=block;
      const [a,b]=project(u,v,lift(zone));
      const s=Math.min(21,step*scale*.33),d=s*.5;
      if(!shown.length){
        face('#e4d3d2',[a-s,b],[a,b-d],[a+s,b],[a,b+d]);
        continue;
      }
      const high=height*(.02+.2*shown.length/max),top=b-high;
      let base=b,roof;
      for(const [e,k] of parts){
        const next=base-high*k/shown.length,[left,right,light]=blockTones[e];
        face(left,[a-s,next],[a,next+d],[a,base+d],[a-s,base]);
        face(right,[a,next+d],[a+s,next],[a+s,base],[a,base+d]);
        base=next;roof=light;
      }
      face(red?'#e2231a':roof,[a-s,top],[a,top-d],[a+s,top],[a,top+d]);
      hits.push({a,b,s,d,top,block});
    }
    if(!zone)labels(project);
  }
  function tap(x,y){
    if(frame){cancelAnimationFrame(frame);paint()}
    if(!zone){
      const label=labelHits.find(h=>x>=h.l&&x<=h.l+h.w&&y>=h.t&&y<=h.t+29);
      const distance=h=>Math.hypot(x-h.point[0],y-h.point[1]);
      const near=centers.sort((a,b)=>distance(a)-distance(b))[0];
      const ratio=canvas.width/width;
      const plate=plates.findLast(h=>ctx.isPointInPath(h.path,x*ratio,y*ratio)||ctx.isPointInPath(h.walls,x*ratio,y*ratio));
      const target=label||(near&&distance(near)<10?near:plate)||(near&&distance(near)<=22?near:null);
      if(target)choose(target.name);
      return;
    }
    const hit=hits.findLast(({a,b,s,d,top})=>Math.abs(a-x)<=Math.max(7,s)&&y>=top-d&&y<=b+d);
    tip.hidden=!hit;
    if(!hit)return;
    const {name,shown}=hit.block;
    const list=[...shown].sort((a,b)=>rank(a)-rank(b)||a.d.localeCompare(b.d)||(a.h||'99').localeCompare(b.h||'99'));
    tip.innerHTML='<div class="row between"><b>'+esc(teamName(name))+'</b><button aria-label="Cerrar">×</button></div><div class="tipList">'+
      list.map(m=>'<p><span class="badge '+tone(m)+'">'+esc(leagueName(m.c,m.e))+'</span><small>'+esc(m.g)+' · '+esc(pretty(m.d))+' · '+esc(m.h||'Sin hora')+'</small>'+versus(m)+(assigned(m).length?' <em>Con scouter</em>':'')+'</p>').join('')+
      '</div><button class="primary">Ver en Partidos</button>';
    tip.querySelector('.primary').onclick=()=>open(name);
    tip.querySelector('[aria-label=Cerrar]').onclick=()=>tip.hidden=true;
  }
  const controls=document.createElement('div');
  controls.className='mapTools';
  controls.innerHTML='<button aria-label="Acercar">+</button><button aria-label="Alejar">−</button><button aria-label="Centrar" title="Centrar">◎</button>';
  map.append(controls);
  const [plus,minus,reset]=controls.children;
  function update(){
    const limit=(size)=>size*(cam.zoom-.35)/2;
    cam.dx=clamp(cam.dx,-limit(width),limit(width));
    cam.dy=clamp(cam.dy,-limit(height),limit(height));
    canvas.style.touchAction=cam.zoom>1?'none':'pan-y'; // sin acercar, el dedo baja la página
    plus.disabled=cam.zoom>=6;minus.disabled=cam.zoom<=1;
    tip.hidden=true;
    if(!frame)frame=requestAnimationFrame(paint);
  }
  function zoom(factor,x=width/2,y=height*.55){
    const next=clamp(cam.zoom*factor,1,6);
    if(next===cam.zoom)return false;
    const k=next/cam.zoom;
    cam.dx=cam.dx*k+(x-width/2)*(1-k);
    cam.dy=cam.dy*k+(y-height*.55)*(1-k);
    cam.zoom=next;
    if(next===1)cam.dx=cam.dy=0;
    update();return true;
  }
  const point=e=>{const box=canvas.getBoundingClientRect();return {x:e.clientX-box.left,y:e.clientY-box.top}};
  on(plus,'click',()=>zoom(1.4));
  on(minus,'click',()=>zoom(1/1.4));
  on(reset,'click',()=>{Object.assign(cam,initial);update()});
  on(canvas,'wheel',e=>{
    const p=point(e);
    if(zoom(Math.exp(-e.deltaY*(e.deltaMode ? .04 : .002)),p.x,p.y))e.preventDefault();
  },{passive:false});
  on(canvas,'contextmenu',e=>e.preventDefault());
  const pointers=new Map();
  let origin,dragged;
  on(canvas,'pointerdown',e=>{
    if(pointers.size>=2)return;
    canvas.setPointerCapture(e.pointerId);
    dragged=pointers.size>0||e.button!==0;
    origin={...point(e),time:e.timeStamp};
    pointers.set(e.pointerId,point(e));
  });
  on(canvas,'pointermove',e=>{
    const old=pointers.get(e.pointerId);
    if(!old)return;
    const p=point(e);
    if(!dragged&&Math.hypot(p.x-origin.x,p.y-origin.y)<5)return;
    dragged=true;
    const dx=p.x-old.x,dy=p.y-old.y;
    pointers.set(e.pointerId,p);
    if(pointers.size===2){
      const q=pointers.get([...pointers.keys()].find(id=>id!==e.pointerId));
      const distance=a=>Math.max(1,Math.hypot(a.x-q.x,a.y-q.y));
      const angle=a=>Math.atan2(a.y-q.y,a.x-q.x);
      cam.angle+=angle(p)-angle(old);
      zoom(distance(p)/distance(old),(q.x+p.x)/2,(q.y+p.y)/2);
      cam.dx+=dx/2;cam.dy+=dy/2;
    }else if(e.shiftKey||(e.buttons&2)||(e.pointerType==='touch'&&cam.zoom===1)){
      cam.angle+=dx*.009;
      if(e.pointerType!=='touch')cam.tilt=clamp(cam.tilt+dy*.004,.42,.95);
    }else{cam.dx+=dx;cam.dy+=dy}
    update();
  });
  function end(e){
    if(!pointers.delete(e.pointerId))return;
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(e.type==='pointerup'&&!dragged&&e.timeStamp-origin.time<500&&Math.hypot(point(e).x-origin.x,point(e).y-origin.y)<5)tap(point(e).x,point(e).y);
    dragged=true;
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])on(canvas,type,end);
  function resize(){
    if(width===canvas.clientWidth&&height===canvas.clientHeight)return;
    width=canvas.clientWidth;height=canvas.clientHeight;
    const ratio=Math.min(2,devicePixelRatio);
    canvas.width=width*ratio;canvas.height=height*ratio;ctx.scale(ratio,ratio);
    update();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);resize();
  return ()=>{
    tip.replaceChildren();controller.abort();observer.disconnect();cancelAnimationFrame(frame);
    for(const id of pointers.keys())if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    controls.remove();pins.replaceChildren();
  };
}
