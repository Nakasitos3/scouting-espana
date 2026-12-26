'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const normed=new Map(); // se repiten mucho los mismos textos: se calculan una vez
const norm = s => {
  let n=normed.get(s);
  if(n===undefined)normed.set(s,n=String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim());
  return n;
};
const zones = ['Galicia','Asturias','Cantabria','País Vasco','Navarra','Castilla y León','La Rioja','Aragón','Cataluña','Extremadura','Madrid','Castilla-La Mancha','C. Valenciana','Baleares','Andalucía','Murcia','Canarias','Ceuta','Melilla'];
const codes = 'GAL AST CAN PV NAV CYL RIO ARA CAT EXT MAD CLM CV BAL AND MUR IC CE ME'.split(' ');
const pad = n => String(n).padStart(2,'0');
function localDate(d){
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
}
function shift(day,n){
  const d = new Date(day+'T12:00:00');
  d.setDate(d.getDate()+n);
  return localDate(d);
}
function monday(day){
  return shift(day,-((new Date(day+'T12:00:00').getDay()+6)%7));
}
const today = () => monday(localDate(new Date()));
const pretty = day => new Date(day+'T12:00:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'short',year:'numeric'});
const sources = window.PARTIDOS?.fuentes || {};
const original = [];
for(const source of Object.values(sources)){
  for(const [id,index,z,j,d,h,l,v,p] of source.partidos || []){
    const [e,s,c,g] = source.grupos[index];
    original.push({id:String(id),z,e,s,c,g,j,d,h,l:source.equipos[l],v:source.equipos[v],p:(source.campos[p] || '').replace(/(\s*\(H[A-Z]?\))+$/,''),u:(source.actualizado||'').slice(0,10)});
  }
}

const api=window.datos;
let weekReady=false,assignments=[],manual=[],people=[],scouts=[],profile={},lots=[],weekNotes=[];
const rights={verAsignaciones:'Ve quién va a cada partido',verNotas:'Lee los comentarios de todos',asignar:'Asigna partidos a otros',cargar:'Carga partidos',equipo:'Gestiona el equipo'};
const boss=()=>profile.rol==='responsable';
const allowed=(p,k)=>p.permisos?.[k]??(k==='verAsignaciones');
const can=k=>boss()||allowed(profile,k);
const scope=(k,values)=>boss()||!profile[k]?.length?values:values.filter(v=>profile[k].includes(v));
const myZones=()=>scope('zonas',zones);
const myAges=()=>scope('edades',ages.slice(1));
const teamName=value=>value===value.toUpperCase()?value.replace(/(?:[A-Z]\.){2,}|\p{L}+/gu,w=>w.includes('.')?w:w[0]+w.slice(1).toLowerCase()):value;
// Escudo pequeño junto al nombre. Si no hay o no carga, queda solo el nombre.
const crests=window.ESCUDOS||{madrid:{},honor:{}};
const zoneCrests=new Map(); // zona -> equipo -> dirección del escudo (llega con los partidos de las federaciones)
function crest(name,z){
  const own=crests.honor[name],i=!z||z==='Madrid'?crests.madrid[name]:undefined;
  const src=own?'escudos/'+own:zoneCrests.get(z)?.get(name)||(i===undefined?'':crests.web+encodeURIComponent(crests.archivos[i]));
  return src?'<img class="crest" src="'+esc(src)+'" alt="" width="20" height="20" loading="lazy" decoding="async">':'';
}
const teamTag=(name,z)=>{ // el escudo no se separa de la primera palabra
  const [first,...rest]=teamName(name).split(' ');
  return '<span class="team">'+crest(name,z)+esc(first)+'</span>'+(rest.length?' '+esc(rest.join(' ')):'');
};
document.addEventListener('error',e=>{if(e.target.className==='crest')e.target.remove()},true);
const personName=id=>people.find(p=>p.docId===id)?.nombre||'Sin ficha';
// Piezas de diseño: círculo con iniciales, anillo de avance, barra de rayas por categoría y tarjeta por edad.
const face=(name,photo)=>'<span class="face" aria-hidden="true">'+(photo?'<img src="'+esc(photo)+'" alt="">':esc((String(name).match(/\p{L}+/gu)||['?']).slice(0,2).map(w=>w[0]).join('').toUpperCase()))+'</span>';
const avatar=id=>face(personName(id),people.find(p=>p.docId===id)?.foto);
const gauge=(n,of)=>'<i class="gauge" style="--p:'+(of?Math.min(100,100*n/of):0)+'%"></i>';
const ticks=rows=>rows.length?'<div class="ticks" aria-hidden="true">'+myAges().map(e=>[e,rows.filter(m=>m.e===e).length]).filter(x=>x[1]).map(([e,n])=>'<i class="'+tone({e,c:''})+'" style="flex-grow:'+n+'"></i>').join('')+'</div>':'';
const ageCards=(list,row)=>'<div class="ageCards">'+[...groupBy(list,g=>g.age)].map(([e,own])=>'<section class="'+own[0].tone.split(' ')[0]+'"><h4 class="ageHead">'+e+'</h4>'+own.map(row).join('')+'</section>').join('')+'</div>';
const icon=d=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
const docKey=(id,uid)=>encodeURIComponent(id)+'__'+uid;
let user=null, start=today(), page=0, filters={}, weekly=[], all=[], draft='';
let byMatch,byMatchOf;
const assigned=m=>{
  if(byMatchOf!==assignments){byMatch=groupBy(assignments,a=>a.id);byMatchOf=assignments}
  return byMatch.get(m.id)||[];
};
function ask(message,label,action){
  const dialog=$('question');
  $('message').textContent=message;
  $('accept').textContent=label;
  dialog.returnValue='';
  dialog.onclose=()=>{if(dialog.returnValue==='yes') action()};
  dialog.showModal();
}
function resetFilters(){
  filters={};
  page=0;
}
function go(name){
  page=0;
  if(location.hash==='#'+name) render();
  else location.hash=name;
}
const ages=['','Juvenil','Cadete','Infantil','Alevín'];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const fmt=n=>n.toLocaleString('es-ES',{useGrouping:'always'});
const weeks=new Map(), dates=new Map();
let ordered,previous=-1,dispose=()=>{},camera=null;
// División de Honor: el PDF oficial no trae horas y pone casi todo en domingo. Si una fila cargada
// es uno de esos partidos, no se añade otro: solo se le cambian el día y la hora.
let honor,dated=new Map(); // dated: esos partidos ya con su día y hora
let hours=new Map(); // día, hora y campo puestos por el scouter
const isHonor=m=>m.c==='División de Honor Juvenil'&&!m.id.startsWith('manual:');
const stamped=r=>localDate(r.creado?.toDate?.()||new Date()); // día en que se guardó
let homes=null; // campos habituales; se rehacen al cambiar los partidos
function indexWeeks(){
  if(!honor){honor=new Map();original.forEach((m,i)=>{if(isHonor(m))honor.set(key(m),i)})}
  const extra=[];
  dated=new Map();
  all=original.slice();
  for(const m of manual){
    const i=m.c==='División de Honor Juvenil'?honor.get(key(m)):undefined;
    if(i===undefined)extra.push(m);
    else all[i]={...original[i],d:m.d,h:m.h||original[i].h,p:original[i].p||m.p,u:original[i].p?original[i].u:m.u,dated:true};
    if(i!==undefined)dated.set(all[i].id,all[i]);
  }
  all=all.concat(extra);
  if(hours.size)all.forEach((m,i)=>{
    const o=hours.get(m.id);
    if(!o)return;
    all[i]={...m,d:o.d,h:o.h||m.h,p:o.p||m.p,u:o.p?stamped(o):m.u,byHand:true};
    dated.set(m.id,all[i]);
  });
  if(all.some(m=>m.pr===undefined)){const of=setProvinces(all);for(const m of all)m.pr=of(m)}
  homes=null;
  weeks.clear();
  const z=myZones(),e=myAges();
  for(const m of all){
    if(!z.includes(m.z)||!e.includes(m.e))continue;
    if(!dates.has(m.d)) dates.set(m.d,monday(m.d));
    const w=dates.get(m.d);
    if(!weeks.has(w)) weeks.set(w,[]);
    weeks.get(w).push(m);
  }
  ordered=[...weeks.keys()].sort();
  for(const rows of weeks.values()) rows.sort((a,b)=>(a.d+(a.h||'99')).localeCompare(b.d+(b.h||'99')));
}
indexWeeks();
const busy=w=>(weeks.get(w)||[]).length>=(myZones().length===zones.length&&myAges().length===ages.length-1?50:1);
const opening=()=>busy(start)?start:ordered.find(w=>w>start&&busy(w))||start;

function enter(){
  resetFilters();
  start=opening();setPeriod(mainDay(start),boss()?'month':'week'); // con parón (Navidad, Semana Santa) se abre en la siguiente semana con jornada
  splash.ready();
  if(!splash.on)splash.play();
  watchWeek();
  if(location.hash)render();else go(boss()?'direccion':'inicio');
}
const routes=['inicio','partidos','agenda','cargar','equipo','direccion','club','tareas'];
const weekRoutes=['inicio','partidos','agenda','direccion'];
const paths=['M3 10L12 3L21 10V21H15V14H9V21H3Z','M3 5H21V19H3ZM12 5V19M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0','M4 6H20V21H4ZM4 11H20M8 3V8M16 3V8','M4 16V21H20V16M12 16V3M6 9L12 3L18 9'];

paths.push('M4 20V16Q12 10 20 16V20ZM8 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0','M3 4H10V13H3ZM14 4H21V9H14ZM14 13H21V20H14ZM3 17H10V20H3Z');
const short=d=>new Date(d+'T12:00:00').toLocaleDateString('es',{day:'numeric',month:'short'});
const weekName=w=>{const end=shift(w,6);return (w.slice(0,7)===end.slice(0,7)?Number(w.slice(-2)):short(w))+'–'+short(end)};
// Periodo: Día, Semana o Mes. Es el mismo en Mapa, Partidos, Mi agenda y Dirección.
let span='week',at='',month='',loaded=[],extra='',older=false,miniOpen=null;
function setPeriod(day,s=span){
  if(s!=='dates')usual=s;
  at=day;span=s;start=monday(day);month=s==='week'?monthOf(start):day.slice(0,7);
}
function periodWeeks(){
  if(span==='dates')return [...new Set(chosen.days.map(monday))];
  if(span!=='month')return [start];
  const [first,last]=monthRange(month),list=[];
  for(let w=first;w<=last;w=shift(w,7))list.push(w);
  return list;
}
const periodRows=()=>periodWeeks().flatMap(w=>weeks.get(w)||[]).filter(m=>span==='day'?m.d===at:span==='week'||(span==='dates'?chosen.set.has(m.d):m.d.startsWith(month)));
const inScope=m=>fits(m,'z')&&fits(m,'pr')&&fits(m,'e');
const noProvince='Sin provincia segura';
const provincesOf=z=>Object.keys(PROVINCIAS.contornos[z]||{}).sort((a,b)=>a.localeCompare(b,'es'));
const whenText=()=>span==='dates'?'en estas fechas':span==='month'?'este mes':span==='week'?'esta semana':at===localDate(new Date())?'hoy':'este día';
function periodTitle(){
  const say=(d,o)=>new Date(d+'T12:00:00').toLocaleDateString('es-ES',o),long={day:'numeric',month:'long'};
  if(span==='month')return monthName(month);
  if(span==='dates')return longDates(chosen);
  if(span==='day')return say(at,{weekday:'long',...long});
  const end=shift(start,6);
  return 'semana del '+(start.slice(0,7)===end.slice(0,7)?Number(start.slice(-2)):say(start,long))+' al '+say(end,long);
}
function change(day,s=span==='dates'&&!chosen.set.has(day)?usual:span){
  flush();setPeriod(day,s);page=0;picked='';older=false;extra='';resetDates();
  if(periodWeeks().join()!==loaded.join())watchWeek();
  render();
}
// El día con más partidos de la semana; hoy, si es la semana en curso y aún queda alguno.
function mainDay(w){
  const now=localDate(new Date()),n={};
  for(const m of weeks.get(w)||[])if(inScope(m))n[m.d]=(n[m.d]||0)+1;
  return Object.keys(n).sort((a,b)=>(b===now)-(a===now)||n[b]-n[a]||a.localeCompare(b))[0]||shift(w,5);
}
function choosePeriod(s){
  if(s===span)return;
  const now=localDate(new Date()),here=span==='dates'?chosen.set.has(now):span==='month'?now.startsWith(month):monday(now)===start;
  if(s==='month')return change(at,s);
  if(picked)return change(picked,s);
  if(here)return change(now,s);
  if(span==='month'){
    const w=ordered.find(x=>monthOf(x)===month&&busy(x));
    return change(w?mainDay(w):month+'-07',s);
  }
  change(s==='day'&&!weekly.some(m=>m.d===at&&inScope(m))?mainDay(start):at,s);
}
// Barra de arriba: Día, Semana o Mes, mini calendario y zona y edad.
function periodBar(route){
  const now=localDate(new Date()),own=route==='agenda';
  const rows=weekly.filter(inScope),open=!!miniOpen;
  const label=span==='dates'?sayDates(chosen.days,chosen.name,false):span==='month'?monthName(month):span==='week'?weekName(start):new Date(at+'T12:00:00').toLocaleDateString('es-ES',{weekday:'short',day:'numeric',month:'short'}).replace(',','');
  const unit={day:'Día',week:'Semana',month:'Mes'};
  let next;
  if(!own&&!rows.length){
    const end=span==='dates'?chosen.days.at(-1):span==='month'?month+'-31':span==='week'?shift(start,6):at;
    for(const w of ordered)if(shift(w,6)>end&&(next=weeks.get(w).find(m=>m.d>end&&inScope(m))))break;
  }
  $('week').innerHTML='<div class="when"><button id="fold" aria-expanded="'+open+'" aria-controls="mini">'+icon(paths[2])+'<b>'+esc(label)+'</b></button>'+
    '<div class="steps">'+(span==='dates'?'':'<button id="prev" aria-label="'+unit[span]+' anterior">'+icon('M15 5L8 12L15 19')+'</button>')+'<button id="now">Hoy</button>'+(span==='dates'?'':'<button id="next" aria-label="'+unit[span]+' siguiente">'+icon('M9 5L16 12L9 19')+'</button>')+'</div><div id="scope">'+clubButton()+'</div>'+
    '<div class="mini" id="mini" role="dialog" aria-label="Buscar fechas"'+(open?'':' hidden')+'>'+datePanel()+'</div></div>'+
    '<p class="seeing'+(own||rows.length?' quiet':'')+'" role="status">'+(own?'':'<b>'+esc(periodTitle())+'</b><span>'+(rows.length?fmt(rows.length)+(rows.length===1?' partido':' partidos'):'Sin partidos '+whenText()+(filters.z||filters.e?' con este filtro':''))+'</span>'+(next?'<button id="jump">Próximos · '+esc(pretty(next.d))+'</button>':''))+'</p>';
  const step=k=>change(span==='month'?moveMonth(month,k)+'-01':shift(at,span==='week'?7*k:k));
  if($('prev')){$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1)}
  $('now').onclick=()=>change(now,usual);
  $('fold').onclick=()=>showMini($('mini').hidden);
  if(next)$('jump').onclick=()=>change(next.d);
  if(open)bindDates();
}
// El panel de fechas sale del botón y se cierra al elegir día, al tocar fuera o con Escape.
function showMini(on){
  miniOpen=on;
  const box=$('mini');
  if(!box)return;
  if(on){showClubs(false);showAccount(false);resetDates();bindDates()}
  box.hidden=!on;$('fold').setAttribute('aria-expanded',on);
  if(on){popIn(box);if(matchMedia('(pointer:fine)').matches)$('dateText').focus({preventScroll:true})}
}
document.addEventListener('click',e=>{if(miniOpen&&e.target.isConnected&&!e.target.closest('#mini,#fold,.steps'))showMini(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&miniOpen){showMini(false);$('fold')?.focus()}});
function render(){
  if(!user)return;
  deferred=false;
  flush();
  dispose();
  if(location.hash==='#espana'){location.replace('#inicio');return}
  if(myZones().length===1)filters.z=myZones()[0]; // con una sola comunidad, el mapa se abre en ella
  $('warnings').innerHTML=['rfef','madrid'].map(k=>{
    const f=sources[k];
    return f?.ok?'':'<p class="warn">'+(k==='rfef'?'RFEF':'Madrid')+(f?' · Falló la actualización.':' · Sin datos. Comprueba partidos.js.')+'</p> ';
  }).join('');
  if(!can('verAsignaciones'))$('warnings').insertAdjacentHTML('beforeend','<p class="warn">Solo ves tus asignaciones: puede que otro scouter ya vaya</p>');
  const tabs={...(boss()?{direccion:'Dirección'}:{}),inicio:'Mapa',partidos:'Partidos',agenda:'Mi agenda'};
  if(can('cargar'))tabs.cargar='Cargar';
  if(can('equipo'))tabs.equipo='Equipo';
  const hash=location.hash.slice(1);
  const route=Object.keys(tabs).includes(hash)?hash:hash==='club'&&clubReady()||hash==='tareas'?hash:'inicio';
  if(hash!==route)history.replaceState(null,'','#'+route);
  const pos=routes.indexOf(route);
  if(pos!==previous){
    scrollTo(0,0);page=0;camera=null;miniOpen=false;showClubs(false);
    if(!reduced.matches && $('view').animate) $('view').animate([{opacity:0,transform:'translateX('+Math.sign(pos-previous)*24+'px)'},{opacity:1,transform:'none'}],260);
  }

  userBar();
  const fresher=news().length;
  $('tabs').innerHTML=Object.entries(tabs).map(([k,v])=>'<a aria-label="'+v+(k==='agenda'&&fresher?' · '+fresher+(fresher===1?' novedad':' novedades'):'')+'" href="#'+k+'" '+((route==='club'?clubFrom:route==='tareas'?'agenda':route)===k?'aria-current="page"':'')+'><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="'+paths[routes.indexOf(k)]+'"/></svg>'+(k==='agenda'&&fresher?'<i class="count">'+fresher+'</i>':'')+'<span>'+v+'</span></a>').join('');
  weekly=periodRows();
  if(!wantedWeeks().every(w=>loaded.includes(w)))watchWeek(); // la página de un club necesita toda la temporada
  const held=document.activeElement,spot=!held?.closest?.('#week')?'':held.id?'#'+held.id:held.dataset.span?'[data-span='+held.dataset.span+']':held.dataset.pick?'[data-pick="'+held.dataset.pick+'"]':'';
  if(route==='club')clubBar();else if(weekRoutes.includes(route))periodBar(route);else $('week').replaceChildren();
  ({partidos:matches,agenda:agendaView,inicio:home,cargar:upload,equipo:team,direccion:direction,club:clubView,tareas:taskView})[route]();
  if(spot)$('week').querySelector(spot)?.focus({preventScroll:true});
  previous=pos;
}
const fields={z:'Zona',pr:'Provincia',e:'Edad',s:'Sexo',c:'Competición',g:'Grupo',state:'Estado'};
const states=['Libre','Asignado','Repetido','Visto'];
function fits(m,k){
  const v=filters[k];
  if(!v) return true;

  if(k==='state'){
    const a=assigned(m);
    return [!a.length,a.length>0,a.length>1,a.some(x=>x.seen)][states.indexOf(v)];
  }
  if(k==='pr')return (m.pr||noProvince)===v;
  return String(m[k])===v;
}
function options(values,value){
  return values.map(v=>'<option value="'+esc(v)+'" '+(value===v?'selected':'')+'>'+esc(({M:'Masculino',F:'Femenino'})[v]||v)+'</option>').join('');
}
function matches(){
  $('view').innerHTML='<div class="finder"><input aria-label="Equipo o campo" placeholder="Buscar equipo o campo" type="search" id="search" value="'+esc(filters.q)+'"><details id="panel"><summary id="active"></summary><div class="grid" id="filters"></div></details></div><div class="row between"><span id="count"></span><span class="tools"><button id="clear">Borrar filtros</button>'+lookSwitch()+'</span></div>'+legend('<small>Más intenso, más importante</small>')+'<div id="past"></div><div id="list"></div>';
  $('clear').onclick=()=>{filters={};page=0;render()};
  let typing;
  $('search').oninput=e=>{filters.q=e.target.value;page=0;clearTimeout(typing);typing=setTimeout(()=>{if($('search')===e.target)results()},140)};
  buildFilters();
  results();
}
function buildFilters(){
  if(!provincesOf(filters.z).length)delete filters.pr;
  const keys=Object.keys(fields).filter(k=>k!=='pr'||provincesOf(filters.z).length),tops=keys.indexOf('e')+1;
  let pool=weekly;
  const labels=keys.map(k=>{
    const values=k==='z'?myZones():k==='pr'?[...provincesOf(filters.z),noProvince]:k==='state'?states:k==='e'?myAges():
      [...new Set(pool.map(m=>String(m[k])))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}));
    if(filters[k] && !values.includes(filters[k])) filters[k]='';
    pool=pool.filter(m=>fits(m,k));
    const top=keys.indexOf(k)<tops,list='<select id="filter-'+k+'"'+(top?' aria-label="'+fields[k]+'"':'')+'><option value="">'+(top?fields[k]+': todas':'Todo')+'</option>'+options(values,filters[k])+'</select>';
    return top?list:'<label>'+fields[k]+list+'</label>';
  });
  $('scope').innerHTML=clubButton()+labels.slice(0,tops).join('');
  $('filters').innerHTML=labels.slice(tops).join('');
  keys.forEach((key,i)=>$('filter-'+key).onchange=()=>{
    const el=$('filter-'+key);
    filters[keys[i]]=el.value;
    page=0;
    if(i<tops)render();else{buildFilters();results()}
    $('filter-'+key).focus({preventScroll:true});
  });
}
const byText=new Intl.Collator('es',{numeric:true}).compare;
function results(){
  $('clear').hidden=!Object.values(filters).some(Boolean);
  $('active').textContent='Más filtros · '+Object.keys(fields).slice(3).filter(k=>filters[k]).length;
  const q=norm(filters.q||'');
  const rows=weekly.filter(m=>Object.keys(fields).every(k=>fits(m,k)) && (!q||norm([m.l,m.v,m.p].join(' ')).includes(q)));
  const order=new Map(rows.map(m=>[m,rank(m)]));
  rows.sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:order.get(a)-order.get(b)||byText(a.c,b.c)||byText(a.g,b.g)||byText(a.h||'99',b.h||'99'));
  $('count').textContent=fmt(rows.length)+(rows.length===1?' partido':' partidos')+(fresh()?' · Datos del '+fresh():'')+(rows.some(fromCeroacero)?' · División de Honor y Liga Nacional: con datos de ceroacero.es':'');
  // En el mes en curso se empieza por hoy; lo anterior, a un toque.
  const now=localDate(new Date()),past=!older&&(span==='month'&&now.startsWith(month)||span==='dates')?rows.filter(m=>m.d<now).length:0;
  const hide=past&&past<rows.length;
  $('past').innerHTML=hide?'<button id="older">Ver también '+(past===1?'1 partido anterior':fmt(past)+' partidos anteriores')+' a hoy</button>':'';
  if(hide)$('older').onclick=()=>{older=true;page=0;results()};
  draw(hide?rows.slice(past):rows,false);
}
// Donde los horarios no llegan solos (Cataluña, C. Valenciana y División de Honor) los pone el scouter.
const timeable=m=>m.d>=localDate(new Date())&&lotsReady&&(m.c==='División de Honor Juvenil'||m.id.startsWith('manual:')&&!official.has(m.z));
function timeForm(m){
  const box=document.createElement('details');
  box.className='timeForm';box.dataset.key='hora:'+m.id;
  box.innerHTML='<summary>'+(m.byHand?'Hora y campo puestos a mano · Cambiar':'Poner hora y campo')+'</summary><div>'+
    '<label>Día<input type="date" value="'+esc(m.d)+'"></label><label>Hora<input type="time" value="'+esc(m.h||'')+'"></label>'+
    '<label>Campo<input type="text" maxlength="120" value="'+esc(m.p||'')+'"></label>'+
    '<button>Guardar</button>'+(m.byHand?'<button>Quitar</button>':'')+'<small role="status">Lo verá todo el equipo.</small></div>';
  const [d,h,p]=box.querySelectorAll('input'),[save,drop]=box.querySelectorAll('button');
  save.onclick=()=>{
    if(!d.value){box.querySelector('small').textContent='Pon el día del partido.';return}
    document.activeElement.blur();
    write(api.setTime(m,{d:d.value,h:h.value,p:p.value.trim()}),()=>notice('Hora y campo guardados.'));
  };
  if(drop)drop.onclick=()=>write(api.clearTime(m),()=>notice('Hora y campo quitados.'));
  return box;
}
// Partidos en tarjetas o en líneas. Se recuerda en cada aparato.
let inLines=false;
try{inLines=localStorage.getItem('vista-partidos')==='lineas'}catch{}
const unfolded=new Set(); // líneas abiertas como tarjeta
const perPage=()=>inLines?200:60;
const lookSwitch=()=>'<span class="switch look" role="group" aria-label="Ver partidos en">'+[['cards','Tarjetas','M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],['lines','Líneas','M4 6h16M4 12h16M4 18h16']].map(([k,name,d])=>
  '<button data-look="'+k+'" aria-pressed="'+((k==='lines')===inLines)+'" aria-label="'+name+'" title="'+name+'"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg><span>'+name+'</span></button>').join('')+'</span>';
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-look]');
  if(!b||(b.dataset.look==='lines')===inLines)return;
  // Se sigue por el mismo partido que se estaba viendo.
  const cards=[...document.querySelectorAll('#list article')],at=scrollY>200?cards.findIndex(c=>c.getBoundingClientRect().bottom>90):-1;
  const id=cards[at]?.dataset.match,index=page*perPage()+Math.max(0,at);
  inLines=!inLines;unfolded.clear();
  try{localStorage.setItem('vista-partidos',inLines?'lineas':'tarjetas')}catch{}
  page=Math.floor(index/perPage());
  refresh(true);
  if(id)document.querySelector('#list [data-match="'+CSS.escape(id)+'"]')?.scrollIntoView({block:'start'});
  document.querySelector('[data-look][aria-pressed=true]')?.focus({preventScroll:true});
});
const lineOf=(m,a)=>{
  const league=m.c+(norm(m.c).includes(norm(m.e))?'':' '+m.e.toLowerCase()),place=m.z+' · '+(m.p||!homeField(m)?venue(m):'Habitual: '+homeField(m));
  return '<button class="open" aria-expanded="false"><b class="'+(m.h?'':'tbc')+'">'+esc(m.h||'Sin hora')+'</b><span class="duo"><span>'+teamTag(m.l,m.z)+'</span><i>–</i><span>'+teamTag(m.v,m.z)+'</span></span><span class="badge" title="'+esc(league)+'">'+esc(league.replace(new RegExp('\\s+'+m.e+'(?=\\s|$)','i'),''))+'</span><span class="group">'+esc([m.g,'J'+m.j,...(m.s==='F'?['Fem.']:[])].join(' · '))+'</span><span class="place" title="'+esc(place)+'">'+esc(place)+'</span><span class="goers">'+(a.length>1?'<span class="warn">Repetido</span>':'')+a.map(x=>'<span class="'+(x.seen?'seen':'tag')+'">'+esc(personName(x.who))+(x.seen?' ✓':'')+'</span>').join('')+'</span></button><div></div>';
};
function draw(rows,agenda){
  const size=agenda?60:perPage();
  page=Math.max(0,Math.min(page,Math.ceil(rows.length/size)-1));
  const slice=rows.slice(page*size,page*size+size);
  const list=$('list');
  list.classList.toggle('lines',inLines&&!agenda);
  const fold=(id,open)=>{
    unfolded[open?'add':'delete'](id);
    const top=scrollY;draw(rows,agenda);scrollTo(scrollX,top);
    list.querySelector('[data-match="'+CSS.escape(id)+'"] '+(open?'.fold':'.open'))?.focus({preventScroll:true});
  };
  list.innerHTML=slice.length?'':agenda?(calRows.length?'<p>No tienes partidos '+whenText()+'. Toca un día con número para ver los tuyos.</p>':'<p>En Partidos, pulsa «Voy yo» para añadir un partido.</p>'):'<p>Cambia de fecha o borra los filtros para encontrar partidos.</p>';
  let day='',age='';
  for(const m of slice){
    if(day!==m.d){
      day=m.d;age='';
      list.insertAdjacentHTML('beforeend','<h2 data-date="'+day+'">'+pretty(day)+'</h2>');
    }
    if(!agenda&&age!==m.e){
      age=m.e;
      list.insertAdjacentHTML('beforeend','<h3 class="ageHead '+tone(m).split(' ')[0]+'">'+esc(age)+'</h3>');
    }
    const a=assigned(m);
    const card=document.createElement('article'),line=inLines&&!agenda&&!unfolded.has(m.id);
    card.dataset.match=m.id;
    card.className=tone(m)+(line?' mline':'');
    card.innerHTML=line?lineOf(m,a):'<div><b'+(m.h?'':' class="tbc"')+'>'+esc(m.h||'Hora por confirmar')+'</b><br>'+esc(m.z)+'</div><div><h3>'+versus(m)+'</h3><p class="league"><span class="badge">'+esc(m.c+(norm(m.c).includes(norm(m.e))?'':' '+m.e.toLowerCase()))+'</span> '+esc([m.g,'Jornada '+m.j,m.s==='F'?'Femenino':'Masculino'].join(' · '))+'</p>'+(agenda?fieldText(m)+directions(m):fieldLink(m))+'<p>'+(a.length>1?'<span class="warn">Repetido</span> ':'')+a.map(x=>'<span class="'+(x.seen?'seen':'tag')+'">'+esc(personName(x.who))+(x.seen?' · Visto':'')+'</span>').join(', ')+(!a.length&&can('verAsignaciones')?'Sin scouter':'')+'</p>'+(agenda?a.filter(x=>x.who===user&&x.notes).map(x=>'<p class="note mine">'+esc(x.notes)+'</p>').join(''):'')+'</div><div></div>';
    const controls=card.lastElementChild;
    if(line)card.firstElementChild.onclick=()=>fold(m.id,true);
    else if(timeable(m))card.children[1].append(timeForm(m));
    if(agenda){
      for(const x of a.filter(x=>x.who===user)){
        const box=document.createElement('div');
        box.innerHTML='<button class="primary" aria-pressed="'+x.seen+'">'+(x.seen?'✓ ':'')+'Visto</button><details data-key="'+esc(x.docId)+'"><summary>'+(x.hasNote&&x.notes?'Editar comentario':'Escribir comentario')+'</summary><div><textarea aria-label="Comentario del partido" placeholder="¿Qué has visto en el partido?" maxlength="'+noteMax+'" rows="6"></textarea><small class="count"></small><small>Escribe solo lo necesario sobre menores.</small><small role="status"></small></div></details>';
        // Al marcar Visto se abre el comentario para escribirlo en el momento.
        box.querySelector('button').onclick=()=>{if(!x.seen)box.querySelector('details').open=true;write(api.seen(x.docId,!x.seen))};
        bindNote(box.querySelector('details div'),x);
        controls.append(box);
      }
    }else{

      const choices=line?[]:scouts.filter(id=>id!==user);
      controls.innerHTML='<button class="primary"></button>'+(can('asignar')&&choices.length?
        '<details data-key="'+esc(m.id)+'"><summary>Asignar a otra persona</summary><select aria-label="Asignar a">'+choices.map(i=>'<option value="'+esc(i)+'">'+esc(personName(i))+'</option>').join('')+'</select><button>Asignar</button></details>':'');
      const button=controls.querySelector('button'),select=controls.querySelector('select');
      const current=id=>a.find(x=>x.who===id);
      button.textContent=current(user)?'Ya no voy':'Voy yo';
      button.classList.toggle('off',!!current(user));
      function update(){
        const other=select.nextElementSibling;
        other.textContent=current(select.value)?'Quitar':'Asignar';
        other.disabled=!weekReady;
      }
      if(select){

        select.dataset.match=m.id;
        select.nextElementSibling.onclick=()=>toggle(select.value);
        select.onchange=update;
        if(!can('verAsignaciones')){
          const remove=document.createElement('button');
          remove.textContent='Quitar asignación';
          remove.onclick=()=>{
            const id=select.value;
            ask('¿Quitar la asignación de '+personName(id)+' si existe? Su comentario se conserva.','Quitar',()=>write(api.remove(docKey(m.id,id),false)));
          };
          select.parentElement.append(remove);
        }
      }
      if(select)update();
      button.disabled=!weekReady;
      button.onclick=()=>{if(settled(m.id))toggle(user)};
      function toggle(person){
        const x=current(person),keep=person!==user&&!boss();

        const semana=monday(m.d);
        function commit(){
          if(!loaded.includes(semana))return;
          if(!x&&person===user)learn(m);
          if(x){
            const latest=assignments.find(r=>r.docId===x.docId);
            if(!latest)return refresh();
            if(!x.hasNote&&!x.seen&&(latest.hasNote||latest.seen)){
              notice('El partido ha cambiado. Revisa los comentarios antes de quitarlo.');
              return refresh();
            }
            const entry=pending.get(x.docId);
            if(entry)send(x.docId,entry);
            write(api.remove(x.docId,!keep&&(latest.hasNote||!!entry)),()=>pending.delete(x.docId));
          }else write(api.assign(docKey(m.id,person),{partido:m.id,uid:person,semana,visto:false}));
        }
        if(x&&keep)ask('Se quitará la asignación de '+personName(person)+'. Su comentario se conserva.','Quitar',commit);
        else if(x&&(x.hasNote||pending.has(x.docId)||x.seen))ask('Se perderán el comentario y el estado de esta asignación.','Quitar',commit);
        else if(!x && a.length) ask('Ya va '+a.map(item=>personName(item.who)).join(', ')+'. Se marcará como repetido.','Asignar igualmente',commit);
        else commit();
      };
    }
    if(line&&(m.p||homeField(m)))controls.insertAdjacentHTML('afterbegin','<a class="pinLink'+(m.p?'':' guess')+'" title="Abrir el campo'+(m.p?'':' habitual (sin confirmar)')+' en Google Maps" aria-label="Abrir '+esc(venue(m))+' en Google Maps" '+mapsLink(m)+'>'+pinIcon+checkTag(m)+'</a>');
    if(inLines&&!agenda&&!line){
      const shut=document.createElement('button');
      shut.className='fold';shut.textContent='Volver a línea';shut.onclick=()=>fold(m.id,false);
      controls.append(shut);
    }
    list.append(card);
  }
  if(rows.length>size){
    const pager=document.createElement('p');
    pager.className='row';
    pager.innerHTML='<button>Anterior</button> Página '+(page+1)+' de '+Math.ceil(rows.length/size)+' <button>Siguiente</button>';
    pager.firstChild.disabled=!page;
    pager.lastChild.disabled=(page+1)*size>=rows.length;
    const move=n=>{page+=n;draw(rows,agenda);list.scrollIntoView()};
    pager.firstChild.onclick=()=>move(-1);
    pager.lastChild.onclick=()=>move(1);
    list.append(pager);
  }
}
function table(headers,rows){
  const line=(r,t)=>'<tr>'+r.map(v=>'<'+t+'>'+esc(v)+'</'+t+'>').join('')+'</tr>';
  return '<table><thead>'+line(headers,'th')+'</thead><tbody>'+rows.map(r=>line(r,'td')).join('')+'</tbody></table>';
}
function agendaView(){
  const rows=weekly.filter(m=>assigned(m).length);
  watchCalendar();picked=span==='day'?at:'';
  const seen=new Set(calRows.filter(a=>a.seen).map(a=>a.id));
  const byDay=groupBy([...new Set(calRows.map(a=>a.id))].map(findMatch).filter(Boolean).sort((a,b)=>(a.d+a.h).localeCompare(b.d+b.h)),m=>m.d);
  // Con muchas fechas a medida, solo las semanas en las que tienes partido
  const ownWeeks=span==='dates'?periodWeeks().filter((w,i,l)=>l.length<7||[...byDay.keys()].some(d=>monday(d)===w)):[];
  const card=m=>'<button class="game slim '+tone(m)+'" data-day="'+m.d+'">'+versus(m)+'<small>'+esc([m.h||'Sin hora',m.z].join(' · '))+(seen.has(m.id)?' · Visto ✓':'')+'</small></button>';
  $('view').innerHTML='<div class="row between"><h2>Mi agenda</h2><a class="toTasks" href="#tareas">'+icon(accountIcons.board)+'Mis tareas</a></div>'+newsBox()+
    calendarGrid(month,d=>{const list=span==='dates'&&!chosen.set.has(d)?[]:byDay.get(d)||[];return {count:list.length,hot:true,label:list.length+' partidos',html:list.map(card).join('')}},null,ownWeeks.length?ownWeeks:undefined)+'<h3 class="weekName">'+esc(periodTitle())+'</h3><div id="list"></div>';
  if($('understood'))$('understood').onclick=()=>{
    const k=known();
    ownRows.map(findMatch).filter(Boolean).forEach(m=>k[m.id]=mark(m));
    saveKnown(k);refresh(true);
  };
  $('view').querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{
    change(b.dataset.day,daySpan());
    $('list').scrollIntoView({block:'nearest',behavior:reduced.matches?'auto':'smooth'});
  });
  const shown=new Set(weekly);
  draw([...new Set(assignments.filter(a=>a.who===user).map(a=>a.id))].map(findMatch).filter(m=>shown.has(m)).sort((a,b)=>(a.d+(a.h||'99')).localeCompare(b.d+(b.h||'99'))),true);
  const visible=can('verAsignaciones');
  if(!visible&&!can('verNotas'))return;
  const section=document.createElement('details');
  section.dataset.key='team';
  section.innerHTML='<summary>Equipo</summary>';
  if(visible){
    const idle=scouts.filter(i=>people.find(p=>p.docId===i)?.rol==='scouter'&&!rows.some(m=>assigned(m).some(a=>a.who===i)));
    section.insertAdjacentHTML('beforeend','<p>Sin partidos en esta selección · '+(idle.map(i=>esc(personName(i))).join(', ')||'ninguno')+'</p>'+
      table(['Zona','Asignados','Vistos','Repetidos'],myZones().map(z=>{
        const group=rows.filter(m=>m.z===z);
        return [z,group.length,group.filter(m=>assigned(m).some(a=>a.seen)).length,group.filter(m=>assigned(m).length>1).length];
      })));
  }
  const matches=new Map(weekly.map(m=>[m.id,m]));
  const others=new Map(assignments.filter(x=>x.who!==user).map(x=>[x.docId,x]));
  for(const n of weekNotes)if(n.uid!==user&&!others.has(n.docId))others.set(n.docId,{id:n.partido,who:n.uid,notes:n.texto});
  for(const x of others.values()){
    const m=matches.get(x.id);
    if(!m)continue;
    const item=document.createElement('section');
    item.innerHTML='<h3>'+esc(personName(x.who))+' · '+versus(m)+'</h3>'+esc(pretty(m.d)+' '+m.h)+(x.seen?' · Visto':'')+(x.notes?'<p class="note">'+esc(x.notes)+'</p>':'');
    if(boss()&&x.docId){
      const b=document.createElement('button');
      b.textContent=x.seen?'Desmarcar visto':'Visto';
      b.onclick=()=>write(api.seen(x.docId,!x.seen));
      item.append(b);
    }
    section.append(item);
  }
  if(!section.querySelector('section'))section.insertAdjacentHTML('beforeend','<p>Prueba otras fechas para ver actividad del equipo.</p>');
  $('view').append(section);
}
function scopeBar(z,age){
  $('scope').innerHTML=clubButton()+'<select id="zone" aria-label="Zona">'+(myZones().length>1?'<option value="">Zona: todas</option>':'')+options(myZones(),z)+'</select>'+(provincesOf(z).length?'<select id="prov" aria-label="Provincia"><option value="">Provincia: todas</option>'+options([...provincesOf(z),noProvince],filters.pr)+'</select>':'')+'<select id="age" aria-label="Edad"><option value="">Edad: todas</option>'+options(myAges(),age)+'</select>';
  const choose=value=>{filters={z:value,e:age};render()};
  $('zone').onchange=e=>choose(e.target.value);
  if($('prov'))$('prov').onchange=e=>{filters={z,e:age,pr:e.target.value};render()};
  $('age').onchange=e=>{filters={z,e:e.target.value,pr:filters.pr};render()};
  return choose;
}
function home(){
  const z=filters.z||'',age=filters.e||'';
  const selected=zones.includes(z);
  const choose=scopeBar(z,age),split=provincesOf(z).length,prov=split&&provincesOf(z).includes(filters.pr)?filters.pr:'';
  const setProvince=p=>{filters={z,e:age,pr:p};render()};
  const rows=weekly.filter(inScope);
  const total=rows.length,lost=split?rows.filter(m=>!m.pr).length:0;
  const taken=rows.filter(m=>assigned(m).length);
  const ranking=myZones().map(name=>[name,rows.filter(m=>m.z===name).length]).sort((a,b)=>b[1]-a[1]);
  const days=Array(7).fill(0);
  for(const [d,list] of groupBy(rows,m=>m.d))days[(new Date(d+'T12:00:00').getDay()+6)%7]+=list.length;
  const unit=Math.max(1,Math.ceil(total/90));
  const bar=n=>'<div class="track"><i style="width:'+n+'%"></i></div>';
  const line=(name,n)=>'<div class="row between">'+name+'<b>'+fmt(n)+'</b></div>';
  const panel=(name,body,i)=>'<section style="animation-delay:'+i*65+'ms"><h2>'+name+'</h2>'+body+'</section>';
  const list=divisions(rows,selected?z:'',age);
  const shown=focus?rows.filter(m=>leagueKey(m)===focus):rows;
  $('view').innerHTML=
    '<div class="headline"><strong id="total">'+fmt(total)+'</strong> partidos · '+fmt(taken.length)+' con scouter · '+fmt(total-taken.length)+' sin scouter</div>'+
    '<div id="map"><canvas></canvas><div id="pins"></div><div id="tip" hidden></div>'+(selected&&(prov||myZones().length>1)?'<button id="back">Volver a '+(prov?esc(z):'España')+'</button>':'')+'</div>'+
    '<div class="legend mapKey">'+(selected?ticks(shown)+myAges().map(e=>{const n=shown.filter(m=>m.e===e).length;return '<span class="ramp '+tone({e,c:''})+(n?'':' none')+'"><i class="t2"></i>'+e+' <b>'+fmt(n)+'</b></span>'}).join('')+'<span class="ring"><i></i>Aro rojo: ya va alguien</span>':'')+'<small>'+(selected?(split&&!prov?'Pulsa una provincia para acercarte. ':'')+'Cada punto es un campo o club: púlsalo para ver sus partidos. <b id="mapMore"></b> Dentro de '+(split?'cada provincia':'la comunidad')+' la posición es orientativa.'+(lost&&!filters.pr?' <button id="lost">'+fmt(lost)+(lost===1?' partido':' partidos')+' sin provincia segura</button>':''):'Elige una comunidad para ver sus '+'provincias y campos.')+'</small></div>'+
    list.html+
    '<details><summary>Más datos</summary><div class="grid stats">'+
    panel('Cobertura','<strong>'+fmt(taken.length)+' / '+fmt(total)+'</strong><p>Con scouter</p>'+bar(100*taken.length/(total||1)),0)+
    panel('Por día','<div class="days">'+days.map((n,i)=>'<div>'+fmt(n)+'<i style="height:'+80*n/Math.max(1,...days)+'px"></i>'+'LMXJVSD'[i]+'</div>').join('')+'</div>',1)+
    panel('Por edad',myAges().map(a=>{
      const n=rows.filter(m=>m.e===a).length;
      return line(a,n)+'<div class="dots '+tone({e:a,c:''})+'">'+ '<i></i>'.repeat(Math.ceil(n/unit))+'</div>';
    }).join('')+'<small>1 punto ≈ '+unit+(unit===1?' partido':' partidos')+'</small>',2)+
    panel('Seguimiento',line('Asignados',taken.length)+line('Vistos',taken.filter(m=>assigned(m).some(a=>a.seen)).length)+line('Repetidos',taken.filter(m=>assigned(m).length>1).length)+line('Sin scouter',total-taken.length),3)+
    panel('Zonas con más partidos',ranking.slice(0,6).filter(r=>r[1]).map(([name,n])=>line(name,n)+bar(100*n/ranking[0][1])).join('')||'Sin partidos',4)+
    '</div><details><summary>De dónde salen los partidos</summary>'+
    ['rfef','madrid'].map(k=>'<p>'+(k==='rfef'?'RFEF · Fecha de jornada, sin hora ni campo':'Madrid · Todas las categorías')+' · Última actualización '+esc(sources[k]?.actualizado||'sin datos')+'</p>').join('')+
    table(['Zona','División de Honor Juvenil','Resto de juvenil, cadete, infantil y alevín'],myZones().map(z=>{
      const n=manual.filter(m=>m.z===z&&myAges().includes(m.e)).length;
      return [codes[zones.indexOf(z)]+' · '+z,'Automático',z==='Madrid'?'Automático':n?'Cargado a mano ('+n+')':'Falta cargar'];
    }))+'</details></details>';
  if($('back')) $('back').onclick=()=>prov?setProvince(''):choose('');
  $('scope').insertAdjacentHTML('beforeend',list.pick);
  const number=$('total'), begin=performance.now();
  function count(t){
    if(!number.isConnected)return;
    const f=Math.max(0,Math.min(1,(t-begin)/380));
    number.textContent=fmt(Math.round(total*(1-(1-f)**3)));
    if(f<1)requestAnimationFrame(count);
  }
  if(!reduced.matches)requestAnimationFrame(count);
  dispose=drawMap(selected?z:'',prov,rows,ranking,choose,setProvince,(q,at)=>{filters={z,e:at.e,q,pr:at.pr||undefined};go('partidos')},focus);
  if($('lost'))$('lost').onclick=()=>{filters={z,e:age,pr:noProvince};go('partidos')};
  if($('pickLeague'))$('pickLeague').onchange=e=>{focus=e.target.value;refresh(true)};
  $('view').querySelectorAll('[data-focus]').forEach(b=>b.onclick=()=>{focus=focus===b.dataset.focus?'':b.dataset.focus;refresh(true)});
  $('view').querySelectorAll('[data-find]').forEach(b=>b.onclick=()=>{filters={z,e:age,pr:filters.pr,q:b.dataset.find};go('partidos')});
}
const columns='Zona|Edad|Sexo|Competición|Grupo|Jornada|Fecha|Hora|Local|Visitante|Campo'.split('|');
function splitRow(line,sep){
  const cells=[''];
  let quoted=false;
  for(let i=0;i<line.length;i++){
    const ch=line[i];
    if(ch==='"'){
      if(quoted && line[i+1]==='"'){cells[cells.length-1]+='"';i++}
      else quoted=!quoted;
    }else if(ch===sep && !quoted) cells.push('');
    else cells[cells.length-1]+=ch;
  }
  return quoted?[]:cells.map(s=>s.trim());
}
function key(m){
  return JSON.stringify([m.z,m.e,m.s,m.c,m.g,m.j,m.l,m.v].map(norm));
}
// Paquete: miles de partidos comprimidos en pocos documentos. Cada trozo es 'gz1:' + base64 de un JSON
// {zonas, actualizado, leidos:[día en que se leyó cada liga], ligas:[[z,e,s,c,g]], equipos, campos, partidos:[[liga,j,d,h,local,visitante,campo]]}.
const unpacked=new Map();
async function unpack(text){
  if(unpacked.has(text))return unpacked.get(text);
  const bytes=Uint8Array.from(atob(text.slice(4)),c=>c.charCodeAt(0));
  const x=JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  const rows=x.partidos.map(([k,j,d,h,l,v,p])=>{
    const [z,e,s,c,g]=x.ligas[k];
    return {z,e,s,c,g,j:String(j),d,h,l:x.equipos[l],v:x.equipos[v],p:x.campos[p]||'',u:(x.leidos?x.leidos[k]:x.actualizado)||''};
  });
  const logos=[];
  for(const [z,teams] of Object.entries(x.escudos?.z||{}))for(const [i,[b,file]] of Object.entries(teams)){
    const url=x.escudos.webs[b]+file;
    if(/^(https:\/\/[a-z]+\.filesnovanet\.es\/|escudos\/[a-z0-9-]+\.png$)/.test(url))logos.push([z,x.equipos[i],url]);
  }
  const out={rows,logos,zonas:x.zonas,actualizado:x.actualizado};
  unpacked.set(text,out);
  return out;
}
const isPack=r=>typeof r.filas?.[0]==='string'&&r.filas[0].startsWith('gz1:');
let official=new Set(),packs=[]; // zonas con el calendario completo de su federación
function parseRows(input,existing,indexed=false){
  const known=new Set(indexed?existing:existing.map(key));
  const valid=[], errors=[];
  let first=true;
  input.split(/\r\n?|\n/).forEach((line,i)=>{
    if(!line.trim()) return;
    const fail=msg=>errors.push('Fila '+(i+1)+' · '+msg);
    const cells=['\t',';',','].map(sep=>splitRow(line,sep)).find(r=>r.length===11);
    const header=first;
    first=false;
    if(!cells) return fail('Se esperan 11 columnas. Revisa separadores y comillas.');
    if(header && norm(cells[0])==='zona') return;
    let [z,e,s,c,g,j,date,h,l,v,p]=cells;
    const missing=cells.findIndex((value,k)=>!value && k!==7 && k!==10);
    if(missing>=0) return fail('Falta '+columns[missing]);
    z=zones.find(name=>norm(name)===norm(z));
    if(!z) return fail('Zona desconocida. Usa el nombre del mapa.');
    e=ages.slice(1).find(name=>norm(name)===norm(e));
    if(!e) return fail('Edad debe ser juvenil, cadete, infantil o alevín.');
    s=norm(s);
    if(!['m','masculino','f','femenino'].includes(s)) return fail('Usa M o F para el sexo.');
    s=s[0].toUpperCase();
    const parts=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date);
    if(!parts) return fail('Usa una fecha DD/MM/AAAA.');
    const d=parts[3]+'-'+pad(+parts[2])+'-'+pad(+parts[1]);
    if(shift(d,0)!==d) return fail('La fecha no existe.');
    if(h && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(h)) return fail('Hora incorrecta. Usa HH:MM o deja la celda vacía.');
    if(h) h=h.padStart(5,'0');
    if(norm(l)===norm(v)) return fail('Local y visitante deben ser diferentes.');
    const m={z,e,s,c,g,j,d,h,l,v,p};
    const identity=key(m);
    if(known.has(identity)) return fail('Duplicado descartado.');
    known.add(identity);
    m.id='manual:'+identity;
    if(m.id.length>600||encodeURIComponent(m.id).length>1300)return fail('Fila demasiado larga.');
    valid.push(m);
  });
  return {valid,errors};
}
function upload(){
  $('view').innerHTML=`
    <section class="card"><h2>Cargar partidos</h2>
    <p>Madrid y la División de Honor Juvenil ya están cargados${fresh()?', con datos del '+fresh():''}. Aquí se añaden las demás ligas.</p>
    <p>Pega desde Excel o Google Sheets, con o sin cabecera. Usa tabuladores, punto y coma o comas.</p>
    <p>${columns.join(' · ')}</p>
    <p>Sexo M o F · Fecha DD/MM/AAAA · Hora HH:MM. Hora y campo pueden quedar vacíos.</p>
    <div class="row"><button id="copy">Copiar plantilla</button><span id="status" role="status"></span></div>
    <div class="grid"><label>Archivo CSV o paquete<input type="file" id="file" accept=".csv,.json"></label>
    <label>Filas de partidos<textarea id="paste" rows="5"></textarea></label></div>
    <div id="preview"></div>
    <p class="row"><button class="primary" id="importRows">Importar filas válidas</button>
    <button id="remove">Borrar los cargados a mano</button></p></section>`;
  const paste=$('paste'), status=$('status'), submit=$('importRows');
  paste.value=draft;
  let valid=[],sending=false,bundle=null;

  function preview(){
    bundle=null;
    draft=paste.value;
    const result=parseRows(draft,all.filter(m=>m.dated||!isHonor(m)));
    valid=result.valid;
    const previewRows=valid.filter(m=>myZones().includes(m.z)&&myAges().includes(m.e));
    const omitted=valid.length-previewRows.length;
    submit.disabled=sending||!valid.length;
    $('preview').innerHTML='<h3>Vista previa · '+valid.length+' válidos · '+result.errors.length+' descartados</h3>'+
      result.errors.map(msg=>'<p class="warn">'+esc(msg)+'</p> ').join('')+
      (omitted?'<p>Se importarán también '+omitted+' filas fuera de tus filtros de zona o edad.</p>':'')+
      previewRows.slice(0,10).map(m=>'<p>'+esc([m.z,m.e,m.s,m.c,m.g,m.j,m.d,m.h||'Hora por confirmar',teamName(m.l),teamName(m.v),m.p].join(' · '))+'</p>').join('')+
      (previewRows.length>10?'<p>Se muestran las primeras 10 filas válidas.</p>':'');
  }
  paste.oninput=preview;
  $('file').onchange=async e=>{
    const file=e.target.files[0];
    if(!file) return;
    try{
      const contents=await file.text();
      if(!paste.isConnected)return;
      if(file.name.endsWith('.json')){
        const {paquete}=JSON.parse(contents),parts=await Promise.all(paquete.map(unpack));
        const count=parts.reduce((n,p)=>n+p.rows.length,0),names=[...new Set(parts.flatMap(p=>p.rows.map(m=>m.z)))];
        if(!count||names.some(z=>!zones.includes(z)))throw Error('paquete');
        paste.value='';preview();
        bundle=paquete;submit.disabled=sending;
        $('preview').innerHTML='<h3>Paquete · '+fmt(count)+' partidos</h3><p>'+esc(names.join(' · '))+'</p><p>Sustituye al paquete anterior. Las asignaciones se conservan.</p>';
      }else{paste.value=contents;preview()}
    }
    catch{status.textContent='No se pudo leer el archivo.'}
  };
  $('copy').onclick=async()=>{
    const template=columns.join('\t');
    try{await navigator.clipboard.writeText(template);status.textContent='Plantilla copiada.'}
    catch{
      const field=document.createElement('textarea');
      field.value=template;
      status.textContent='Copia la cabecera seleccionada con Cmd+C.';
      status.append(field);field.select();
    }
  };
  submit.onclick=()=>{
    if(bundle){
      if(sending)return;
      sending=true;submit.disabled=true;
      return write(api.pack(bundle,packs).finally(()=>{sending=false}),()=>{if(paste.isConnected){filters={};draft='';go('partidos')}});
    }
    preview();
    if(sending||!valid.length)return;
    sending=true;
    const day=monday(valid.map(m=>m.d).sort()[0]);
    submit.disabled=true;
    write(api.upload(valid).finally(()=>{sending=false;if(paste.isConnected)preview()}),()=>{
      if(!paste.isConnected)return;
      filters={};draft='';change(day);go('partidos');
    });
  };
  $('remove').disabled=!lots.length;
  $('remove').onclick=()=>ask('Se borrarán TODOS los partidos manuales de España, también los de otras zonas y edades. Las asignaciones y los comentarios seguirán guardados sin partido visible.','Borrar',()=>write(api.clear(lots)));
  preview();
}
window.onhashchange=()=>{page=0;render()};

