// Mis tareas: tablero de columnas de cada persona. Las tarjetas se arrastran con el ratón o con el dedo.
// Los partidos asignados entran solos; en Hecho están los marcados como vistos.
const stages=[['pendiente','Pendiente',0],['curso','En curso',3],['revision','En revisión',2],['hecho','Hecho',0]];
const taskSoon=14,taskPast=30; // días de partidos que se enseñan por delante y por detrás
let tasks=new Map(),tasksReady=false,tasksFailed=false,lanes=false,carry=null,justCarried=false;
const dayNumber=d=>Date.parse(d+'T12:00:00Z')/864e5;
const laneNames=['Juvenil','Cadete','Infantil','Alevín',''];

function clearTasks(){
  dropCarry();tasks=new Map();tasksReady=tasksFailed=lanes=justCarried=false;
  if($('task')){$('task').close();$('task').replaceChildren()}
}
function watchTasks(uid,token){
  subscriptions.push(api.tasks(uid,rows=>{
    if(token!==generation)return;
    tasks=new Map(rows.map(r=>[r.docId,r]));tasksReady=true;tasksFailed=false;
    if(location.hash==='#tareas')refresh();
  },()=>{if(token===generation){tasksFailed=true;if(location.hash==='#tareas')refresh()}}));
}
function taskCards(){
  const now=localDate(new Date()),from=shift(now,-taskPast),to=shift(now,taskSoon),list=[];
  for(const r of ownFull){
    const m=findMatch(r.partido),t=tasks.get(r.docId);
    if(!m)continue;
    const stage=r.visto?'hecho':t&&t.columna!=='hecho'?t.columna:'pendiente';
    if(m.d<from||m.d>to&&stage==='pendiente'&&!t)continue;
    const day=dayNumber(m.d)+(Number((m.h||'23:59').slice(0,2))||0)/24;
    list.push({id:r.docId,m,row:r,stage,lane:m.e,order:t?.columna===stage?t.orden:stage==='hecho'?-day:day});
  }
  for(const t of tasks.values())if(!t.partido)list.push({id:t.docId,t,stage:t.columna,lane:t.edad||'',order:t.orden});
  list.sort((a,b)=>a.order-b.order||(a.id<b.id?-1:1));
  const last={};
  for(const c of list)last[c.stage]=c.order=Math.max(c.order,(last[c.stage]??-1e9)+1e-4); // sin empates: siempre cabe otra en medio
  return list;
}
function taskCard(c){
  const late=!c.m&&c.t.fecha&&c.stage!=='hecho'&&c.t.fecha<localDate(new Date());
  const day=c.m?c.m.d:c.t.fecha,name=c.m?teamName(c.m.l)+' – '+teamName(c.m.v):c.t.texto;
  return '<button type="button" class="task '+(c.lane?tone({e:c.lane,c:''}).split(' ')[0]:'')+'" data-task="'+esc(c.id)+'" data-order="'+c.order+'" data-lane="'+c.lane+'" aria-label="'+esc(name+(day?', '+pretty(day):''))+'. Abrir">'+
    '<span class="taskTop"><span>'+(c.m?'Partido':'Tarea')+'</span>'+(c.lane?'<span class="dot">'+c.lane+'</span>':'')+'</span>'+
    '<b>'+(c.m?versus(c.m):esc(c.t.texto))+'</b>'+
    '<span class="taskFoot">'+(day?'<span class="'+(late?'late':'')+'">'+icon(accountIcons.agenda)+esc(short(day))+'</span>':'')+
      (c.m?'<span>'+esc(c.m.h||'Sin hora')+'</span><span>'+esc(c.m.z)+'</span>':'')+face(personName(user),profile.foto)+'</span></button>';
}
function taskView(){
  if(carry){deferred=true;return} // con una tarjeta en la mano no se redibuja
  const list=taskCards(),old=$('board'),left=old?.scrollLeft||0,before=old&&places();
  const held=document.activeElement?.dataset?.task;
  const cell=(stage,lane)=>'<div class="cellTask" data-stage="'+stage+'"'+(lane===undefined?'':' data-cell="'+lane+'"')+'>'+
    list.filter(c=>c.stage===stage&&(lane===undefined||c.lane===lane)).map(taskCard).join('')+
    (lane===undefined?'<button type="button" class="addTask" data-add="'+stage+'"><span aria-hidden="true">+</span> Añadir tarea</button>':'')+'</div>';
  const used=laneNames.filter(l=>list.some(c=>c.lane===l));
  $('view').innerHTML='<div class="row between taskHead"><h2>Mis tareas <small id="taskCount"></small></h2><div class="switch"><button type="button" data-lanes="" aria-pressed="'+!lanes+'">Estado</button><button type="button" data-lanes="1" aria-pressed="'+lanes+'">Por categoría</button></div></div>'+
    (tasksFailed?'<p class="warn">No se pudieron cargar tus tareas. Comprueba la conexión y vuelve a abrir la app.</p>':'')+
    '<div id="board" class="'+(lanes?'lanes':'')+'">'+
      stages.map(([k,name])=>'<div class="stage" data-head="'+k+'"><b>'+name+'</b><span class="tally"></span><em hidden>Muchas a la vez</em><button type="button" data-add="'+k+'" aria-label="Añadir tarea en '+name+'">+</button></div>').join('')+
      (lanes?used.map(l=>'<h3 class="lane"><span class="'+(l?tone({e:l,c:''}).split(' ')[0]+' dot':'dot')+'">'+(l||'Sin categoría')+'</span> <small>'+list.filter(c=>c.lane===l).length+'</small></h3>'+stages.map(([k])=>cell(k,l)).join('')).join('')
        :stages.map(([k])=>cell(k)).join(''))+'</div>'+
    '<p class="taskHelp">Arrastra una tarjeta a otra columna; en el móvil, mantenla pulsada un momento. Tus partidos entran solos '+taskSoon+' días antes y, al pasarlos a Hecho, quedan como vistos. Este tablero solo lo ves tú.</p>';
  const board=$('board');
  board.scrollLeft=left;taskCounts(false);
  if(before)glide(before);
  if(held)[...board.querySelectorAll('.task')].find(b=>b.dataset.task===held)?.focus({preventScroll:true});
  $('view').querySelectorAll('[data-lanes]').forEach(b=>b.onclick=()=>{lanes=!!b.dataset.lanes;refresh(true)});
  board.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>editTask(null,b.dataset.add));
  board.onclick=e=>{const b=e.target.closest('.task');if(b&&!justCarried)editTask(b.dataset.task)};
  board.ondragstart=e=>e.preventDefault();
  board.oncontextmenu=e=>{if(carry||e.pointerType==='touch')e.preventDefault()};
  board.onpointerdown=grab;
  board.onkeydown=taskKeys;
}
function taskCounts(animate=true){
  const board=$('board');let total=0;
  for(const [k,,limit] of stages){
    const n=board.querySelectorAll('[data-stage="'+k+'"] .task').length,head=board.querySelector('[data-head="'+k+'"]'),num=head.querySelector('.tally');
    const text=limit?n+'/'+limit:String(n),over=limit>0&&n>limit;total+=n;
    if(num.textContent!==text){
      num.textContent=text;
      if(animate&&!reduced.matches)num.animate([{transform:'translateY(7px)',opacity:0},{transform:'none',opacity:1}],220);
    }
    head.classList.toggle('over',over);head.querySelector('em').hidden=!over;
    board.querySelectorAll('[data-stage="'+k+'"]').forEach(c=>c.classList.toggle('full',over));
  }
  $('taskCount').textContent=total+(total===1?' tarjeta':' tarjetas');
}
// Las tarjetas se deslizan desde donde estaban hasta su sitio nuevo.
const places=()=>new Map([...$('board').querySelectorAll('.task')].map(b=>[b.dataset.task,b.getBoundingClientRect()]));
function glide(before){
  if(reduced.matches)return;
  const moved=[...$('board').querySelectorAll('.task')];
  moved.forEach(b=>b.getAnimations().forEach(a=>a.id==='glide'&&a.cancel()));
  const now=moved.map(b=>b.getBoundingClientRect());
  moved.forEach((b,i)=>{
    const was=before.get(b.dataset.task);if(!was)return;
    const x=was.left-now[i].left,y=was.top-now[i].top;
    if(Math.abs(x)+Math.abs(y)>1)b.animate([{transform:'translate('+x+'px,'+y+'px)'},{transform:'none'}],{duration:300,easing:'cubic-bezier(.2,.8,.2,1)',id:'glide'});
  });
}

