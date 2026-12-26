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
// Un punto por campo (o club, si no se sabe el campo) y categoría.
function venues(rows){
  const groups=new Map();
  for(const m of rows){
    const name=m.p||m.l,key=m.pr+'|'+m.e+'|'+name;
    if(!groups.has(key))groups.set(key,{name,e:m.e,pr:m.pr,games:[]});
    groups.get(key).games.push(m);
  }
  const list=[...groups.values()].map(b=>({...b,n:b.games.length,red:b.games.some(m=>assigned(m).length>0),best:Math.min(...b.games.map(rank))}))
    .sort((a,b)=>b.red-a.red||a.best-b.best||b.n-a.n||a.name.localeCompare(b.name));
  // Por turnos (un juvenil, un cadete, un infantil…): así, si no caben todos, se ven todas las categorías.
  const turns=new Map();
  for(const b of list){const key=b.pr+'|'+b.e;b.turn=turns.get(key)||0;turns.set(key,b.turn+1)}
  return list.sort((a,b)=>b.red-a.red||a.turn-b.turn);
}
// Reparte los puntos dentro de su provincia. Van por niveles: al acercar aparecen los que no cabían.
function layout(region,items,least,label){
  if(!items.length)return {blocks:[],step:1,levels:1};
  const {x,y,w,h,parts}=region,inside=(u,v)=>parts.some(a=>a.inside(u,v));
  const free=(u,v)=>inside(u,v)&&!(label&&Math.abs(u-label.u)<label.w&&Math.abs(v-label.v)<label.h);
  const grid=step=>{
    const out=[];
    // Filas alternas desplazadas media posición; 1,2 compensa la inclinación del mapa.
    const rows=Math.floor(h/2/step/1.2),reach=w/2/step;
    for(let i=-rows;i<=rows;i++)for(let j=Math.ceil(-reach-i/2);j<=reach-i/2;j++){
      const u=x+(j+i/2)*step,v=y+i*1.2*step;
      if(free(u,v))out.push({u,v,i,j});
    }
    return out;
  };
  let step=Math.max(least,Math.sqrt(w*h/items.length)),slots=grid(step);
  while(slots.length<items.length&&step*.88>least)slots=grid(step*=.88);
  while(slots.length<Math.min(items.length,6)&&step*.88>least*.6)slots=grid(step*=.88); // islas y zonas estrechas
  // Orden y posición mezclados, siempre igual, para que no parezca una cuadrícula.
  const mix=k=>{const v=Math.sin((k+1)*12.9898)*43758.5453;return v-Math.floor(v)};
  const places=[];
  let levels=0;
  while(places.length<items.length&&levels<9){
    levels++;
    const gap=step/2**(levels-1);
    if(levels>1)slots=grid(gap).filter(a=>a.i%2||a.j%2);
    for(const [,slot] of slots.map((slot,k)=>[mix(k),slot]).sort((a,b)=>a[0]-b[0])){
      const u=slot.u+(mix(places.length+7)-.5)*gap*.3,v=slot.v+(mix(places.length+31)-.5)*gap*.3;
      places.push(free(u,v)?{u,v,level:levels}:{u:slot.u,v:slot.v,level:levels});
    }
  }
  return {blocks:items.slice(0,places.length).map((item,k)=>({...item,...places[k]})),step,levels};
}
// Punto interior más alejado de los bordes: ahí va el nombre de la provincia.
function middle(r){
  if(!r.middle){
    const far=([u,v])=>Math.min(...r.parts.map(({p})=>{let d=Infinity;for(let i=0;i<p.length;i+=2)d=Math.min(d,Math.hypot((p[i]-u)*.6,p[i+1]-v));return d}));
    r.middle=(r.points.length?r.points:[[r.x,r.y]]).map(q=>[far(q),q]).sort((a,b)=>b[0]-a[0])[0][1];
  }
  return r.middle;
}
const dotTones={Juvenil:'#3a3f49',Cadete:'#b57700',Infantil:'#008a61',Alevín:'#7c4489'};
function drawMap(zone,prov,rows,ranking,choose,pickProvince,open,focus){
  const data=window.MAPA.zonas;
  if(!terrain.size){
    prepare('',window.MAPA.vecinos,14);
    for(const [name,r] of Object.entries(data))prepare(name,r.p,8);
    for(const [z,list] of Object.entries(PROVINCIAS.contornos))for(const [name,p] of Object.entries(list))prepare(z+'|'+name,p,5);
    for(const [key,r] of terrain)if(key.startsWith('Canarias|'))r.middle=[r.x,r.y-r.h/2-6]; // en el mar, sin tapar las islas
  }
  const canvas=document.querySelector('#map canvas'),ctx=canvas.getContext('2d');
  const tip=$('tip'),pins=$('pins'),provinces=provincesOf(zone);
  const areas=provinces.length?provinces:[''],ground=name=>terrain.get(name?zone+'|'+name:zone);
  const region=zone?ground(prov):null;
  // Con una división abierta solo salen sus campos.
  const places=zone?venues(focus?rows.filter(m=>leagueKey(m)===focus):rows).filter(b=>areas.includes(b.pr)):[];
  const perArea=new Map(areas.map(a=>[a,places.filter(b=>b.pr===a)]));
  let field=[],least=16,near=1;
  if(region&&!region.fine){ // retícula más fina para la zona ampliada
    const step=Math.max(.35,Math.max(region.w,region.h)/62);
    region.fine=[];
    for(const a of region.parts)for(let x=a.left;x<=a.right;x+=step)for(let y=a.top;y<=a.bottom;y+=step)
      if(a.inside(x,y))region.fine.push([x,y]);
  }
  const map=$('map'),buttons=new Map(),counts=new Map(ranking);
  const controller=new AbortController(),signal=controller.signal;
  const on=(el,type,fn,opts={})=>el.addEventListener(type,fn,{...opts,signal});
  const initial={zone:zone+'|'+prov,dx:0,dy:0,zoom:1,angle:0,tilt:.72};
  const entering=camera?.zone!==initial.zone;
  if(entering)camera={...initial};
  if(entering&&zone&&!reduced.matches&&canvas.animate)
    canvas.animate([{transform:'scale(.82)',opacity:.35},{transform:'scale(1)',opacity:1}],{duration:320,easing:'ease-out'});
  const cam=camera;
  const peak=Math.max(1,...counts.values());
  const weight=name=>Math.sqrt((counts.get(name)||0)/peak);
  const lift=name=>zone?10:4+24*weight(name);
  let width,height,frame,hits=[],plates=[],labelHits=[],centers=[];
  const names=new Map(); // etiquetas con el nombre de cada campo
  const tabs=new Map(),short=provinces.length>4&&canvas.clientWidth<600; // nombres de las provincias; en el móvil, sin número si hay muchas
  if(zone)for(const name of provinces){
    if(name===prov)continue;
    const button=document.createElement('button'),n=places.filter(b=>b.pr===name).reduce((t,b)=>t+b.n,0);
    button.className='prov';
    button.innerHTML=esc(name==='Santa Cruz de Tenerife'?'S. C. Tenerife':name)+(prov||short?'':' <b>'+fmt(n)+'</b>');
    button.setAttribute('aria-label',name+(prov?'':', '+n+' partidos'));
    on(button,'click',()=>pickProvince(name));
    pins.append(button);tabs.set(name,button);
  }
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
  function shape(points){
    ctx.beginPath();
    for(const p of points)ctx.lineTo(...p);
    ctx.closePath();
  }
  function dots(project,scale){
    let spacing=30,total=0;
    const seen=[];
    for(const {blocks,step,levels} of field){
      if(!blocks.length)continue;
      let level=1;
      while(level<levels&&step/2**level*scale>=least)level++;
      spacing=Math.min(spacing,step/2**(level-1)*scale);total+=blocks.length;
      for(const block of blocks)if(block.level<=level){
        const [a,b]=project(block.u,block.v,10);
        seen.push({a,b,block});
      }
    }
    const r=clamp(spacing*.29,3.6,8.5);
    const more=$('mapMore');
    if(more)more.textContent=!total?'':seen.length<total?'Se ven '+fmt(seen.length)+' de '+fmt(total)+' puntos: acerca el mapa y saldrán más.':fmt(total)+(total===1?' punto.':' puntos.');
    hits=seen.filter(({a,b})=>a>-r&&b>-r&&a<width+r&&b<height+r);
    const circle=(a,b,q)=>{ctx.moveTo(a+q,b);ctx.arc(a,b,q,0,Math.PI*2)};
    const fill=(color,list,q)=>{ctx.fillStyle=color;ctx.beginPath();for(const {a,b} of list)circle(a,b,q);ctx.fill()};
    const plain=hits.filter(h=>!h.block.red),taken=hits.filter(h=>h.block.red);
    fill('#fff',plain,r+1);
    for(const [e,color] of Object.entries(dotTones))fill(color,plain.filter(h=>h.block.e===e),r);
    // Aro rojo donde ya va un scouter, por encima de los demás; el centro conserva el color de su categoría.
    const big=Math.max(r,4.6);
    fill('#fff',taken,big+5);fill('#e2231a',taken,big+4);fill('#fff',taken,big+1.4);
    for(const [e,color] of Object.entries(dotTones))fill(color,taken.filter(h=>h.block.e===e),big);
    return {r,spacing};
  }
  let crowded=false;
  function provinceLabels(project){
    for(const [name,b] of tabs){
      const [x,y]=project(...middle(ground(name)),10),w=b.offsetWidth,l=clamp(x-w/2,2,width-w-2),t=y-12;
      const under=(l+w>width-62&&t+26>height-166)||(l+w>width-230&&t<64); // detrás de los botones
      b.style.visibility=x<0||x>width||t<2||t+26>height||(prov&&under)?'hidden':'visible';
      b.style.left=l+'px';b.style.top=t+'px';
      if(b.style.visibility==='visible')labelHits.push({prov:name,l,t,w,h:24});
    }
  }
  function tags(r){ // con pocos puntos a la vista se lee el nombre de cada uno
    const few=hits.length<=(width<600?9:18)?hits:[];
    for(const [block,tag] of names)tag.hidden=!few.some(h=>h.block===block);
    const used=[[width-64,height-170,width,height],[width-230,0,width,72],...labelHits.map(h=>[h.l,h.t,h.l+h.w,h.t+h.h])];
    for(const {a,b} of few)used.push([a-r,b-r,a+r,b+r]);
    for(const {a,b,block} of [...few].sort((p,q)=>q.block.red-p.block.red||q.block.n-p.block.n)){
      let tag=names.get(block);
      if(!tag){
        const m=block.games[0],club=block.games.every(g=>g.l===m.l);
        tag=document.createElement('span');tag.className='place';
        tag.innerHTML=club?teamTag(m.l,m.z):esc(teamName(block.name));
        pins.append(tag);names.set(block,tag);
      }
      const w=tag.offsetWidth,t=tag.offsetHeight,q=r+(block.red?10:6);
      const spot=[[q,-t/2],[-w-q,-t/2],[-w/2,q],[-w/2,-q-t]].map(([dx,dy])=>[a+dx,b+dy])
        .find(([l,y])=>l>=2&&l+w<=width-2&&y>=2&&y+t<=height-2&&!used.some(([p,q,r,s])=>l<r&&l+w>p&&y<s&&y+t>q));
      tag.hidden=!spot;
      if(!spot)continue;
      tag.style.left=spot[0]+'px';tag.style.top=spot[1]+'px';
      used.push([spot[0]-2,spot[1]-2,spot[0]+w+2,spot[1]+t+2]);labelHits.push({block,l:spot[0],t:spot[1],w,h:t});
    }
  }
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
    const regions=zone?areas.map(a=>a?zone+'|'+a:zone):ranking.map(([name])=>name);
    const heart=name=>zone?[terrain.get(name).x,terrain.get(name).y]:data[name].c;
    regions.sort((a,b)=>depth(...heart(a))-depth(...heart(b)));
    // Mantener al menos un punto del terreno dentro del marco, incluso al girar.
    let closest=Infinity,correction;
    for(const name of zone?['']:regions){
      const points=zone?region.fine:terrain.get(name).points;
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
    for(const name of regions){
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
      plates.push({name,path,walls});
      centers.push({name,point:project(...heart(name),z)});
      ctx.save();ctx.translate(0,z);
      ctx.shadowColor='#001a7040';ctx.shadowBlur=10;ctx.shadowOffsetY=4;
      ctx.fillStyle='#8091b0';ctx.fill(path);ctx.restore();
      const off=zone&&prov&&name!==zone+'|'+prov; // provincia vecina de la elegida
      ctx.fillStyle=off?'#b3b8c2':zone||intensity?'#ac302c':'#526891';
      ctx.fill(walls);
      if(zone)continue;
      ctx.fillStyle=intensity?'hsl(3 82% '+(94-44*intensity)+'%)':'#e7ebf4';
      ctx.fill(path);ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.stroke(path);
      ctx.fillStyle=intensity?'#80101966':'#001a7050';
      ctx.beginPath();
      const radius=clamp(scale*2,.75,1.8);
      for(const [u,v] of r.points){
        const [a,b]=project(u,v,z);
        if(a<0||b<0||a>width||b>height)continue;
        ctx.moveTo(a+radius,b);ctx.arc(a,b,radius,0,Math.PI*2);
      }
      ctx.fill();
      // Límite entre provincias
      ctx.beginPath();
      for(const list of Object.values(PROVINCIAS.contornos[name]||{}))for(const p of list){
        ctx.moveTo(...project(p[0],p[1],z));
        for(let i=2;i<p.length;i+=2)ctx.lineTo(...project(p[i],p[i+1],z));
        ctx.closePath();
      }
      ctx.strokeStyle='#ffffffb0';ctx.lineWidth=.8;ctx.stroke();
    }
    if(zone)for(const {name,path} of plates){ // las tapas, después de todos los bordes
      ctx.fillStyle=prov&&name!==zone+'|'+prov?'#eceef2':'#fbeceb';ctx.fill(path);
      ctx.strokeStyle='#fff';ctx.lineWidth=3.4;ctx.lineJoin='round';ctx.stroke(path);
      ctx.strokeStyle=prov&&name!==zone+'|'+prov?'#bfc4ce':'#c77f7a';ctx.lineWidth=1.1;ctx.stroke(path);
    }
    if(zone){
      labelHits=[];
      const {r,spacing}=dots(project,scale);
      crowded=provinces.length&&!prov&&spacing<24;
      provinceLabels(project);tags(r);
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
    const away=h=>Math.hypot(x-h.a,y-h.b),ratio=canvas.width/width;
    const label=labelHits.find(h=>x>=h.l-2&&x<=h.l+h.w+2&&y>=h.t-8&&y<=h.t+h.h+8);
    if(label?.prov)return pickProvince(label.prov);
    const nearest=(list,far)=>list.filter(h=>away(h)<=far).sort((p,q)=>away(p)-away(q))[0];
    const plate=provinces.length?plates.findLast(h=>ctx.isPointInPath(h.path,x*ratio,y*ratio))?.name.split('|')[1]:'';
    let hit=label||nearest(hits.filter(h=>h.block.red),16);
    // Con muchos puntos juntos, o fuera de la provincia abierta, el dedo elige provincia.
    if(!hit&&plate&&plate!==prov&&(crowded||prov))return pickProvince(plate);
    hit=hit||nearest(hits,22);
    if(!hit&&plate&&plate!==prov)return pickProvince(plate);
    tip.hidden=!hit;
    if(!hit)return;
    const {name,games}=hit.block;
    const list=[...games].sort((a,b)=>rank(a)-rank(b)||a.d.localeCompare(b.d)||(a.h||'99').localeCompare(b.h||'99'));
    tip.innerHTML='<div class="row between"><b>'+esc(teamName(name))+'<small>'+esc(hit.block.e+(hit.block.pr?' · '+hit.block.pr:''))+'</small></b><button aria-label="Cerrar">×</button></div>'+(unsure(games[0])?'<p class="tipField">'+fieldText(games[0])+'</p>':'')+directions(games[0])+'<div class="tipList">'+
      list.map(m=>'<p><span class="badge '+tone(m)+'">'+esc(leagueName(m.c,m.e))+'</span><small>'+esc(m.g)+' · '+esc(pretty(m.d))+' · '+esc(m.h||'Sin hora')+'</small>'+versus(m)+(assigned(m).length?' <em>Con scouter</em>':'')+'</p>').join('')+
      '</div><button class="primary">Ver en Partidos</button>';
    tip.querySelector('.primary').onclick=()=>open(name,hit.block);
    tip.querySelector('[aria-label=Cerrar]').onclick=()=>tip.hidden=true;
  }
  const controls=document.createElement('div');
  controls.className='mapTools';
  controls.innerHTML='<button aria-label="Acercar">+</button><button aria-label="Alejar">−</button><button aria-label="Centrar" title="Centrar">◎</button>';
  map.append(controls);
  const [plus,minus,reset]=controls.children;
  const most=()=>clamp(Math.max(0,...field.map(a=>least/near/(a.step/2**(a.levels-1))))*1.03,6,40); // hasta que quepan todos los puntos
  function update(){
    const limit=(size)=>size*(cam.zoom-.35)/2;
    cam.dx=clamp(cam.dx,-limit(width),limit(width));
    cam.dy=clamp(cam.dy,-limit(height),limit(height));
    canvas.style.touchAction=cam.zoom>1?'none':'pan-y'; // sin acercar, el dedo baja la página
    plus.disabled=cam.zoom>=most();minus.disabled=cam.zoom<=1;
    tip.hidden=true;
    if(!frame)frame=requestAnimationFrame(paint);
  }
  function zoom(factor,x=width/2,y=height*.55){
    const next=clamp(cam.zoom*factor,1,most());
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
    if(zone){
      least=width<600?14:16;
      near=Math.min(width/(region.w*1.1),(height-65)/(region.h*initial.tilt*1.14));
      names.forEach(tag=>tag.remove());names.clear();
      field=areas.filter(a=>perArea.get(a).length).map(a=>{
        const r=ground(a),tab=tabs.get(a),[u,v]=middle(r);
        return layout(r,perArea.get(a),least/near,tab&&{u,v,w:(tab.offsetWidth/2+8)/near,h:22/near/initial.tilt});
      });
    }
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
