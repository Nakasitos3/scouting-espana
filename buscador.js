// Buscador de fechas: se escribe «próximos 3 sábados» o se elige en el calendario. Lo que entiende está en fechas.js.
const eraser=()=>icon('M9 5H21V19H9L2 12ZM12.5 9.5 17.5 14.5M17.5 9.5 12.5 14.5');
const lens=()=>icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16 20.5 20.5');
let chosen=null,usual='week'; // fechas a medida y el último periodo normal
let dateText='',wish=null,ranging=false,rangeFrom='',dateView='';
const daySpan=()=>span==='month'||span==='dates'?'day':span;
const season=()=>({hoy:localDate(new Date()),desde:ordered[0]||start,hasta:shift(ordered.at(-1)||start,6)});
const yearOf=d=>' '+d.slice(0,4);
function sayDates(days,name,year=true){ // «Sábados · 2 – 16 ene 2027»
  const a=days[0],b=days.at(-1);
  const text=a===b?short(a)+(year?yearOf(a):''):(a.slice(0,7)===b.slice(0,7)?Number(a.slice(-2)):short(a)+(year&&a.slice(0,4)!==b.slice(0,4)?yearOf(a):''))+' – '+short(b)+(year?yearOf(b):'');
  return (name?name+' · ':'')+text;
}
const longDates=({days,name})=>{
  const say=d=>new Date(d+'T12:00:00').toLocaleDateString('es-ES',{day:'numeric',month:'long'});
  return (name?name+' del ':'del ')+say(days[0])+' al '+say(days.at(-1));
};
// Un día, una semana o un mes justos son el periodo de siempre; lo demás, fechas a medida.
function applyDates({dias,nombre}){
  const a=dias[0],b=dias.at(-1),whole=dias.length>1&&!nombre;
  miniOpen=false;
  if(dias.length===1)change(a,'day');
  else if(whole&&dias.length===7&&monday(a)===a)change(a,'week');
  else if(whole&&a.endsWith('-01')&&b===shift(moveMonth(a.slice(0,7),1)+'-01',-1))change(a,'month');
  else{
    chosen={days:dias,set:new Set(dias),name:nombre};
    change(a,'dates');
  }
  $('fold')?.focus({preventScroll:true});
}
// --- Texto fantasma que completa lo que se escribe ---
function ghost(box,text,rest){
  const g=box.querySelector('.ghost'),wipe=box.querySelector('.wipe');
  g.innerHTML=rest?'<i>'+esc(text)+'</i>'+esc(rest):'';
  g.dataset.rest=rest;wipe.hidden=!text;
}
function acceptGhost(e,box,done){
  const input=e.target,rest=box.querySelector('.ghost').dataset.rest;
  if(!rest||!(e.key==='Tab'&&!e.shiftKey||(e.key==='ArrowRight'||e.key==='End')&&input.selectionStart===input.value.length))return;
  e.preventDefault();input.value+=rest;done();
}
const askBox=(id,mark,hint,label)=>'<div class="ask">'+mark+'<div class="typed"><span class="ghost" aria-hidden="true"></span><input id="'+id+'" type="text" enterkeyhint="go" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="'+label+'" placeholder="'+hint+'"></div><button type="button" class="wipe" aria-label="Borrar" hidden>'+eraser()+'</button></div>';
function popIn(box){
  if(!reduced.matches&&box.animate)box.animate([{opacity:0,transform:'translateY(-8px) scale(.97)'},{opacity:1,transform:'none'}],{duration:190,easing:'cubic-bezier(.2,.9,.3,1)'});
}
// --- Panel de fechas ---
const presets=['Hoy','Mañana','Esta semana','Este fin de semana','Próximo fin de semana','Próximos 4 fines de semana','Este mes','Próximo mes','Resto de temporada'];
const datePanel=()=>'<div class="sheet">'+askBox('dateText',icon(paths[2]),'¿Qué fechas buscas?','Escribe las fechas que buscas')+
  '<div class="cols"><div class="quick"><div class="switch" role="group" aria-label="Ver por día, semana, mes o varios días">'+Object.entries({day:'Día',week:'Semana',month:'Mes'}).map(([k,v])=>'<button data-span="'+k+'">'+v+'</button>').join('')+'<button id="several">Varios días</button></div>'+
  '<div class="presets">'+presets.map(p=>'<button data-preset="'+p+'">'+p+'</button>').join('')+'</div></div><div class="cals" id="mgrid"></div></div></div>'+
  '<div class="foot"><span role="status" id="dateSays"></span><button id="applyDates" type="button">Aplicar fechas</button></div>';