// Coger, llevar y soltar
function grab(e){
  justCarried=false;
  const card=e.target.closest('.task');
  if(!card||carry||e.button||!e.isPrimary)return;
  const c=carry={card,id:card.dataset.task,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY,pointer:e.pointerId,touch:e.pointerType!=='mouse',live:false};
  if(c.touch)c.timer=setTimeout(()=>{if(carry===c)lift()},220);
}
function lift(){
  const c=carry,r=c.card.getBoundingClientRect(),ghost=c.card.cloneNode(true);
  c.live=true;c.dx=c.x0-r.left;c.dy=c.y0-r.top;c.h=r.height;c.gx=c.x-c.dx;c.gy=c.y-c.dy;c.tilt=0;
  ghost.classList.add('carried');ghost.removeAttribute('data-task');ghost.setAttribute('aria-hidden','true');ghost.tabIndex=-1;
  ghost.style.width=r.width+'px';ghost.style.height=r.height+'px';
  document.body.append(ghost);c.ghost=ghost;
  c.card.style.height=r.height+'px';c.card.classList.add('hole');
  $('board').classList.add('carrying');document.body.classList.add('carryingTask');
  if(c.touch)navigator.vibrate?.(10);
  c.from=c.card.parentElement;c.after=c.card.previousElementSibling;
  follow();
}
function follow(){
  const c=carry;if(!c?.live||c.done)return;
  const board=$('board');
  if(!board||!c.card.isConnected)return dropCarry();
  const b=board.getBoundingClientRect(),edge=56;
  // Al acercarse a un borde, el tablero o la página se mueven solos
  const push=(at,low,high)=>at<low+edge?-Math.min(1,(low+edge-at)/edge):at>high-edge?Math.min(1,(at-high+edge)/edge):0;
  if(board.scrollWidth>board.clientWidth+2)board.scrollLeft+=12*push(c.x,Math.max(0,b.left),Math.min(innerWidth,b.right));
  const down=push(c.y,0,innerHeight-90);if(down)scrollBy(0,12*down);
  const x=c.x-c.dx,y=c.y-c.dy,speed=x-c.gx;
  c.gx+=(x-c.gx)*.45;c.gy+=(y-c.gy)*.45;
  c.tilt+=((reduced.matches?0:Math.max(-7,Math.min(7,speed*.5)))-c.tilt)*.16;
  c.ghost.style.transform='translate('+c.gx+'px,'+c.gy+'px) rotate('+c.tilt.toFixed(2)+'deg) scale(1.02)';
  aim();
  c.frame=requestAnimationFrame(follow);
}
function aim(){
  const c=carry,match=ownFull.some(r=>r.docId===c.id),cells=[...$('board').querySelectorAll('.cellTask')].filter(k=>!lanes||!match||k.dataset.cell===c.card.dataset.lane);
  let best=null,far=Infinity;
  const y=c.y-c.dy+c.h/2;
  for(const k of cells){
    const r=k.getBoundingClientRect();
    const d=Math.max(r.left-c.x,0,c.x-r.right)*3+(lanes?Math.max(r.top-c.y,0,c.y-r.bottom):0);
    if(d<far){far=d;best=k}
  }
  if(!best)return;
  const top=best.getBoundingClientRect().top;
  // offsetTop no cuenta la animación en marcha: así las tarjetas no bailan
  const next=[...best.querySelectorAll('.task:not(.hole)')].find(b=>y<top+b.offsetTop+b.offsetHeight/2)||best.querySelector('.addTask');
  if(best===c.cell&&next===c.next)return;
  if(best!==c.cell){c.cell?.classList.remove('aim');best.classList.add('aim')}
  c.cell=best;c.next=next;
  if(c.card.parentElement===best&&c.card.nextElementSibling===next)return;
  const before=places();
  best.insertBefore(c.card,next||null);
  glide(before);taskCounts();
}
function letGo(){
  const c=carry;clearTimeout(c.timer);
  if(!c.live){carry=null;return}
  aim();c.done=true;justCarried=true;cancelAnimationFrame(c.frame);
  setTimeout(()=>{justCarried=false},350);
  const same=c.card.parentElement===c.from&&c.card.previousElementSibling===c.after;
  const change=same?null:placed(c.card);
  const finish=()=>{if(carry!==c)return;dropCarry();if(change)storeTask(change);refresh(true)};
  const r=c.card.getBoundingClientRect(),card=c.card.getAnimations().find(a=>a.id==='glide');
  card?.finish();
  const to=card?c.card.getBoundingClientRect():r;
  if(reduced.matches)return finish();
  const fly=c.ghost.animate([{transform:c.ghost.style.transform},{transform:'translate('+to.left+'px,'+to.top+'px)'}],{duration:210,easing:'cubic-bezier(.2,.8,.2,1)',fill:'forwards'});
  fly.onfinish=finish;setTimeout(finish,400); // por si la pestaña se oculta a mitad
}
function dropCarry(){
  const c=carry;if(!c)return;
  carry=null;clearTimeout(c.timer);cancelAnimationFrame(c.frame);c.ghost?.remove();
  c.card.classList.remove('hole');c.card.style.height='';c.cell?.classList.remove('aim');
  $('board')?.classList.remove('carrying');document.body.classList.remove('carryingTask');
}
function cancelCarry(){const live=carry?.live;dropCarry();if(live){justCarried=true;setTimeout(()=>{justCarried=false},350);refresh(true)}}
addEventListener('pointermove',e=>{
  const c=carry;if(!c||c.done||e.pointerId!==c.pointer)return;
  c.x=e.clientX;c.y=e.clientY;
  if(c.live)return;
  const far=Math.hypot(c.x-c.x0,c.y-c.y0);
  if(c.touch){if(far>9){clearTimeout(c.timer);carry=null}} // está desplazando la página
  else if(far>5)lift();
});
addEventListener('pointerup',e=>{if(carry&&!carry.done&&e.pointerId===carry.pointer){carry.x=e.clientX;carry.y=e.clientY;letGo()}});
addEventListener('pointercancel',e=>{if(carry&&!carry.done&&e.pointerId===carry.pointer)cancelCarry()});
addEventListener('touchmove',e=>{if(carry?.live&&e.cancelable)e.preventDefault()},{passive:false});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&carry&&!carry.done)cancelCarry()});
addEventListener('keydown',e=>{if(e.key==='Escape'&&carry&&!carry.done)cancelCarry()});
addEventListener('hashchange',()=>{if(carry)dropCarry()});