let generation=0,revision=0,lotTurn=0,subscriptions=[],weekSubscriptions=[],deferred=false;
const pending=new Map();
// Aviso flotante: se ve aunque hayas bajado o tengas abierto un partido.
let noticeTimer;
function notice(msg){
  const el=$('notice');
  clearTimeout(noticeTimer);
  el.textContent=msg;
  if(el.showPopover){
    if(el.matches(':popover-open'))el.hidePopover();
    if(msg)el.showPopover();
  }
  if(msg)noticeTimer=setTimeout(()=>notice(''),Math.max(6000,msg.length*90));
}
$('notice').onclick=()=>notice('');
// Con el dedo en la pantalla no se redibuja: la pulsación se perdería.
let touching=false,touchTimer;
const release=()=>{clearTimeout(touchTimer);touchTimer=setTimeout(()=>{touching=false;if(deferred)refresh()},80)};
addEventListener('touchstart',()=>{},{passive:true}); // el iPhone solo ilumina lo pulsado si alguien escucha el toque
addEventListener('pointerdown',()=>{clearTimeout(touchTimer);touching=true;touchTimer=setTimeout(release,8000)},true);
for(const type of ['pointerup','pointercancel'])addEventListener(type,release,true);
const network=()=>{$('offline').hidden=navigator.onLine;if(user)refresh()};
addEventListener('online',network);addEventListener('offline',network);
$('offline').hidden=navigator.onLine;
function refresh(force=false){
  if(!user)return;
  if(!force&&touching){deferred=true;return}
  if(!force&&$('search')&&document.activeElement===$('search')){
    weekly=periodRows();
    buildFilters();results();
    return;
  }
  if(!force&&(document.activeElement.matches('textarea,input:not([type=checkbox]),select,[contenteditable]') ||
     $('person') || $('paste') || $('question').open)){
    deferred=true;
    if($('paste')){
      $('remove').disabled=!lots.length;
      $('paste').oninput();
    }
    return;
  }
  const left=scrollX,top=scrollY,focus=document.activeElement;
  const buttons=[...document.querySelectorAll('button,a,summary,input[type=checkbox]')];
  const anchor=focus.closest('article');
  const focusKey=anchor?.dataset.match;
  const localIndex=anchor?[...anchor.querySelectorAll('button,summary')].indexOf(focus):-1;
  const index=buttons.indexOf(focus);
  const selected=new Map([...document.querySelectorAll('select[data-match]')].map(el=>[el.dataset.match,el.value]));
  const expanded=new Set([...document.querySelectorAll('details[open]')].map(d=>d.dataset.key||d.id||d.querySelector('summary').textContent));
  const caret=focus.dataset?.note?[focus.selectionStart,focus.selectionEnd]:null;
  render();
  document.querySelectorAll('details').forEach((d,i)=>d.open=expanded.has(d.dataset.key||d.id||d.querySelector('summary').textContent));
  for(const el of document.querySelectorAll('select[data-match]')){
    const value=selected.get(el.dataset.match);
    if([...el.options].some(o=>o.value===value)){el.value=value;el.onchange()}
  }
  if(index>=0){
    const card=focusKey&&[...document.querySelectorAll('article')].find(el=>el.dataset.match===focusKey);
    const target=card?card.querySelectorAll('button,summary')[localIndex]:focus.id?$(focus.id):document.querySelectorAll('button,a,summary,input[type=checkbox]')[index];
    if(target&&(card||target.textContent===focus.textContent))target.focus({preventScroll:true});
  }
  if(caret){
    const field=[...document.querySelectorAll('textarea[data-note]')].find(t=>t.dataset.note===focus.dataset.note);
    if(field){field.focus({preventScroll:true});field.setSelectionRange(...caret)}
  }else if(force&&focus.id&&focus.matches('input,select,textarea'))$(focus.id)?.focus({preventScroll:true});
  if(scrollX!==left||scrollY!==top)scrollTo(left,top); // sin cortar el desplazamiento en marcha
}
document.addEventListener('focusout',()=>setTimeout(()=>{if(deferred)refresh()},0));
// Un doble toque seguido no debe apuntarte y quitarte a la vez.
const tapped=new Map();
function settled(id){
  const now=Date.now(),before=tapped.get(id)||0;
  tapped.set(id,now);
  return now-before>700;
}
async function write(operation,done=()=>{}){
  const token=generation;
  if(!navigator.onLine)notice('Sin conexión. Se guardará al volver la red; no cierres la app hasta entonces.');
  try{await operation;if(token===generation)done()}
  catch{
    if(token!==generation)return;
    notice('No se ha guardado. Revisa la conexión y los permisos.');
    refresh();
  }
}
const noteMax=500;
function status(id,text){
  for(const field of document.querySelectorAll('textarea[data-note]')){
    if(field.dataset.note===id)field.closest('div').lastElementChild.textContent=text;
  }
}
function send(id,item){
  if(item!==pending.get(id)||item.sending)return;
  clearTimeout(item.timer);
  item.sending=true;
  api.note(id,item.data).then(()=>{
    if(item!==pending.get(id))return;
    const saved=assignments.find(x=>x.docId===id);
    if(saved){saved.notes=item.data.texto;saved.hasNote=true}
    pending.delete(id);status(id,'Guardado');
  }).catch(()=>{
    if(item!==pending.get(id))return;
    item.failed=true;item.sending=false;
    status(id,'No se ha guardado');
    notice('No se ha guardado un comentario. Vuelve a editarlo para reintentar.');
  });
}
function flush(){
  for(const [id,item] of pending)if(!item.failed)send(id,item);
}
function bindNote(box,x){
  const field=box.querySelector('textarea'),id=x.docId;
  field.dataset.note=id;
  field.readOnly=x.who!==user;
  const item=pending.get(id);
  field.value=item?.data.texto??x.notes;
  const count=()=>{box.querySelector('.count').textContent=field.value.length+' de '+noteMax+' caracteres'};
  count();
  box.lastElementChild.textContent=item?(item.failed?'No se ha guardado':'Guardando…'):x.hasNote?'Guardado':'';
  if(field.readOnly)return;
  field.oninput=()=>{
    count();
    clearTimeout(pending.get(id)?.timer);
    const entry={data:{partido:x.id,uid:user,semana:x.semana||start,texto:field.value}};
    pending.set(id,entry);
    status(id,'Guardando…');
    entry.timer=setTimeout(()=>send(id,entry),800);
  };
  field.onblur=()=>{const current=pending.get(id);if(current)send(id,current)};
}
function watchWeek(){
  const token=++revision;
  weekSubscriptions.splice(0).forEach(stop=>stop());
  assignments=[];weekNotes=[];weekReady=false;
  loaded=[...new Set([...wantedWeeks(),...(extra?[extra]:[])])];
  let records,notes;
  function merge(){
    if(token!==revision||!records||!notes)return;
    weekReady=true;
    weekNotes=[...notes.values()];
    assignments=records.map(r=>({
      id:r.partido,who:r.uid,docId:r.docId,seen:r.visto,semana:r.semana,
      hasNote:notes.has(r.docId),notes:notes.get(r.docId)?.texto??''
    }));
    refresh();
  }
  const fail=()=>{if(token===revision)notice('No se pudieron cargar las asignaciones. Comprueba la conexión o cambia de fecha.')};
  weekSubscriptions.push(
    api.week('asignaciones',loaded,can('verAsignaciones')?null:user,rows=>{records=rows;merge()},fail),
    api.week('notas',loaded,can('verNotas')?null:user,rows=>{notes=new Map(rows.map(n=>[n.docId,n]));merge()},fail)
  );
}
function clearScreen(){
  flush();generation++;revision++;
  [...subscriptions,...weekSubscriptions].forEach(stop=>stop());
  subscriptions=[];weekSubscriptions=[];
  dispose();dispose=()=>{};camera=null;previous=-1;
  pending.clear();user=null;profile={};deferred=false;draft='';
  assignments=[];weekNotes=[];weekly=[];people=[];scouts=[];manual=[];lots=[];
  filters={};start=today();indexWeeks();ownRows=[];ownFull=[];hours=new Map();lotsReady=false;official=new Set();packs=[];tried.clear();clearTimeout(moveTimer);
  clearTasks();resetCalendar();month='';picked='';span='week';at='';loaded=[];extra='';older=false;miniOpen=null;chosen=null;usual='week';resetDates();showClubs(false);clubId='';clubPick='';clubCache=clubShown=null;league='';region='';focus='';
  recent=null;opened='';newest=0;board='calendar';$('detail').replaceChildren();
  $('delivery')?.remove();
  $('question').onclose=null;
  document.querySelectorAll('dialog[open]').forEach(d=>d.close());
  for(const id of ['message','view','identity','week','tabs','warnings','notice','privacy'])$(id).replaceChildren();
}
const noAccess='Tu cuenta no tiene acceso. Habla con el responsable.';
let reason='';
function leave(message){
  reason=message;
  clearScreen();
  api.logout().catch(()=>notice('No se pudo cerrar la sesión. Recarga la página.'));
}
function access(temporary){
  splash.ready();
  const token=generation;
  $('view').innerHTML='<form id="access"><h1>'+(temporary?'Cambia tu contraseña':'Captación Nacional')+'</h1>'+
    (temporary?'':'<p class="internal">Uso interno</p>')+
    (temporary?'':'<label>Correo<input type="email" autocomplete="username" required id="email"></label>')+
    '<label>'+(temporary?'Contraseña nueva · mínimo 10 caracteres':'Contraseña')+
    '<input type="password" id="password" required '+(temporary?'minlength="10" autocomplete="new-password"':'autocomplete="current-password"')+'></label>'+
    (temporary?'<label>Repite la contraseña<input type="password" required id="repeat" autocomplete="new-password"></label>':'')+
    '<button class="primary">'+(temporary?'Guardar':'Entrar')+'</button><button type="button" id="alternative">'+
    (temporary?'Salir':'He olvidado mi contraseña')+'</button></form>';
  $('alternative').onclick=async()=>{
    if(temporary)return leave('');
    if(!$('email').reportValidity())return;
    try{await api.reset($('email').value.trim())}catch{}
    if(token===generation)notice('Si la cuenta existe, recibirás instrucciones por correo.');
  };
  $('access').onsubmit=async e=>{
    e.preventDefault();
    const password=$('password').value;
    if(temporary&&password!==$('repeat').value)return notice('Las contraseñas no coinciden.');
    const button=e.target.querySelector('button');
    button.disabled=true;
    try{
      if(temporary)await api.change(password);
      else await api.login($('email').value.trim(),password);
    }catch(error){
      if(token===generation)notice(error.code==='auth/too-many-requests'?'Demasiados intentos. Espera unos minutos.':
        temporary?'No se completó el cambio. Sal y vuelve a entrar.':'No se pudo entrar. Revisa el correo, la contraseña y la conexión.');
    }finally{button.disabled=false}
  };
}
function session(uid){
  clearScreen();
  const token=generation;
  if(!uid){access(false);notice(reason);reason='';return}
  let stopStaff=()=>{},stopRecent=null;
  const fail=()=>{if(token===generation)leave(noAccess)};
  subscriptions.push(api.mine(uid,p=>{
    if(token!==generation)return;
    if(!p?.activo)return leave(noAccess);
    if(user&&p.temporal)return session(uid);
    if(p.temporal){if(!$('repeat'))access(true);return}
    const bare=({foto,...rest})=>JSON.stringify(rest);
    if(user&&bare(profile)===bare(p)){ // si solo cambia la foto no hace falta recargar nada
      if(profile.foto!==p.foto){
        profile.foto=p.foto;
        people=people.map(x=>x.docId===uid?{...x,foto:p.foto}:x);
        userBar();refresh();
      }
      return;
    }
    const first=!user;
    profile=p;user=uid;people=[{...p,docId:uid}];scouts=[uid];
    indexWeeks();notice('');
    $('privacy').textContent='Beta · Los comentarios los leen su autor, los responsables y quienes tengan permiso.';
    if(first)enter();
    else{
      if(!myZones().includes(filters.z)){filters.z='';delete filters.pr}
      if(!myAges().includes(filters.e))filters.e='';
      resetCalendar();
      const mine=assignments.filter(x=>x.who===uid);
      const noteId=document.activeElement.dataset?.note;
      const noteIndex=periodRows().filter(m=>mine.some(x=>x.id===m.id))
        .findIndex(m=>mine.some(x=>x.id===m.id&&x.docId===noteId));
      if(noteIndex>=0)page=Math.floor(noteIndex/60);
      $('question').onclose=null;
      $('question').close();
      watchWeek();
      assignments=mine;
      refresh(true);
    }
    stopStaff();
    if(['verAsignaciones','verNotas','asignar','equipo'].some(can)){
      stopStaff=api.watch('staff',rows=>{
        if(token!==generation||profile!==p)return;
        people=rows;scouts=rows.filter(r=>r.activo).map(r=>r.docId);
        refresh();
      },()=>{if(profile===p)notice('No se pudo actualizar el equipo.')});
    }
    if(boss()&&!stopRecent)stopRecent=api.recent(rows=>{
      if(token!==generation)return;
      recent=rows;
      if(location.hash==='#direccion')refresh();
    },()=>{if(token===generation&&boss())notice('No se pudo cargar la actividad reciente.')});
    if(!boss()&&stopRecent){stopRecent();stopRecent=null;recent=null}
    if(!first)return;
    subscriptions.push(api.own(uid,rows=>{if(token===generation)receiveOwn(rows)},()=>{}));
    watchTasks(uid,token);
    subscriptions.push(api.watch('horarios',rows=>{
      if(token!==generation)return;
      hours=new Map(rows.map(r=>[r.partido,r]));tried.clear();
      indexWeeks();refresh();fixWeeks();
    },()=>{}));
    subscriptions.push(()=>stopStaff(),()=>stopRecent?.(),api.watch('lotes',async rows=>{
      if(token!==generation)return;
      const turn=++lotTurn;
      const opened=await Promise.all(rows.filter(isPack).flatMap(r=>r.filas).map(t=>unpack(t).catch(()=>null)));
      if(token!==generation||turn!==lotTurn)return;
      if(opened.includes(null))notice('No se pudieron abrir todos los partidos. Actualiza el navegador o el móvil.');
      lots=rows.map(r=>r.docId);packs=rows.filter(isPack).map(r=>r.docId);lotsReady=!opened.includes(null);tried.clear();
      official=new Set(opened.flatMap(x=>x?.zonas||[]));
      zoneCrests.clear();
      for(const [z,name,url] of opened.flatMap(x=>x?.logos||[]))(zoneCrests.get(z)||zoneCrests.set(z,new Map()).get(z)).set(name,url);
      const loose=rows.filter(r=>!isPack(r)).flatMap(r=>r.filas.map(m=>m&&{...m,u:stamped(r)})).filter(m=>m&&zones.includes(m.z)&&
        typeof m.d==='string'&&/^\d{4}-\d\d-\d\d$/.test(m.d)&&shift(m.d,0)===m.d&&
        [...'eschgjlvp'].every(k=>typeof m[k]==='string'));
      const byKey=new Map();
      for(const m of loose.concat(...opened.map(x=>x?.rows||[]))){const id='manual:'+key(m);byKey.set(id,{...m,id})}
      manual=[...byKey.values()];
      indexWeeks();refresh();fixWeeks();
    },fail));
  },fail));
}