function dayCounts(from,to){ // partidos de cada día con los filtros puestos; en Mi agenda, los tuyos
  const n={};
  if(location.hash==='#agenda'){
    for(const id of new Set(calRows.map(a=>a.id))){const m=findMatch(id);if(m&&m.d>=from&&m.d<=to)n[m.d]=(n[m.d]||0)+1}
  }else for(const [w,rows] of weeks)if(w<=to&&shift(w,6)>=from)for(const m of rows)if(m.d>=from&&m.d<=to&&inScope(m))n[m.d]=(n[m.d]||0)+1;
  return n;
}
function periodDays(){
  if(span==='dates')return chosen.days;
  if(span==='day')return [at];
  const from=span==='week'?start:month+'-01',n=span==='week'?7:Number(shift(moveMonth(month,1)+'-01',-1).slice(-2));
  return Array.from({length:n},(_,i)=>shift(from,i));
}
function resetDates(){dateText='';wish=null;rangeFrom='';ranging=span==='dates';dateView=span==='week'?start.slice(0,7):month}
function paintDates(){
  const box=$('mini'),now=localDate(new Date()),sel=new Set((wish?wish.dias:ranging&&span!=='dates'?[]:periodDays())),next=moveMonth(dateView,1);
  const wide=[dateView,next],gridStart=dateView+'-01',gridEnd=shift(moveMonth(dateView,2)+'-01',-1);
  const n=dayCounts(gridStart,gridEnd);
  const options=(()=>{const {desde,hasta}=season(),list=[];for(let m=[desde.slice(0,7),dateView].sort()[0];m<=[hasta.slice(0,7),next].sort()[1];m=moveMonth(m,1))list.push(m);return list})();
  const cal=(m,i)=>{
    const [first,last]=monthRange(m);let grid='';
    for(let w=first;w<=last;w=shift(w,7)){
      grid+='<div class="mrow">';
      for(let k=0;k<7;k++){
        const d=shift(w,k);
        if(!d.startsWith(m)){grid+='<i></i>';continue}
        const on=sel.has(d),say=n[d]?fmt(n[d])+(n[d]===1?' partido':' partidos'):'Sin partidos';
        grid+='<button type="button" data-pick="'+d+'" class="'+[on&&'on',on&&!sel.has(shift(d,-1))&&'first',on&&!sel.has(shift(d,1))&&'last',n[d]&&'has',d===now&&'today'].filter(Boolean).join(' ')+'" aria-pressed="'+on+'" aria-label="'+esc(pretty(d)+(d===now?' · Hoy':'')+' · '+say)+'" title="'+say+'"><span>'+Number(d.slice(-2))+'</span></button>';
      }
      grid+='</div>';
    }
    return '<div class="cal"><select data-month="'+i+'" aria-label="Mes">'+options.map(o=>'<option value="'+o+'"'+(o===m?' selected':'')+'>'+esc(monthName(o).replace(' de ',' ').replace(/^./,c=>c.toUpperCase()))+'</option>').join('')+'</select><div class="mgrid"><div class="mhead" aria-hidden="true"><b>L</b><b>M</b><b>X</b><b>J</b><b>V</b><b>S</b><b>D</b></div>'+grid+'</div></div>';
  };
  const held=box.contains(document.activeElement)&&document.activeElement.dataset.pick;
  $('mgrid').innerHTML='<button type="button" class="turn" data-turn="-1" aria-label="Meses anteriores">'+icon('M15 5L8 12L15 19')+'</button><button type="button" class="turn" data-turn="1" aria-label="Meses siguientes">'+icon('M9 5L16 12L9 19')+'</button>'+wide.map(cal).join('');
  if(held)box.querySelector('[data-pick="'+held+'"]')?.focus({preventScroll:true});
  box.querySelectorAll('[data-span]').forEach(b=>b.setAttribute('aria-pressed',!ranging&&!wish&&b.dataset.span===span));
  $('several').setAttribute('aria-pressed',ranging||!!wish);
  // Pie: qué se ha entendido y cuántos partidos hay
  const says=$('dateSays');
  if(wish){
    const days=wish.dias,count=dayCounts(days[0],days.at(-1)),total=days.reduce((s,d)=>s+(count[d]||0),0);
    says.innerHTML='<b>'+esc(sayDates(days,wish.nombre))+'</b> '+fmt(days.length)+(days.length===1?' día':' días')+' · '+fmt(total)+(total===1?' partido':' partidos');
  }else says.textContent=dateText?'No entiendo esas fechas. Prueba con «del 10 al 20 de enero».':ranging?'Toca el primer día y luego el último.':'Escribe o elige fechas. Por ejemplo: «próximos 3 sábados».';
  $('applyDates').disabled=!wish;$('applyDates').classList.toggle('ready',!!wish);
}
function bindDates(){
  const box=$('mini'),input=$('dateText');
  const typed=()=>{
    dateText=input.value;rangeFrom='';
    const o=season(),rest=dateText?FECHAS.completar(dateText,o):'';
    ghost(box,dateText,rest);
    wish=FECHAS.leer(dateText,o)||(rest?FECHAS.leer(dateText+rest,o):null);
    if(wish){const m=wish.dias[0].slice(0,7);if(m!==dateView)dateView=m}
    paintDates();
  };
  input.value=dateText;
  if(dateText)ghost(box,dateText,FECHAS.completar(dateText,season()));
  input.oninput=typed;
  input.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();if(wish)applyDates(wish)}
    else acceptGhost(e,box,typed);
  };
  box.querySelector('.wipe').onclick=()=>{input.value='';typed();input.focus()};
  $('applyDates').onclick=()=>wish&&applyDates(wish);
  $('several').onclick=()=>{ranging=true;rangeFrom='';wish=null;input.value=dateText='';ghost(box,'','');paintDates()};
  box.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{const r=FECHAS.leer(b.dataset.preset,season());r?applyDates(r):notice('Esas fechas quedan fuera de la temporada.')});
  box.querySelectorAll('[data-span]').forEach(b=>b.onclick=()=>{
    if(b.dataset.span===span){ranging=false;wish=null;rangeFrom='';input.value=dateText='';ghost(box,'','');paintDates()}
    else choosePeriod(b.dataset.span);
  });
  $('mgrid').onclick=e=>{
    const turn=e.target.closest('[data-turn]'),pick=e.target.closest('[data-pick]')?.dataset.pick;
    if(turn){dateView=moveMonth(dateView,+turn.dataset.turn);paintDates();$('mgrid').querySelector('[data-turn="'+turn.dataset.turn+'"]').focus({preventScroll:true});return}
    if(!pick)return;
    if(!ranging&&!wish)return miniOpen=false,change(pick,daySpan()),$('fold').focus({preventScroll:true});
    // Varios días: primero el de empezar y luego el de acabar
    ranging=true;input.value=dateText='';ghost(box,'','');
    const [a,b]=rangeFrom?[rangeFrom,pick].sort():[pick,pick],dias=[];
    for(let d=a;d<=b&&dias.length<400;d=shift(d,1))dias.push(d);
    wish={dias,tipo:'rango',nombre:''};rangeFrom=rangeFrom?'':pick;
    paintDates();
  };
  $('mgrid').onchange=e=>{const s=e.target.closest('[data-month]');if(s){dateView=moveMonth(s.value,-s.dataset.month);paintDates()}};
  paintDates();
}