// Sitio de una tarjeta según las que tiene encima y debajo
function placed(card){
  const cell=card.parentElement,near=b=>b?.classList.contains('task')?Number(b.dataset.order):null;
  const up=near(card.previousElementSibling),down=near(card.nextElementSibling);
  return {id:card.dataset.task,columna:cell.dataset.stage,
    orden:up!==null&&down!==null?(up+down)/2:up!==null?up+1:down!==null?down-1:0,
    ...(cell.dataset.cell===undefined?{}:{edad:cell.dataset.cell})};
}
// Se guarda y se ve al momento; si es un partido, Hecho y Visto van siempre juntos.
function storeTask({id,...change}){
  const row=ownFull.find(r=>r.docId===id),old=tasks.get(id);
  const {docId,...data}={uid:user,texto:'',edad:'',fecha:'',partido:row?row.partido:'',columna:'pendiente',orden:0,...old,...change};
  if(row)data.edad='';
  const seen=data.columna==='hecho',turn=row&&row.visto!==seen;
  tasks.set(id,{...data,docId:id});
  if(turn)row.visto=seen;
  return write(api.saveTask(id,data,turn?seen:undefined));
}
function endOf(stage,skip){
  const list=taskCards().filter(c=>c.stage===stage&&c.id!==skip);
  return list.length?list.at(-1).order+1:0;
}
function taskKeys(e){
  const card=e.target.closest('.task'),step={ArrowLeft:-1,ArrowRight:1}[e.key],move={ArrowUp:-1,ArrowDown:1}[e.key];
  if(!card||carry||!step&&!move||e.metaKey||e.ctrlKey||e.altKey)return;
  e.preventDefault();
  const id=card.dataset.task,at=stages.findIndex(s=>s[0]===card.parentElement.dataset.stage);
  if(step){
    const to=stages[at+step]?.[0];if(!to)return;
    storeTask({id,columna:to,orden:endOf(to,id)});
  }else{
    const other=move<0?card.previousElementSibling:card.nextElementSibling;
    if(!other?.classList.contains('task'))return;
    move<0?other.before(card):other.after(card);
    storeTask(placed(card));
  }
  refresh(true);
}