// Área del responsable: quién va a cada partido, en directo y en toda España.
let board='calendar',recent=null,opened='',newest=0;
// Calendario grande: Dirección lo usa con todo el equipo y Mi agenda con lo propio.
let picked='',calKey='',calRows=[],stopCal=()=>{};
const monthOf=day=>shift(day,5).slice(0,7); // el mes del fin de semana
const moveMonth=(m,n)=>{const d=new Date(m+'-15T12:00:00');d.setMonth(d.getMonth()+n);return localDate(d).slice(0,7)};
const monthName=m=>new Date(m+'-15T12:00:00').toLocaleDateString('es-ES',{month:'long',year:'numeric'});
function monthRange(m){
  const next=moveMonth(m,1)+'-01';
  return [monday(m+'-01'),monday(shift(next,-1))];
}
function resetCalendar(){stopCal();stopCal=()=>{};calKey='';calRows=[]}
function watchCalendar(){
  if(calKey===user)return;
  resetCalendar();calKey=user;
  const key=user;
  stopCal=api.own(user,rows=>{
    if(key!==calKey)return;
    calRows=rows.map(r=>({id:r.partido,who:r.uid,seen:r.visto,docId:r.docId}));
    if(location.hash==='#agenda')refresh();
  },()=>{if(key===calKey)notice('No se pudo cargar el calendario. Comprueba la conexión.')});
}
function groupBy(list,k){
  const map=new Map();
  for(const x of list)map.has(k(x))?map.get(k(x)).push(x):map.set(k(x),[x]);
  return map;
}
function calendarGrid(m,day,panel,only){
  const list=Array.isArray(only)?only:only?[only]:[],now=localDate(new Date()); // `only`: una semana suelta o las de unas fechas a medida
  if(!only){const [first,last]=monthRange(m);for(let w=first;w<=last;w=shift(w,7))list.push(w)}
  let shown='';
  let html='<div class="calendar'+(only&&!Array.isArray(only)?' single':'')+'"><div class="calHead">'+['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=>'<b>'+d+'</b>').join('')+'</div>';
  for(const w of list){
    if(Array.isArray(only)&&monthOf(w)!==shown)html+='<h4 class="calMonth">'+esc(monthName(shown=monthOf(w)))+'</h4>';
    html+='<div class="calWeek">';
    for(let i=0;i<7;i++){
      const d=shift(w,i),x=day(d,i>4);
      html+='<div class="cell'+(i>4?' weekend':'')+((Array.isArray(only)?chosen.set.has(d):only||d.startsWith(m))?'':' other')+(d===now?' now':'')+(d===picked?' picked':'')+'"><button class="num" data-day="'+d+'" aria-label="'+esc(pretty(d)+' · '+x.label)+'">'+Number(d.slice(-2))+(x.count?'<span class="'+(x.hot?'hot':'')+'">'+fmt(x.count)+'</span>':'')+'</button>'+x.html+'</div>';
    }
    html+='</div>'+(panel&&picked>=w&&picked<=shift(w,6)?panel(picked):'');
  }
  return html+'</div>';
}
// Una liga por competición; las autonómicas se separan por comunidad.
let league='';
const national=m=>m.c==='División de Honor Juvenil';
const leagueKey=m=>[m.e,m.s,m.c,national(m)?'España':m.z].join('|');
const levels=[/divisi[oó]n de honor juvenil/i,/superliga/i,/nacional/i,/honor/i,/auton|interinsular/i,/preferente|regional/i,/primera|primeira|\b1ª/i,/segunda|\b2ª/i];
const level=m=>{const i=levels.findIndex(r=>r.test(m.c));return i<0?levels.length:i};
// Tono por categoría e intensidad por importancia: t1 es lo más importante.
const tiers=[1,1,2,2,3,4,5,6,6];
const tone=m=>({Juvenil:'juv',Cadete:'cad',Infantil:'inf',Alevín:'ale'})[m.e]+' t'+tiers[level(m)];
const rank=m=>ages.indexOf(m.e)*100+level(m)*10+(m.s==='F'?5:0);
const legend=extra=>'<p class="legend">'+myAges().map(e=>'<span class="ramp '+tone({e,c:''})+'"><i class="t1"></i><i class="t2"></i><i class="t3"></i><i class="t4"></i><i class="t5"></i>'+e+'</span>').join('')+extra+'</p>';
// Divisiones que existen aunque aún no tengan calendario (estructura.js).
const structure=window.ESTRUCTURA||[];
let region='';
let loadedFrom=null,loadedSet;
function loadedLeagues(){ // se calcula una vez por carga: son miles de partidos
  if(loadedFrom!==all){
    loadedFrom=all;
    loadedSet=new Set([...new Set(all.map(m=>[m.z,m.e,m.s,m.c].join('|')))].map(norm));
  }
  return loadedSet;
}
const leagueName=(c,e)=>c+(norm(c).includes(norm(e).slice(0,5))?'':' '+e.toLowerCase());
const pendingIn=(name,age,has)=>structure.filter(x=>x.z===name&&!official.has(name)&&(!age||x.e===age)&&!has(x)).map(x=>({
  key:['pendiente',x.e,x.s,x.c,x.z].join('|'),pending:true,games:[],taken:0,groups:x.grupos||[],missing:x.faltan,season:x.temporada,
  name:leagueName(x.c,x.e)+(x.s==='F'&&!/femen/i.test(x.c)?' femenino':''),age:x.e,
  rank:ages.indexOf(x.e)*100+x.nivel*10+(x.s==='F'?70:0),tone:({Juvenil:'juv',Cadete:'cad',Infantil:'inf',Alevín:'ale'})[x.e]+' t'+Math.min(6,x.nivel)}));
function pendingRow(g,open,data){
  const n=g.groups.length;
  return '<button class="leagueRow pending '+g.tone+'" '+data+' aria-expanded="'+open+'"><i class="swatch"></i><span><b>'+esc(g.name)+'</b><small>Sin calendario todavía'+(g.season==='2026-27'?'':' · Según la temporada '+esc(g.season))+'</small></span><span>'+(n?fmt(n)+(n===1?' grupo':' grupos'):'Grupos por confirmar')+'</span></button>'+
    (open?'<div class="leagueGames">'+(n?'<div class="groups">'+g.groups.map(x=>'<span>'+esc(x)+'</span>').join('')+'</div>':'')+(g.missing?'<p>Puede faltar algún grupo por confirmar.</p>':'')+'<p>Los partidos saldrán aquí en cuanto se cargue su calendario.</p></div>':'');
}
// Bajo el mapa: qué se juega esa semana, por categoría y división.
let focus='';
function divisions(rows,z,age){
  const list=[...leaguesOf(rows,m=>assigned(m).length),...(z?pendingIn(z,age,x=>loadedLeagues().has(norm([x.z,x.e,x.s,x.c].join('|')))).filter(g=>myAges().includes(g.age)):[])].sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name,'es'));
  const played=list.filter(g=>!g.pending);
  if(!list.some(g=>g.key===focus))focus=''; // sin división elegida, el mapa enseña todas las categorías
  if(!list.length)return {html:'',pick:''};
  const pick=!z||!played.length?'':'<label class="pickLeague"><span>Ver en el mapa</span><select id="pickLeague"><option value="">Todas las divisiones</option>'+[...groupBy(played,g=>g.age)].map(([e,own])=>'<optgroup label="'+e+'">'+own.map(g=>'<option value="'+esc(g.key)+'"'+(g.key===focus?' selected':'')+'>'+esc(g.name)+' ('+g.games.length+')</option>').join('')+'</optgroup>').join('')+'</select></label>';
  return {pick,html:'<section id="divisions"><h3>Partidos por división</h3><p>'+(z?'Pulsa una división para verla sola en el mapa y abrir sus partidos.':'Pulsa una división para abrir sus partidos.')+'</p>'+
    ageCards(list,g=>{
      const open=g.key===focus,data='data-focus="'+esc(g.key)+'"';
      if(g.pending)return pendingRow(g,open,data);
      const parts=open?[...groupBy(g.games,m=>m.g)].sort((a,b)=>a[0].localeCompare(b[0],'es',{numeric:true})):[];
      return '<button class="leagueRow '+g.tone+'" '+data+' aria-expanded="'+open+'"><i class="swatch"></i><span><b>'+esc(g.name)+'</b>'+(z&&g.place===z?'':'<small>'+esc(g.place==='España'?'Toda España':g.place)+'</small>')+'</span><span>'+(g.taken?'<em>'+g.taken+' con scouter</em> ':'')+fmt(g.games.length)+(g.games.length===1?' partido':' partidos')+'</span></button>'+
        (open?'<div class="leagueGames">'+parts.map(([name,games])=>'<h4>'+esc(name)+'</h4><div class="areas">'+games.sort((a,b)=>a.d.localeCompare(b.d)||(a.h||'99').localeCompare(b.h||'99')).map(m=>{
          const who=assigned(m);
          return '<button class="game '+tone(m)+(who.length?'':' free')+'" data-find="'+esc(m.l)+'"><small>'+esc(pretty(m.d))+' · '+esc(m.h||'Sin hora')+'</small>'+versus(m)+(who.length?'<em>Con scouter</em>':'')+'</button>';
        }).join('')+'</div>').join('')+'</div>':'');
    })+'</section>'};
}
function leaguesOf(list,count){
  return [...groupBy(list,leagueKey)].map(([key,games])=>{
    const m=games[0];
    return {key,games,taken:games.filter(count).length,name:leagueName(m.c,m.e),place:national(m)?'España':m.z,rank:rank(m),age:m.e,tone:tone(m)};
  }).sort((a,b)=>a.rank-b.rank||a.key.localeCompare(b.key,'es'));
}
const byId=new Map(original.map(m=>[m.id,m]));
// abre el campo en el mapa del móvil
// La Liga Nacional Juvenil de fuera de Madrid se carga en Firebase desde ceroacero.es: se cita la fuente.
const fromCeroacero=m=>m.dated||m.id.startsWith('manual:')&&m.c==='Liga Nacional Juvenil'&&!official.has(m.z);
// En Cataluña el campo sale del calendario de la temporada: es el habitual del equipo local, no el confirmado.
// Sin campo publicado se propone el habitual del equipo local: donde juega al menos 6 de cada 10 partidos en casa con campo conocido.
// Primero el propio equipo y, si no se sabe, su club. No se guarda en el partido: es solo una pista y siempre se avisa.
const homeKeys=m=>[m.z+'|'+m.e+'|'+m.s+'|'+norm(m.l),m.z+'|'+norm(clubName(m.l))];
function homeField(m){
  if(m.p)return '';
  if(!homes){
    const names=new Map();
    homes=new Map();
    for(const x of all){
      if(!x.p)continue;
      const id=x.z+x.e+x.s+x.l;
      if(!names.has(id))names.set(id,homeKeys(x));
      for(const k of names.get(id)){
        if(!homes.has(k))homes.set(k,new Map());
        const v=homes.get(k);v.set(x.p,(v.get(x.p)||0)+1);
      }
    }
  }
  for(const k of homeKeys(m)){
    const v=homes.get(k);
    if(!v)continue;
    let total=0,best='',n=0;
    for(const [p,c] of v){total+=c;if(c>n){n=c;best=p}}
    if(n/total>=.6)return best;
  }
  return '';
}
const venue=m=>!m.p?(homeField(m)?homeField(m)+' (campo habitual, sin confirmar)':'Campo por confirmar'):m.p+(m.z==='Cataluña'&&!m.byHand&&m.id.startsWith('manual:')?' (campo habitual)':'');
// Las federaciones escriben el campo a su manera: se quita el tipo de césped y se completan las abreviaturas para que Google Maps lo encuentre.
const mapsQuery=m=>{
  let p=' '+(m.p||homeField(m)).replace(/\((?:h\.?\s*sint[eé]tica|c[eé]sped artificial|nat|art|b|f-?\s?\d+(?:\s*-\s*f-?\s?\d+)*)\)/gi,' ').replace(/h\.\s*sint[eé]tica/gi,' ').replace(/\bf(?:[uú]tbol)?-?\s?(?:7|8|11)\b/gi,' ').replace(/-?\s*\bH\.A\.(?=\s|$)/g,' ')+' ';
  for(const [a,b] of [[/^\s*\d+\s+/,' '],[/\bC\.\s?M\.?(?=\s)/gi,'Campo Municipal '],[/\bE\.\s?M\.?(?=\s)/gi,'Estadio Municipal '],[/\bI\.\s?D\.?(?=\s)/gi,'Instalación Deportiva '],[/\bC\.\s?D\.\s?M\.?(?=\s)/gi,'Centro Deportivo Municipal '],[/\bCdad\.?\s?Dep\.?/gi,'Ciudad Deportiva '],[/\bcomp\.(?=\s)/gi,'Complejo '],[/\bpolid?\.(?=\s)/gi,'Polideportivo '],[/\b(?:mpal|munic?)\.?(?=\s)/gi,'Municipal '],[/\best\.(?=\s)/gi,'Estadio '],[/\bntra\.?\s?sra\.?/gi,'Nuestra Señora '],[/\bsta\.(?=\s)/gi,'Santa '],[/\bsto\.(?=\s)/gi,'Santo '],[/\(\s*\)/g,' '],[/(?:\s+campo)?\s+\d(?=\s*(?:$|\())/,' ']])p=p.replace(a,b);
  p=p.replace(/\s+/g,' ').replace(/^[\s,-]+|[\s,-]+$/g,'');
  const area=[...new Set([m.pr,({Murcia:'Región de Murcia','C. Valenciana':'Comunidad Valenciana'})[m.z]||m.z,'España'])].filter(Boolean).join(', ');
  return (/campo|camp\b|estadi|polideport|complejo|instalaci|deport/i.test(p)?'':'Campo de fútbol ')+p+', '+area;
};
const mapsLink=m=>'target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(mapsQuery(m))+'"';
const pinIcon='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 21.5s-7-6.3-7-11.7a7 7 0 0 1 14 0c0 5.4-7 11.7-7 11.7z"/><circle cx="12" cy="9.8" r="2.5"/></svg>';
// «Revisar»: el campo no se ha actualizado en la semana del partido (los 6 días anteriores) o es solo el habitual. `u` es el día en que se leyó.
const unsure=m=>m.d>=localDate(new Date())&&(m.p?venue(m)!==m.p||!(m.u>=shift(m.d,-6)):!!homeField(m));
const checkTag=m=>unsure(m)?'<em class="check" title="El campo no está actualizado esta semana: confírmalo antes de ir">Revisar</em>':'';
const fieldText=m=>esc(venue(m))+' '+checkTag(m);
const directions=m=>m.p||homeField(m)?'<a class="directions" '+mapsLink(m)+'>'+pinIcon+(m.p?'Cómo llegar en Google Maps':'Campo habitual en Google Maps')+'</a>':'';
// El nombre del campo, que al pulsarlo se abre en Google Maps.
const fieldLink=m=>m.p||homeField(m)?'<a class="field'+(m.p?'':' guess')+'" title="Abrir en Google Maps" '+mapsLink(m)+'>'+pinIcon+'<span>'+esc(m.p?venue(m):homeField(m))+' '+checkTag(m)+'<small>'+(m.p?'':'Campo habitual, sin confirmar · ')+'Ver en Google Maps</small></span></a>':esc(venue(m));
const fresh=()=>{
  const d=['madrid','rfef'].map(k=>sources[k]?.actualizado).filter(Boolean).sort()[0];
  return d?new Date(d.slice(0,10)+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'long'}):'';
};
const findMatch=id=>dated.get(id)||byId.get(id)||manual.find(m=>m.id===id);
// Avisos de Mi agenda: lo que este dispositivo aún no ha visto de mis próximos partidos.
let ownRows=[],lotsReady=false; // sin los partidos cargados, las fechas antiguas parecerían cambios
const newsKey=()=>'avisos:'+user;
const known=()=>{try{return JSON.parse(localStorage.getItem(newsKey()))||{}}catch{return {}}};
const saveKnown=k=>{try{localStorage.setItem(newsKey(),JSON.stringify(k))}catch{}};
const mark=m=>[m.d,m.h||'',m.p||''];
function learn(m){const k=known();k[m.id]=mark(m);saveKnown(k)} // lo que elijo yo no es novedad
// Si un partido cambia de semana, su asignación y su nota pasan a la nueva.
// Cada scouter corrige las suyas; el responsable, las de todos, una vez por cada cambio de datos.
let ownFull=[],moveTimer=0,tried=new Set();
function fixWeeks(){clearTimeout(moveTimer);moveTimer=setTimeout(moveWeeks,3000)}
async function moveWeeks(){
  const token=generation,who=user;
  if(!who||!lotsReady)return;
  const seal='semanas:'+who,data=JSON.stringify([Object.values(sources).map(s=>s.actualizado),[...lots].sort(),[...hours.values()].map(o=>o.partido+o.d).sort()]);
  let all=ownFull,every=false,done=true;
  try{
    if(boss()&&localStorage.getItem(seal)!==data){all=await api.everyone();every=true}
  }catch{}
  const late=groupBy(all.filter(r=>{
    const m=findMatch(r.partido);
    return m&&r.semana!==monday(m.d)&&!tried.has(r.docId);
  }),r=>r.uid);
  for(const [uid,rows] of late){
    try{
      if(token!==generation)return;
      const notes=await api.notesOf(uid);
      for(const r of rows){
        if(token!==generation)return;
        tried.add(r.docId); // un intento por cambio de datos: dos versiones abiertas no se pelean
        await api.move(r.docId,monday(findMatch(r.partido).d),notes.has(r.docId));
      }
    }catch{done=false}
  }
  if(every&&done&&token===generation)try{localStorage.setItem(seal,data)}catch{}
}
function receiveOwn(rows){
  ownFull=rows;fixWeeks();
  ownRows=rows.map(r=>r.partido);
  if(ownRows.length){ // sin conexión llega vacío: no olvidar nada
    const k=known(),mine=new Set(ownRows),gone=Object.keys(k).filter(id=>!mine.has(id));
    if(gone.length){gone.forEach(id=>delete k[id]);saveKnown(k)}
  }
  refresh();
}
function news(){
  if(!lotsReady)return [];
  const k=known(),now=localDate(new Date());
  return ownRows.map(findMatch).filter(m=>m&&m.d>=now).map(m=>{
    const old=k[m.id];
    if(!old)return {m,isNew:true,text:'Nuevo partido'};
    const [d,h,p]=old,parts=[];
    if(d!==m.d)parts.push('Nuevo día: '+pretty(m.d));
    if(h!==(m.h||''))parts.push(!m.h?'Hora por confirmar':h?'Nueva hora: '+m.h+' (antes '+h+')':'Ya tiene hora: '+m.h);
    if(p!==(m.p||''))parts.push(!m.p?'Campo por confirmar':'Nuevo campo: '+m.p);
    return parts.length?{m,text:parts.join(' · ')}:null;
  }).filter(Boolean).sort((a,b)=>(a.m.d+a.m.h).localeCompare(b.m.d+b.m.h));
}
function newsBox(){
  const list=news();
  if(!list.length)return '';
  return '<section class="news" aria-label="Novedades"><div class="row between"><h3>'+(list.length===1?'1 novedad':list.length+' novedades')+'</h3><button id="understood">Entendido</button></div>'+
    list.slice(0,6).map(({m,isNew,text})=>'<button data-day="'+m.d+'"><b>'+esc(text)+'</b>'+versus(m)+'<small>'+esc(isNew?[pretty(m.d),m.h||'Hora por confirmar',m.p||'Campo por confirmar'].join(' · '):pretty(m.d))+'</small></button>').join('')+
    (list.length>6?'<p>Y '+(list.length-6)+' más en el calendario.</p>':'')+'</section>';
}
const versus=m=>teamTag(m.l,m.z)+' – '+teamTag(m.v,m.z);
function ago(date){
  const min=Math.floor((Date.now()-date)/60000);
  if(min<1)return 'Ahora mismo';
  if(min<60)return 'Hace '+min+' min';
  if(min<1440)return 'Hace '+Math.floor(min/60)+' h';
  return date.toLocaleDateString('es-ES',{day:'numeric',month:'short'});
}
function direction(){
  const z=zones.includes(filters.z)?filters.z:'',age=filters.e||'';
  scopeBar(z,age);
  const cal=board==='calendar',free=span==='dates',[from,to]=span==='month'?monthRange(month):[start,start];
  const rows=weekly.filter(inScope),scoped=free?rows:ordered.filter(w=>w>=from&&w<=to).flatMap(w=>weeks.get(w)).filter(inScope);
  const ready=weekReady,when=whenText();
  if(cal&&span==='week'&&!picked&&scoped.length)picked=mainDay(from); // en la semana siempre hay un día abierto
  const going=rows.filter(m=>assigned(m).length);
  const together=going.filter(m=>assigned(m).length>1);
  const active=people.filter(p=>p.activo&&p.rol==='scouter').map(p=>p.docId);
  const who=[...new Set(going.flatMap(m=>assigned(m).map(a=>a.who)))].sort((a,b)=>personName(a).localeCompare(personName(b),'es'));
  const idle=active.filter(id=>!who.includes(id));
  const covered=new Set(going.map(m=>m.z));
  const area=z?[z]:zones;
  const dated=board==='areas'&&span!=='day'||board==='scouters'&&(span==='month'||free&&chosen.days.length>7);
  const chip=(m,id)=>{
    const a=assigned(m),mates=a.filter(x=>x.who!==id);
    return '<button class="game '+tone(m)+(id||a.length?'':' free')+'" data-open="'+esc(m.id)+'" data-week="'+monday(m.d)+'"><small>'+(dated?esc(new Date(m.d+'T12:00:00').toLocaleDateString('es-ES',{weekday:'short',day:'numeric'}))+' · ':'')+esc(m.h||'Sin hora')+' · '+esc(id?m.z:cal?m.z+' · '+m.e:m.e)+'</small>'+versus(m)+
      (id?(mates.length?'<em>Con '+mates.map(x=>esc(personName(x.who))).join(', ')+'</em>':''):'<em>'+(a.map(x=>esc(personName(x.who))).join(', ')||'Sin scouter · Asignar')+'</em>')+
      (a.some(x=>x.seen&&(!id||x.who===id))?'<span class="seen">Visto</span>':'')+'</button>';
  };
  const figure=(value,of,label,n=0,all=0)=>'<div>'+gauge(n,all)+'<strong>'+value+(of?'<small> / '+of+'</small>':'')+'</strong>'+label+'</div>';
  let body='';
  if(cal){
    const byDay=groupBy(scoped,m=>m.d),has=m=>assigned(m).length>0;
    const cell=(d,weekend)=>{
      const list=byDay.get(d)||[],groups=leaguesOf(list,has),hot=groups.some(g=>g.taken);
      // de cada categoría, las más importantes y las que ya tienen scouter
      const shown=ages.slice(1).flatMap(e=>{
        const own=groups.filter(g=>g.age===e),top=(weekend?2:1)*(span==='week'?2:1);
        return own.filter((g,i)=>i<top||g.taken).slice(0,top+2);
      });
      return {count:list.length,hot,label:list.length+' partidos, '+list.filter(has).length+' con scouter',html:
        shown.map((g,i)=>(i&&shown[i-1].age===g.age?'':'<small class="ageName '+g.tone.split(' ')[0]+'">'+g.age+'</small>')+'<button class="league-chip '+g.tone+(g.taken?' taken':'')+'" data-day="'+d+'" data-league="'+esc(g.key)+'" title="'+esc(g.name+' · '+g.place)+'"><span>'+esc(g.name)+'</span><b>'+(g.taken?g.taken+'/':'')+g.games.length+'</b></button>').join('')+
        (groups.length>shown.length?'<button class="more" data-day="'+d+'">'+(groups.length-shown.length)+(groups.length-shown.length===1?' liga más':' ligas más')+'</button>':'')};
    };
    const has2=x=>loadedLeagues().has(norm([x.z,x.e,x.s,x.c].join('|')));
    const panel=d=>{
      const list=byDay.get(d)||[],leagues=leaguesOf(list,has);
      const row=g=>{
        if(g.pending)return pendingRow(g,g.key===league,'data-day="'+d+'" data-league="'+esc(g.key)+'"');
        const open=g.key===league,parts=[...groupBy(g.games,m=>m.g)].sort((a,b)=>a[0].localeCompare(b[0],'es',{numeric:true}));
        return '<button class="leagueRow '+g.tone+(g.taken?' taken':'')+'" data-day="'+d+'" data-league="'+esc(g.key)+'" aria-expanded="'+open+'"><i class="swatch"></i><span><b>'+esc(g.name)+'</b></span><span>'+(g.taken?'<em>'+g.taken+' con scouter</em> ':'')+fmt(g.games.length)+(g.games.length===1?' partido':' partidos')+'</span></button>'+
          (open?'<div class="leagueGames">'+parts.map(([name,games])=>(parts.length>1?'<h4>'+esc(name)+'</h4>':'')+'<div class="areas">'+games.map(m=>chip(m)).join('')+'</div>').join('')+'</div>':'');
      };
      const places=[...(leagues.some(g=>g.place==='España')?['España']:[]),...area].map(name=>{
        const own=leagues.filter(g=>g.place===name),rest=name==='España'?[]:pendingIn(name,age,has2);
        return {name,rows:[...own,...rest].sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name,'es')),games:own.reduce((n,g)=>n+g.games.length,0),taken:own.reduce((n,g)=>n+g.taken,0)};
      }).sort((a,b)=>!!b.games-!!a.games); // primero las que juegan ese día
      return '<section id="dayList"><div class="row between"><h3>'+esc(pretty(d))+'<small>'+fmt(list.length)+' partidos · '+fmt(list.filter(has).length)+' con scouter</small></h3>'+(span==='month'||free?'<button id="closeDay">Cerrar día</button>':'')+'</div>'+
        places.map(({name,rows,games,taken})=>{
          const open=region===name||places.length===1,label=name==='España'?'Toda España':name;
          return '<button class="zoneRow'+(games?'':' quiet')+'" data-day="'+d+'" data-region="'+esc(name)+'" aria-expanded="'+open+'"><b>'+esc(label)+'</b><span>'+(taken?'<em>'+taken+' con scouter</em> ':'')+(games?fmt(games)+(games===1?' partido':' partidos'):rows.length?fmt(rows.length)+(rows.length===1?' división':' divisiones')+' · Sin calendario':'Divisiones por confirmar')+'</span></button>'+
            (open?'<div class="zoneBody">'+(rows.length?ageCards(rows,row):'<p>Aún no hemos confirmado sus divisiones.</p>')+'</div>':'');
        }).join('')+'</section>';
    };
    body=legend('<span class="taken">Con scouter</span><small>Más intenso, más importante</small>')+(span==='day'?(rows.length?panel(at):''):calendarGrid(month,cell,panel,free?periodWeeks():span==='week'&&from));
  }
  if(board==='scouters'){
    const dayName=d=>new Date(d+'T12:00:00').toLocaleDateString('es-ES',{weekday:'long',day:'numeric'});
    const played=[...new Set(going.map(m=>monday(m.d)))].sort();
    const days=free&&played.length>6?[...new Set(going.map(m=>m.d.slice(0,7)))].sort().map(k=>({name:monthName(k),has:m=>m.d.startsWith(k)})):
      span==='month'||free&&chosen.days.length>7?played.map(w=>({name:weekName(w),has:m=>monday(m.d)===w})):
      (span==='day'?[at]:free?chosen.days:Array.from({length:7},(_,i)=>shift(from,i)).filter((d,i)=>i>4||going.some(m=>m.d===d))).map(d=>({name:dayName(d),has:m=>m.d===d}));
    body=who.length?'<div class="board" style="--days:'+days.length+'"><div class="line top"><b></b>'+
      days.map(d=>'<b>'+d.name+'</b>').join('')+'</div>'+
      who.map(id=>{
        const mine=going.filter(m=>assigned(m).some(a=>a.who===id));
        return '<div class="line"><h3>'+avatar(id)+esc(personName(id))+'<small>'+mine.length+(mine.length===1?' partido':' partidos')+'</small></h3>'+
          days.map(d=>{
            const list=mine.filter(d.has);
            return '<div class="'+(list.length?'':'none')+'"><b class="day">'+d.name+'</b>'+list.map(m=>chip(m,id)).join('')+'</div>';
          }).join('')+'</div>';
      }).join('')+'</div>':'<p>Nadie ha elegido partido '+when+(z||age?' con este filtro':'')+'. En cuanto alguien pulse «Voy yo», aparecerá aquí.</p>';
  }
  if(board==='areas'){
    const byZone=groupBy(rows,m=>m.z),count=name=>(byZone.get(name)||[]).length;
    body='<div class="areas">'+area.filter(name=>covered.has(name)).map(name=>{
      const list=going.filter(m=>m.z===name);
      return '<section><h3>'+esc(name)+'<small>'+fmt(list.length)+' de '+fmt(count(name))+' partidos con scouter</small></h3>'+list.map(m=>chip(m)).join('')+'</section>';
    }).join('')+'</div>';
    const empty=area.filter(name=>!covered.has(name));
    if(empty.length)body+='<h3>Sin scouter '+when+'</h3><div class="row">'+empty.map(name=>'<button data-zone="'+esc(name)+'">'+esc(name)+' <small>'+(count(name)?fmt(count(name))+' partidos':'Sin partidos')+'</small></button>').join('')+'</div>';
  }
  if(board!=='areas'&&ready&&idle.length)body+='<p class="idle"><b>'+(z||age?'Sin partido con este filtro':'Sin partido '+when)+'</b> '+idle.map(id=>esc(personName(id))).join(', ')+'</p>';
  const lost=assignments.filter(a=>!findMatch(a.id)).length;
  const feed=(recent||[]).map(r=>({...r,m:findMatch(r.partido),at:r.creado?.toDate?.()||new Date()})).filter(r=>r.m);
  const last=newest;
  newest=Math.max(newest,...feed.map(r=>+r.at));
  $('view').innerHTML='<div class="row between"><h2>Dirección</h2><div class="row"><button id="excel"'+(exporting?' disabled':'')+'>'+(exporting?'Preparando…':'Descargar Excel')+'</button><span class="live-state'+(ready&&navigator.onLine?'':' off')+'">'+(!navigator.onLine?'Sin conexión':ready?'En directo':'Conectando…')+'</span></div></div>'+
    '<div class="figures">'+figure(fmt(going.length),fmt(rows.length),'Partidos con scouter',going.length,rows.length)+figure(who.filter(id=>active.includes(id)).length,active.length,'Scouters con partido',who.filter(id=>active.includes(id)).length,active.length)+
    figure(covered.size,area.length,'Comunidades con scouter',covered.size,area.length)+figure(together.length,'','Partidos en los que coinciden',together.length,going.length)+'</div>'+
    '<div class="direction'+(cal?' wide':'')+'"><div><div class="switch" role="group" aria-label="Ver por"><button data-board="calendar" aria-pressed="'+cal+'">Calendario</button><button data-board="scouters" aria-pressed="'+(board==='scouters')+'">Scouters</button><button data-board="areas" aria-pressed="'+(board==='areas')+'">Comunidades</button></div>'+body+
    (lost?'<p class="warn">'+lost+(lost===1?' asignación apunta':' asignaciones apuntan')+' a un partido que ya no está en el calendario.</p>':'')+'</div>'+
    '<aside><h3>Últimas elecciones</h3>'+(feed.map(r=>'<button class="event'+(last&&+r.at>last?' new':'')+'" data-open="'+esc(r.partido)+'" data-week="'+monday(r.m.d)+'">'+avatar(r.uid)+'<small>'+ago(r.at)+'</small><b>'+esc(personName(r.uid))+'</b> va a '+versus(r.m)+'<small>'+esc(r.m.z)+' · '+esc(pretty(r.m.d))+'</small></button>').join('')||'<p>Aquí saldrá cada partido que elija un scouter.</p>')+'</aside></div>';
  $('excel').onclick=exportExcel;
  $('view').querySelectorAll('[data-board]').forEach(b=>b.onclick=()=>{
    board=b.dataset.board;
    refresh(true);
  });
  $('view').querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{
    const same=picked===b.dataset.day,key=b.dataset.league||'';
    if(b.matches('.num')&&same)picked='';
    else{
      picked=b.dataset.day;
      const shut=b.getAttribute('aria-expanded')==='true';
      league=b.matches('.leagueRow')&&shut?'':key;
      if(b.matches('.zoneRow'))region=shut?'':b.dataset.region;
      else if(!b.matches('.leagueRow'))region=key.split('|').pop()||'';
    }
    refresh(true);
    if(!b.matches('.leagueRow,.zoneRow'))(key&&$('dayList')?.querySelector('.leagueRow[aria-expanded=true]')||$('dayList'))?.scrollIntoView({block:key?'start':'nearest',behavior:reduced.matches?'auto':'smooth'});
  });
  $('view').querySelectorAll('[data-zone]').forEach(b=>b.onclick=()=>{filters={z:b.dataset.zone,e:age};go('partidos')});
  $('view').querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{
    opened=b.dataset.open;
    if(!loaded.includes(b.dataset.week)){extra=b.dataset.week;watchWeek()}
    showMatch();
    if(!$('detail').open){$('detail').showModal();$('detail').scrollTop=0}
  });
  if($('closeDay'))$('closeDay').onclick=()=>{picked='';refresh(true)};
  if($('detail').open)showMatch();
}
// Informe en Excel: todo el historial, una hoja por comunidad. El diseño está en excel.js.
let exporting=false;
const library=src=>new Promise((ok,no)=>{
  const s=document.createElement('script');
  s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(Error(src))};
  document.head.append(s);
});
const localDay=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const womens=(m,name)=>name+(m.s==='F'&&!/fem/i.test(name)?' femenino':'');
function visitRows(rows,comments){
  const visits=new Map(rows.map(r=>[r.docId,r])),texts=new Map(comments.map(n=>[n.docId,n]));
  return [...new Set([...visits.keys(),...texts.keys()])].map(id=>{
    const r=visits.get(id),n=texts.get(id),{partido,uid,semana}=r||n;
    let m=findMatch(partido);
    if(!m){ // ya no está en el calendario: se recupera lo que dice su identificador
      let old=[];
      try{if(partido.startsWith('manual:'))old=JSON.parse(partido.slice(7))}catch{}
      const [z,e,s,c,g,j,l,v]=old,caps=t=>(t||'').replace(/(^|[\s.(-])(\p{L})/gu,(x,a,b)=>a+b.toUpperCase());
      m={z:zones.find(x=>norm(x)===z)||'Sin comunidad',e:ages.find(x=>x&&norm(x)===e)||'Otras',s:s==='f'?'F':'M',c:caps(c)||'Partido que ya no está en el calendario',g:caps(g),j:j||'',l:caps(l)||'Partido retirado del calendario',v:caps(v),p:'',h:'',d:semana};
    }
    const when=n?.fecha?.toDate?.();
    return {id:partido,z:m.z,e:m.e,key:[m.e,m.s,m.c].join('|'),div:womens(m,leagueName(m.c,m.e)),rank:rank(m),g:m.g||'',j:String(m.j??''),d:m.d,h:m.h||'',l:teamName(m.l),v:teamName(m.v),p:m.p?venue(m):'',scouter:personName(uid),visto:!!r?.visto,comentario:(n?.texto||'').trim(),fecha:when&&n.texto?.trim()?localDay(when):''};
  });
}
function divisionsByZone(){
  const out=Object.fromEntries(zones.map(z=>[z,new Map()]));
  for(const m of all){
    const list=out[m.z],key=[m.e,m.s,m.c].join('|');
    if(!list)continue;
    if(!list.has(key))list.set(key,{key,name:womens(m,leagueName(m.c,m.e)),age:m.e,rank:rank(m),total:0});
    list.get(key).total++;
  }
  return Object.fromEntries(zones.map(z=>[z,[...out[z].values(),...pendingIn(z,'',x=>loadedLeagues().has(norm([x.z,x.e,x.s,x.c].join('|')))).map(g=>({key:g.key,name:g.name,age:g.age,rank:g.rank,total:0}))]]));
}
async function exportExcel(){
  if(exporting)return;
  if(!navigator.onLine)return notice('Para descargar el Excel hace falta conexión.');
  if(!lotsReady)return notice('Los partidos aún se están cargando. Prueba en unos segundos.');
  const token=generation;
  exporting=true;flush();refresh(true);
  try{
    const [rows,comments,logo]=await Promise.all([api.everyone(),api.allNotes(),
      fetch('escudo-ligero.png').then(r=>r.blob()).then(b=>new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.onerror=no;f.readAsDataURL(b)})),
      window.crearExcel||library('excel.js?v=27'),window.ExcelJS||library('exceljs.min.js?v=440')]);
    if(token!==generation)return;
    const now=localDay(new Date()),season=+now.slice(0,4)-(now.slice(5)<'07-01'?1:0);
    const data=await crearExcel(ExcelJS,{filas:visitRows(rows,comments),zonas:zones,divisiones:divisionsByZone(),generado:now.split('-').reverse().join('/'),temporada:season+'-'+String(season+1).slice(2),logo});
    if(token!==generation)return;
    const type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',file=new File([data],'captacion-nacional-'+now+'.xlsx',{type});
    if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[file]})) // en el móvil se guarda o se envía desde el menú de compartir
      ask('El Excel está listo: '+(rows.length===1?'1 partido elegido':fmt(rows.length)+' partidos elegidos')+'.','Guardar o enviar',()=>navigator.share({files:[file]}).catch(e=>{if(e.name!=='AbortError')notice('No se ha podido abrir el menú de compartir.')}));
    else{
      const a=document.createElement('a');
      a.href=URL.createObjectURL(file);a.download=file.name;a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }
  }catch(e){
    console.error(e);
    if(token===generation)notice('No se ha podido preparar el Excel. Revisa la conexión y prueba otra vez.');
  }finally{
    exporting=false;
    if(token===generation)refresh(true);
  }
}
function showMatch(){
  const m=findMatch(opened);
  if(!m)return $('detail').close();
  const a=assigned(m),semana=monday(m.d),ready=weekReady&&loaded.includes(semana);
  const fitsHim=p=>(!p.zonas?.length||p.zonas.includes(m.z))&&(!p.edades?.length||p.edades.includes(m.e));
  const going=id=>a.find(x=>x.who===id);
  const list=people.filter(p=>p.activo||going(p.docId)).sort((x,y)=>!!going(y.docId)-!!going(x.docId)||fitsHim(y)-fitsHim(x)||x.nombre.localeCompare(y.nombre,'es'));
  const down=$('detail').scrollTop;
  $('detail').innerHTML='<button id="shut" aria-label="Cerrar">×</button><small>'+esc([m.z,m.e,m.s==='F'?'Femenino':'Masculino'].join(' · '))+'</small><h2>'+versus(m)+'</h2><p>'+esc(pretty(m.d))+' · '+esc(m.h||'Hora por confirmar')+'<br>'+fieldText(m)+'<br>'+esc([m.c,m.g,'Jornada '+m.j].join(' · '))+'</p>'+directions(m)+'<h3>'+(!ready?'Cargando…':a.length?'Quién va':'Sin scouter. ¿Quién va?')+'</h3><div class="people">'+
    (ready?list.map(p=>{
      const x=going(p.docId);
      return '<div class="person'+(x?' goes':'')+'">'+face(p.nombre,p.foto)+'<div><b>'+esc(p.nombre)+'</b>'+(p.docId===user?' (tú)':'')+(x?.seen?' <span class="seen">Visto</span>':'')+'<small>'+esc(fitsHim(p)?(p.zonas?.join(', ')||'Toda España'):'Fuera de sus zonas o edades')+'</small>'+(x?.notes?'<p class="note">'+esc(x.notes)+'</p>':'')+'</div><button class="'+(x?'':'primary')+'" data-person="'+esc(p.docId)+'">'+(x?'Quitar':'Asignar')+'</button></div>';
    }).join(''):'')+'</div>';
  $('detail').scrollTop=down;
  $('shut').onclick=()=>$('detail').close();
  $('detail').onclick=e=>{if(e.target===$('detail'))$('detail').close()};
  $('detail').querySelectorAll('[data-person]').forEach(b=>b.onclick=()=>{
    const id=b.dataset.person,x=going(id);
    if(!settled(m.id+id))return;
    const act=()=>{
      b.disabled=true;
      const failed=()=>{if($('detail').open&&opened===m.id)showMatch()};
      const latest=assignments.find(r=>r.id===m.id&&r.who===id);
      if(!x&&id===user)learn(m);
      write(x?api.remove(docKey(m.id,id),!!latest?.hasNote):api.assign(docKey(m.id,id),{partido:m.id,uid:id,semana,visto:false})).then(failed);
    };
    if(x&&(x.hasNote||x.seen))ask('Se perderán el comentario y el estado de '+personName(id)+' en este partido.','Quitar',act);
    else act();
  });
}
setInterval(()=>{if(user&&location.hash==='#direccion'&&!document.hidden)refresh()},60000); // para que «Hace 5 min» avance