function editTask(id,stage='pendiente'){
  let box=$('task');
  if(!box){box=document.createElement('dialog');box.id='task';document.body.append(box)}
  const c=id&&taskCards().find(x=>x.id===id);
  if(id&&!c)return;
  const m=c?.m,t=c?.t||{texto:'',edad:'',fecha:''},now=c?c.stage:stage;
  const pick=(name,label,values,value)=>'<label>'+label+'<select name="'+name+'">'+values.map(([v,s])=>'<option value="'+v+'"'+(v===value?' selected':'')+'>'+s+'</option>').join('')+'</select></label>';
  box.setAttribute('aria-label',m?'Partido':id?'Editar tarea':'Tarea nueva');
  box.innerHTML='<form method="dialog"><button type="button" class="shutTask" aria-label="Cerrar">×</button>'+
    (m?'<small>'+esc([m.z,m.e,m.c].join(' · '))+'</small><h2>'+versus(m)+'</h2><p>'+esc(pretty(m.d))+' · '+esc(m.h||'Hora por confirmar')+'<br>'+esc(venue(m))+'</p>'+directions(m)
      :'<h2>'+(id?'Editar tarea':'Tarea nueva')+'</h2><label>Qué hay que hacer<textarea name="texto" rows="2" maxlength="140" required placeholder="Llamar al entrenador del infantil A">'+esc(t.texto)+'</textarea></label><div class="pair">'+
        pick('edad','Categoría',[['','Sin categoría'],...laneNames.slice(0,4).map(e=>[e,e])],t.edad)+'<label>Fecha<input type="date" name="fecha" value="'+esc(t.fecha)+'"></label></div>')+
    pick('columna','Columna',stages.map(s=>[s[0],s[1]]),now)+
    '<div class="row taskButtons">'+(m?'<button type="button" class="toMatch">Ver en Mi agenda</button>':id?'<button type="button" class="dropTask">Eliminar</button>':'')+'<button class="primary">'+(id?'Guardar':'Añadir')+'</button></div></form>';
  const form=box.firstChild,f=form.elements;
  form.querySelector('.shutTask').onclick=()=>box.close();
  box.onclick=e=>{if(e.target===box)box.close()};
  if(form.querySelector('.toMatch'))form.querySelector('.toMatch').onclick=()=>{box.close();setPeriod(m.d,'day');go('agenda')};
  if(form.querySelector('.dropTask'))form.querySelector('.dropTask').onclick=()=>ask('¿Eliminar esta tarea? No se puede recuperar.','Eliminar',()=>{
    box.close();tasks.delete(id);write(api.dropTask(id));refresh(true);
  });
  form.onsubmit=e=>{
    e.preventDefault();
    const columna=f.columna.value,change={id:id||crypto.randomUUID()+'__'+user,columna};
    if(!m){
      change.texto=f.texto.value.trim();change.edad=f.edad.value;change.fecha=f.fecha.value;
      if(!change.texto){f.texto.value='';f.texto.reportValidity();return}
    }
    box.close();
    if(m&&columna===now)return;
    change.orden=id&&columna===now?c.order:endOf(columna,id);
    storeTask(change);refresh(true);
  };
  box.showModal();
}