function team(){
  $('view').innerHTML='<div class="row between"><h2>Equipo</h2><button class="primary" id="add">Añadir persona</button></div><div class="members"></div>';
  $('add').onclick=()=>editPerson();
  for(const p of people){
    const row=document.createElement('div');
    row.className='member';
    const chief=p.rol==='responsable',editable=boss()||(!chief&&p.docId!==user);
    const summary=chief?'Lo ve y lo hace todo':[p.zonas.join(', ')||'Toda España',p.edades?.join(', ')||'Todas las edades',...Object.keys(rights).filter(k=>allowed(p,k)).map(k=>rights[k])].join(' · ');
    row.innerHTML=face(p.nombre,p.foto)+'<b>'+esc(p.nombre)+'</b> · '+esc(p.rol)+(p.activo?'':' · Sin acceso')+'<p>'+esc(p.correo)+'<br>'+esc(summary)+'</p>'+
      (editable?'<div class="row"><button>Editar</button>'+(p.docId===user?'':'<button>'+(p.activo?'Desactivar':'Activar')+'</button>')+'</div>':'');
    const [edit,toggle]=row.querySelectorAll('button');
    if(edit)edit.onclick=()=>editPerson(p);
    if(toggle)toggle.onclick=()=>{
      const save=()=>write(api.edit(p.docId,{activo:!p.activo}));
      if(chief&&p.activo)ask('¿Desactivar a '+p.nombre+' como responsable?','Desactivar',save);
      else save();
    };
    $('view').lastElementChild.append(row);
  }
}
function editPerson(p){
  const token=generation;
  const keys=Object.keys(rights).filter(k=>boss()||(k!=='equipo'&&can(k)));
  const check=(name,value,label,on)=>'<label><input type="checkbox" name="'+name+'" value="'+esc(value)+'" '+(on?'checked':'')+'> '+esc(label)+'</label>';
  const group=(title,key,list,all)=>'<fieldset><legend>'+title+'</legend><button type="button" data-all="'+key+'">'+all+'</button><small>Sin marcar se incluyen todas.</small>'+list.map(v=>check(key,v,v,p?.[key]?.includes(v))).join('')+'</fieldset>';
  $('view').innerHTML='<form id="person"><h2>'+(p?'Editar ficha':'Añadir persona')+'</h2>'+
    '<label>Nombre<input name="nombre" required maxlength="80"></label>'+
    '<label>Correo de acceso<input name="correo" type="email" required maxlength="200" '+(p?'readonly':'')+'></label>'+
    '<label>Tipo<select name="rol"><option value="scouter">Scouter</option>'+(boss()?'<option value="responsable">Responsable</option>':'')+'</select></label>'+
    '<p id="full">Lo ve y lo hace todo</p><div id="limits">'+group('Zonas','zonas',zones,'Toda España')+group('Edades','edades',ages.slice(1),'Todas las edades')+
    keys.map(k=>check('rights',k,rights[k],allowed(p||{},k))).join('')+'</div>'+
    '<div class="row"><button class="primary">Guardar</button><button type="button" id="cancelEdit">Cancelar</button></div><div role="status"></div></form>';
  const form=$('person'),fields=form.elements;
  if(p){
    fields.nombre.value=p.nombre;fields.correo.value=p.correo;fields.rol.value=p.rol;
    fields.rol.disabled=p.docId===user;
  }
  fields.rol.onchange=()=>{
    $('limits').hidden=fields.rol.value==='responsable';
    $('full').hidden=!$('limits').hidden;
  };
  fields.rol.onchange();
  for(const b of form.querySelectorAll('[data-all]'))b.onclick=()=>{
    for(const input of fields[b.dataset.all])input.checked=false;
  };
  $('cancelEdit').onclick=team;
  form.onsubmit=async e=>{
    e.preventDefault();
    const values=new FormData(form),permisos={...p?.permisos};
    if(!p)permisos.verAsignaciones=false;
    for(const k of keys)permisos[k]=values.getAll('rights').includes(k);
    const data={nombre:fields.nombre.value.trim(),rol:fields.rol.value,zonas:values.getAll('zonas'),edades:values.getAll('edades'),permisos};
    const latest=p&&people.find(current=>current.docId===p.docId);
    if(p&&latest?.rol!==p.rol){notice('Ha cambiado el tipo de esta ficha. Vuelve a abrirla.');return}
    if(p?.rol==='responsable'&&data.rol==='scouter'&&!confirm('¿Pasar a '+p.nombre+' de responsable a scouter?'))return;
    if(!data.nombre){form.lastElementChild.textContent='Escribe un nombre.';return}
    const button=form.querySelector('.primary');
    button.disabled=true;
    try{
      if(p){
        // Solo se escriben los permisos visibles, aunque la ficha cambie mientras se edita.
        delete data.permisos;
        for(const k of keys)data['permisos.'+k]=permisos[k];
        await api.edit(p.docId,data);
      }
      else{
        const password=await api.addPerson({...data,correo:fields.correo.value.trim()});
        if(token!==generation)return;
        showPassword(password);
      }
      if(form.isConnected)team();
    }catch(error){
      if(token!==generation)return;
      notice(error.code==='auth/email-already-in-use'?'Ese correo ya tiene usuario. No se creó ficha. Revísalo en la consola de Firebase.':
        'No se pudo completar la operación. Revisa Usuarios y staff en la consola.');
    }finally{button.disabled=false}
  };
}
function showPassword(password){
  const dialog=document.createElement('dialog');
  dialog.id='delivery';
  dialog.innerHTML='<h2>Contraseña temporal</h2><p>Solo se muestra una vez. Entrégala en privado.</p><code></code><p><button>Copiar</button> <button>Cerrar</button></p>';
  dialog.querySelector('code').textContent=password;
  const [copy,close]=dialog.querySelectorAll('button');
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(password);copy.textContent='Copiada'}
    catch{copy.textContent='Selecciona el texto y copia a mano'}
  };
  close.onclick=()=>{dialog.close();dialog.remove()};
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();
}
api.session(session);
