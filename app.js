'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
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
    original.push({id:String(id),z,e,s,c,g,j,d,h,l:source.equipos[l],v:source.equipos[v],p:(source.campos[p] || '').replace(/(\s*\(H[A-Z]?\))+$/,'')});
  }
}

const api=window.datos;
let weekReady=false,assignments=[],manual=[],people=[],scouts=[],profile={},lots=[],weekNotes=[];
const rights={verAsignaciones:'Ve quién va a cada partido',verNotas:'Lee las notas de todos',asignar:'Asigna partidos a otros',cargar:'Carga partidos',equipo:'Gestiona el equipo'};
const boss=()=>profile.rol==='responsable';
const allowed=(p,k)=>p.permisos?.[k]??(k==='verAsignaciones');
const can=k=>boss()||allowed(profile,k);
const scope=(k,values)=>boss()||!profile[k]?.length?values:values.filter(v=>profile[k].includes(v));
const myZones=()=>scope('zonas',zones);
const myAges=()=>scope('edades',ages.slice(1));
const teamName=value=>value===value.toUpperCase()?value.replace(/(?:[A-Z]\.){2,}|\p{L}+/gu,w=>w.includes('.')?w:w[0]+w.slice(1).toLowerCase()):value;
const personName=id=>people.find(p=>p.docId===id)?.nombre||'Sin ficha';
const docKey=(id,uid)=>encodeURIComponent(id)+'__'+uid;
let user=null, start=today(), page=0, filters={}, weekly=[], all=[], draft='';
const assigned = m => assignments.filter(a=>a.id===m.id);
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
const ages=['','Juvenil','Cadete','Infantil'];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const fmt=n=>n.toLocaleString('es-ES',{useGrouping:'always'});
const weeks=new Map(), dates=new Map();
let ordered,previous=-1,dispose=()=>{},camera=null;
function indexWeeks(){
  all=original.concat(manual);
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
const busy=w=>(weeks.get(w)||[]).length>=(myZones().length===zones.length&&myAges().length===3?50:1);
const opening=()=>busy(start)?start:ordered.find(w=>w>start&&busy(w))||start;

function enter(){
  resetFilters();
  start=opening(); // con parón (Navidad, Semana Santa) se abre en la siguiente semana con jornada
  if(!reduced.matches){
    const d=$('intro');
    d.showModal();
    const timer=setTimeout(()=>d.close(),2200);
    d.onkeydown=d.onclick=e=>{e.preventDefault();d.close()};
    d.onclose=()=>clearTimeout(timer);
  }
  watchWeek();
  if(location.hash)render();else go('inicio');
}
const routes=['inicio','partidos','agenda','cargar','equipo'];
const paths=['M3 10L12 3L21 10V21H15V14H9V21H3Z','M3 5H21V19H3ZM12 5V19M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0','M4 6H20V21H4ZM4 11H20M8 3V8M16 3V8','M4 16V21H20V16M12 16V3M6 9L12 3L18 9'];

paths.push('M4 20V16Q12 10 20 16V20ZM8 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0');
function change(day){
  flush();start=day;page=0;watchWeek();render();
}
function render(){
  if(!user)return;
  deferred=false;
  flush();
  dispose();
  if(location.hash==='#espana'){location.replace('#inicio');return}
  $('warnings').innerHTML=['rfef','madrid'].map(k=>{
    const f=sources[k];
    return f?.ok?'':'<p class="warn">'+(k==='rfef'?'RFEF':'Madrid')+(f?' · Falló la actualización.':' · Sin datos. Comprueba partidos.js.')+'</p> ';
  }).join('');
  if(!can('verAsignaciones'))$('warnings').insertAdjacentHTML('beforeend','<p class="warn">Solo ves tus asignaciones: puede que otro scouter ya vaya</p>');
  const tabs={inicio:'Mapa',partidos:'Partidos',agenda:'Mi agenda'};
  if(can('cargar'))tabs.cargar='Cargar';
  if(can('equipo'))tabs.equipo='Equipo';
  const hash=location.hash.slice(1);
  const route=Object.keys(tabs).includes(hash)?hash:'inicio';
  if(hash!==route)history.replaceState(null,'','#'+route);
  const pos=routes.indexOf(route);
  if(pos!==previous){
    scrollTo(0,0);page=0;camera=null;
    if(!reduced.matches && $('view').animate) $('view').animate([{opacity:0,transform:'translateX('+Math.sign(pos-previous)*24+'px)'},{opacity:1,transform:'none'}],260);
  }

  $('identity').innerHTML='<button id="exit"><span>'+esc(personName(user))+'</span>Salir</button>';
  $('exit').onclick=()=>leave('');
  $('tabs').innerHTML=Object.entries(tabs).map(([k,v])=>'<a aria-label="'+v+'" href="#'+k+'" '+(route===k?'aria-current="page"':'')+'><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="'+paths[routes.indexOf(k)]+'"/></svg><span>'+v+'</span></a>').join('');
  weekly=weeks.get(start)||[];
  const end=shift(start,6);
  const inScope=m=>fits(m,'z')&&fits(m,'e');
  const next=route==='inicio'
    ? !zones.includes(filters.z)&&!weekly.some(inScope)&&ordered.find(w=>w>start&&weeks.get(w).some(inScope))
    : !weekly.length&&ordered.find(w=>w>start);
  const short=d=>new Date(d+'T12:00:00').toLocaleDateString('es',{day:'numeric',month:'short'});
  $('week').innerHTML=pos>=3?'':'<div class="row"><div class="period"><button id="prev" aria-label="Semana anterior">‹</button><b title="'+pretty(start)+'">'+(start.slice(0,7)===end.slice(0,7)?Number(start.slice(-2)):short(start))+'–'+short(end)+'</b><button id="next" aria-label="Semana siguiente">›</button><button id="now">Hoy</button></div><div id="scope" class="row"></div></div>'+
    (next?'<p>Sin partidos esta semana. <button id="jump">Próxima con partidos · '+pretty(next)+'</button></p>':'');
  if(pos<3){
    $('prev').onclick=()=>change(shift(start,-7));
    $('now').onclick=()=>change(today());
    $('next').onclick=()=>change(shift(start,7));
    if($('jump')) $('jump').onclick=()=>change(next);
  }
  ({partidos:matches,agenda:agendaView,inicio:home,cargar:upload,equipo:team})[route]();
  previous=pos;
}
const fields={z:'Zona',e:'Edad',s:'Sexo',c:'Competición',g:'Grupo',state:'Estado'};
const states=['Libre','Asignado','Repetido','Visto'];
function fits(m,k){
  const v=filters[k];
  if(!v) return true;

  if(k==='state'){
    const a=assigned(m);
    return [!a.length,a.length>0,a.length>1,a.some(x=>x.seen)][states.indexOf(v)];
  }
  return String(m[k])===v;
}
function options(values,value){
  return values.map(v=>'<option value="'+esc(v)+'" '+(value===v?'selected':'')+'>'+esc(({M:'Masculino',F:'Femenino'})[v]||v)+'</option>').join('');
}
function matches(){
  $('view').innerHTML='<div class="grid" id="basic"></div><input aria-label="Equipo o campo" placeholder="Buscar equipo o campo" type="search" id="search" value="'+esc(filters.q)+'"><details id="panel"><summary id="active"></summary><div class="grid" id="filters"></div></details><div class="row between"><span id="count"></span><button id="clear">Borrar filtros</button></div><div id="list"></div>';
  $('clear').onclick=()=>{filters={};page=0;matches()};
  $('search').oninput=e=>{filters.q=e.target.value;page=0;results()};
  buildFilters();
  results();
}
function buildFilters(){
  const keys=Object.keys(fields);
  let pool=weekly;
  const labels=keys.map(k=>{
    const values=k==='z'?myZones():k==='state'?states:k==='e'?myAges():
      [...new Set(pool.map(m=>String(m[k])))].sort((a,b)=>a.localeCompare(b,'es',{numeric:true}));
    if(filters[k] && !values.includes(filters[k])) filters[k]='';
    pool=pool.filter(m=>fits(m,k));
    return '<label>'+fields[k]+'<select id="filter-'+k+'"><option value="">Todo</option>'+options(values,filters[k])+'</select></label>';
  });
  $('basic').innerHTML=labels.slice(0,2).join('');
  $('filters').innerHTML=labels.slice(2).join('');
  keys.forEach((key,i)=>$('filter-'+key).onchange=()=>{
    const el=$('filter-'+key);
    filters[keys[i]]=el.value;
    page=0;buildFilters();results();
    $('filter-'+key).focus({preventScroll:true});
  });
}
function results(){
  $('clear').hidden=!Object.values(filters).some(Boolean);
  $('active').textContent='Más filtros · '+Object.keys(fields).slice(2).filter(k=>filters[k]).length;
  const q=norm(filters.q||'');
  const rows=weekly.filter(m=>Object.keys(fields).every(k=>fits(m,k)) && (!q||norm([m.l,m.v,m.p].join(' ')).includes(q)));
  $('count').textContent=rows.length+' partidos';
  draw(rows,false);
}
function draw(rows,agenda){
  page=Math.max(0,Math.min(page,Math.ceil(rows.length/60)-1));
  const slice=rows.slice(page*60,page*60+60);
  const list=$('list');
  list.innerHTML=slice.length?'':agenda?'<p>En Partidos, pulsa «Voy yo» para añadir un partido.</p>':'<p>Cambia de semana o borra los filtros para encontrar partidos.</p>';
  let day='';
  for(const m of slice){
    if(day!==m.d){
      day=m.d;
      list.insertAdjacentHTML('beforeend','<h2>'+pretty(day)+'</h2>');
    }
    const a=assigned(m);
    const card=document.createElement('article');
    card.dataset.match=m.id;
    card.innerHTML='<div><b>'+esc(m.h||'Hora por confirmar')+'</b><br>'+esc(m.z)+'</div><div><h3>'+esc(teamName(m.l))+' – '+esc(teamName(m.v))+'</h3><p class="league">'+esc([m.e,m.s==='F'?'Femenino':'Masculino',m.c,m.g,'Jornada '+m.j].join(' · '))+'</p>'+esc(m.p||'Campo por confirmar')+'<p>'+(a.length>1?'<span class="warn">Repetido</span> ':'')+a.map(x=>'<span class="'+(x.seen?'seen':'tag')+'">'+esc(personName(x.who))+(x.seen?' · Visto':'')+'</span>').join(', ')+(!a.length&&can('verAsignaciones')?'Sin scouter':'')+'</p></div><div></div>';
    const controls=card.lastElementChild;
    if(agenda){
      for(const x of a.filter(x=>x.who===user)){
        const box=document.createElement('div');
        box.innerHTML='<button class="primary" aria-pressed="'+x.seen+'">'+(x.seen?'✓ ':'')+'Visto</button><details data-key="'+esc(x.docId)+'"><summary>Nota</summary><div><textarea aria-label="Nota" maxlength="4000" rows="3"></textarea><small>Escribe solo lo necesario sobre menores.</small><small role="status"></small></div></details>';
        box.querySelector('button').onclick=()=>write(api.seen(x.docId,!x.seen));
        bindNote(box.querySelector('details div'),x);
        controls.append(box);
      }
    }else{

      const choices=scouts.filter(id=>id!==user);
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
            ask('¿Quitar la asignación de '+personName(id)+' si existe? Su nota se conserva.','Quitar',()=>write(api.remove(docKey(m.id,id),false)));
          };
          select.parentElement.append(remove);
        }
      }
      if(select)update();
      button.disabled=!weekReady;
      button.onclick=()=>toggle(user);
      function toggle(person){
        const x=current(person),keep=person!==user&&!boss();

        const semana=start;
        function commit(){
          if(semana!==start)return;
          if(x){
            const latest=assignments.find(r=>r.docId===x.docId);
            if(!latest)return refresh();
            if(!x.hasNote&&!x.seen&&(latest.hasNote||latest.seen)){
              notice('El partido ha cambiado. Revisa las notas antes de quitarlo.');
              return refresh();
            }
            const entry=pending.get(x.docId);
            if(entry)send(x.docId,entry);
            write(api.remove(x.docId,!keep&&(latest.hasNote||!!entry)),()=>pending.delete(x.docId));
          }else write(api.assign(docKey(m.id,person),{partido:m.id,uid:person,semana,visto:false}));
        }
        if(x&&keep)ask('Se quitará la asignación de '+personName(person)+'. Su nota se conserva.','Quitar',commit);
        else if(x&&(x.hasNote||pending.has(x.docId)||x.seen))ask('Se perderán las notas y el estado de esta asignación.','Quitar',commit);
        else if(!x && a.length) ask('Ya va '+a.map(item=>personName(item.who)).join(', ')+'. Se marcará como repetido.','Asignar igualmente',commit);
        else commit();
      };
    }
    list.append(card);
  }
  if(rows.length>60){
    const pager=document.createElement('p');
    pager.className='row';
    pager.innerHTML='<button>Anterior</button> Página '+(page+1)+' de '+Math.ceil(rows.length/60)+' <button>Siguiente</button>';
    pager.firstChild.disabled=!page;
    pager.lastChild.disabled=(page+1)*60>=rows.length;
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
  $('view').innerHTML='<h2>Mi agenda</h2><div id="list"></div>';
  draw(rows.filter(m=>assigned(m).some(a=>a.who===user)),true);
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
    item.innerHTML='<h3>'+esc(personName(x.who))+' · '+esc(teamName(m.l))+' – '+esc(teamName(m.v))+'</h3>'+esc(pretty(m.d)+' '+m.h)+(x.seen?' · Visto':'')+(x.notes?'<p class="note">'+esc(x.notes)+'</p>':'');
    if(boss()&&x.docId){
      const b=document.createElement('button');
      b.textContent=x.seen?'Desmarcar visto':'Visto';
      b.onclick=()=>write(api.seen(x.docId,!x.seen));
      item.append(b);
    }
    section.append(item);
  }
  if(!section.querySelector('section'))section.insertAdjacentHTML('beforeend','<p>Prueba otra semana para ver actividad del equipo.</p>');
  $('view').append(section);
}
function home(){
  const z=filters.z||'',age=filters.e||'';
  const selected=zones.includes(z);
  $('scope').innerHTML='<select id="zone" aria-label="Zona"><option value="">Zona: todas</option>'+options(myZones(),z)+'</select><select id="age" aria-label="Edad"><option value="">Edad: todas</option>'+options(myAges(),age)+'</select>';
  const choose=value=>{filters={z:value,e:age};render()};
  $('zone').onchange=e=>choose(e.target.value);
  $('age').onchange=e=>{filters={z,e:e.target.value};render()};
  const eligible=m=>fits(m,'z')&&fits(m,'e');
  const rows=weekly.filter(eligible);
  const total=rows.length;
  const taken=rows.filter(m=>assigned(m).length);
  const ranking=myZones().map(name=>[name,rows.filter(m=>m.z===name).length]).sort((a,b)=>b[1]-a[1]);
  const days=Array.from({length:7},(_,i)=>{
    const date=shift(start,i);
    return rows.filter(m=>m.d===date).length;
  });
  const unit=Math.max(1,Math.ceil(total/90));
  const bar=n=>'<div class="track"><i style="width:'+n+'%"></i></div>';
  const line=(name,n)=>'<div class="row between">'+name+'<b>'+fmt(n)+'</b></div>';
  const panel=(name,body,i)=>'<section style="animation-delay:'+i*65+'ms"><h2>'+name+'</h2>'+body+'</section>';
  const next=selected&&!total&&ordered.find(w=>w>start&&weeks.get(w).some(eligible));
  $('view').innerHTML=
    '<div id="map"><canvas></canvas><div id="pins"></div><div id="tip" hidden></div>'+(selected?'<button id="back">Volver a España</button>':'')+'</div>'+
    (selected&&!total?'<div class="row">'+('Sin partidos cargados esta semana '+(next?'<button id="later">Próxima semana con partidos · '+pretty(next)+'</button>':'Sin próximas fechas cargadas'))+'</div>':'')+
    '<small>'+(selected?'':'Elige una zona para acercarte. ')+'Cada bloque es un campo o club. Su posición dentro de la zona es orientativa.</small>'+
    '<div class="headline"><strong id="total">'+fmt(total)+'</strong> partidos · '+fmt(taken.length)+' con scouter · '+fmt(total-taken.length)+' sin scouter</div>'+
    (!total?'<p>Cambia de semana o de filtro para ver partidos.</p>':'')+
    '<details><summary>Más datos</summary><div class="grid stats">'+
    panel('Cobertura','<strong>'+fmt(taken.length)+' / '+fmt(total)+'</strong><p>Con scouter</p>'+bar(100*taken.length/(total||1)),0)+
    panel('Por día','<div class="days">'+days.map((n,i)=>'<div>'+fmt(n)+'<i style="height:'+80*n/Math.max(1,...days)+'px"></i>'+'LMXJVSD'[i]+'</div>').join('')+'</div>',1)+
    panel('Por edad',myAges().map(a=>{
      const n=rows.filter(m=>m.e===a).length;
      return line(a,n)+'<div class="dots">'+ '<i></i>'.repeat(Math.ceil(n/unit))+'</div>';
    }).join('')+'<small>1 punto ≈ '+unit+(unit===1?' partido':' partidos')+'</small>',2)+
    panel('Seguimiento',line('Asignados',taken.length)+line('Vistos',taken.filter(m=>assigned(m).some(a=>a.seen)).length)+line('Repetidos',taken.filter(m=>assigned(m).length>1).length)+line('Sin scouter',total-taken.length),3)+
    panel('Zonas con más partidos',ranking.slice(0,6).filter(r=>r[1]).map(([name,n])=>line(name,n)+bar(100*n/ranking[0][1])).join('')||'Sin partidos',4)+
    '</div><details><summary>De dónde salen los partidos</summary>'+
    ['rfef','madrid'].map(k=>'<p>'+(k==='rfef'?'RFEF · Fecha de jornada, sin hora ni campo':'Madrid · Todas las categorías')+' · Última actualización '+esc(sources[k]?.actualizado||'sin datos')+'</p>').join('')+
    table(['Zona','División de Honor Juvenil','Resto de juvenil, cadete e infantil'],myZones().map(z=>{
      const n=manual.filter(m=>m.z===z&&myAges().includes(m.e)).length;
      return [codes[zones.indexOf(z)]+' · '+z,'Automático',z==='Madrid'?'Automático':n?'Cargado a mano ('+n+')':'Falta cargar'];
    }))+'</details></details>';
  if(selected) $('back').onclick=()=>choose('');
  if(next) $('later').onclick=()=>change(next);
  const number=$('total'), begin=performance.now();
  function count(t){
    if(!number.isConnected)return;
    const f=Math.max(0,Math.min(1,(t-begin)/380));
    number.textContent=fmt(Math.round(total*(1-(1-f)**3)));
    if(f<1)requestAnimationFrame(count);
  }
  if(!reduced.matches)requestAnimationFrame(count);
  dispose=drawMap(selected?z:'',rows,ranking,choose,q=>{filters={z,e:age,q};go('partidos')});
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
    e=['Juvenil','Cadete','Infantil'].find(name=>norm(name)===norm(e));
    if(!e) return fail('Edad debe ser juvenil, cadete o infantil.');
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
    <h2>Cargar partidos</h2>
    <p>Actualización prevista para la beta<br>Miércoles por la noche se recogen los partidos.<br>Jueves por la mañana están listos.</p>
    <p>Pega desde Excel o Google Sheets, con o sin cabecera. Usa tabuladores, punto y coma o comas.</p>
    <p>${columns.join(' · ')}</p>
    <p>Sexo M o F · Fecha DD/MM/AAAA · Hora HH:MM. Hora y campo pueden quedar vacíos.</p>
    <div class="row"><button id="copy">Copiar plantilla</button><span id="status" role="status"></span></div>
    <div class="grid"><label>Archivo CSV<input type="file" id="file" accept=".csv"></label>
    <label>Filas de partidos<textarea id="paste" rows="5"></textarea></label></div>
    <div id="preview"></div>
    <p class="row"><button class="primary" id="importRows">Importar filas válidas</button>
    <button id="remove">Borrar los cargados a mano</button></p>`;
  const paste=$('paste'), status=$('status'), submit=$('importRows');
  paste.value=draft;
  let valid=[],sending=false;

  function preview(){
    draft=paste.value;
    const result=parseRows(draft,all);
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
    try{const contents=await file.text();if(paste.isConnected){paste.value=contents;preview()}}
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
  $('remove').onclick=()=>ask('Se borrarán TODOS los partidos manuales de España, también los de otras zonas y edades. Las asignaciones y notas seguirán guardadas sin partido visible.','Borrar',()=>write(api.clear(lots)));
  preview();
}
window.onhashchange=()=>{page=0;render()};

let generation=0,revision=0,subscriptions=[],weekSubscriptions=[],deferred=false;
const pending=new Map();
const notice=msg=>$('notice').textContent=msg;
function refresh(force=false){
  if(!user)return;
  if(!force&&$('search')&&document.activeElement===$('search')){
    weekly=weeks.get(start)||[];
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
  scrollTo(left,top);
}
document.addEventListener('focusout',()=>setTimeout(()=>{if(deferred)refresh()},0));
async function write(operation,done=()=>{}){
  const token=generation;
  try{await operation;if(token===generation)done()}
  catch{
    if(token!==generation)return;
    notice('No se ha guardado. Revisa la conexión y los permisos.');
    refresh();
  }
}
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
    notice('No se ha guardado una nota. Vuelve a editarla para reintentar.');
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
  box.lastElementChild.textContent=item?(item.failed?'No se ha guardado':'Guardando…'):x.hasNote?'Guardado':'';
  if(field.readOnly)return;
  field.oninput=()=>{
    clearTimeout(pending.get(id)?.timer);
    const entry={data:{partido:x.id,uid:user,semana:start,texto:field.value}};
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
  let records,notes;
  function merge(){
    if(token!==revision||!records||!notes)return;
    weekReady=true;
    weekNotes=[...notes.values()];
    assignments=records.map(r=>({
      id:r.partido,who:r.uid,docId:r.docId,seen:r.visto,
      hasNote:notes.has(r.docId),notes:notes.get(r.docId)?.texto??''
    }));
    refresh();
  }
  const fail=()=>{if(token===revision)notice('No se pudo actualizar la semana. Comprueba tus permisos o cambia de semana.')};
  weekSubscriptions.push(
    api.week('asignaciones',start,can('verAsignaciones')?null:user,rows=>{records=rows;merge()},fail),
    api.week('notas',start,can('verNotas')?null:user,rows=>{notes=new Map(rows.map(n=>[n.docId,n]));merge()},fail)
  );
}
function clearScreen(){
  flush();generation++;revision++;
  [...subscriptions,...weekSubscriptions].forEach(stop=>stop());
  subscriptions=[];weekSubscriptions=[];
  dispose();dispose=()=>{};camera=null;previous=-1;
  pending.clear();user=null;profile={};deferred=false;draft='';
  assignments=[];weekNotes=[];weekly=[];people=[];scouts=[];manual=[];lots=[];
  filters={};start=today();indexWeeks();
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
  const token=generation;
  $('view').innerHTML='<form id="access"><h1>'+(temporary?'Cambia tu contraseña':'Captación Nacional')+'</h1>'+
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
  let stopStaff=()=>{};
  const fail=()=>{if(token===generation)leave(noAccess)};
  subscriptions.push(api.mine(uid,p=>{
    if(token!==generation)return;
    if(!p?.activo)return leave(noAccess);
    if(user&&p.temporal)return session(uid);
    if(p.temporal){if(!$('repeat'))access(true);return}
    if(user&&JSON.stringify(profile)===JSON.stringify(p))return;
    const first=!user;
    profile=p;user=uid;people=[{...p,docId:uid}];scouts=[uid];
    indexWeeks();notice('');
    $('privacy').textContent='Beta · Las notas las leen su autor, los responsables y quienes tengan permiso.';
    if(first)enter();
    else{
      if(!myZones().includes(filters.z))filters.z='';
      if(!myAges().includes(filters.e))filters.e='';
      const mine=assignments.filter(x=>x.who===uid);
      const noteId=document.activeElement.dataset?.note;
      const noteIndex=(weeks.get(start)||[]).filter(m=>mine.some(x=>x.id===m.id))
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
    if(!first)return;
    subscriptions.push(()=>stopStaff(),api.watch('lotes',rows=>{
      if(token!==generation)return;
      lots=rows.map(r=>r.docId);
      manual=rows.flatMap(r=>r.filas).filter(m=>m&&zones.includes(m.z)&&
        typeof m.d==='string'&&/^\d{4}-\d\d-\d\d$/.test(m.d)&&shift(m.d,0)===m.d&&
        [...'eschgjlvp'].every(k=>typeof m[k]==='string'))
        .map(m=>({...m,id:'manual:'+key(m)}));
      indexWeeks();refresh();
    },fail));
  },fail));
}

function team(){
  $('view').innerHTML='<h2>Equipo</h2><button class="primary" id="add">Añadir persona</button>';
  $('add').onclick=()=>editPerson();
  for(const p of people){
    const row=document.createElement('div');
    row.className='member';
    const chief=p.rol==='responsable',editable=boss()||(!chief&&p.docId!==user);
    const summary=chief?'Lo ve y lo hace todo':[p.zonas.join(', ')||'Toda España',p.edades?.join(', ')||'Todas las edades',...Object.keys(rights).filter(k=>allowed(p,k)).map(k=>rights[k])].join(' · ');
    row.innerHTML='<b>'+esc(p.nombre)+'</b> · '+esc(p.rol)+(p.activo?'':' · Sin acceso')+'<p>'+esc(p.correo)+'<br>'+esc(summary)+'</p>'+
      (editable?'<div class="row"><button>Editar</button>'+(p.docId===user?'':'<button>'+(p.activo?'Desactivar':'Activar')+'</button>')+'</div>':'');
    const [edit,toggle]=row.querySelectorAll('button');
    if(edit)edit.onclick=()=>editPerson(p);
    if(toggle)toggle.onclick=()=>{
      const save=()=>write(api.edit(p.docId,{activo:!p.activo}));
      if(chief&&p.activo)ask('¿Desactivar a '+p.nombre+' como responsable?','Desactivar',save);
      else save();
    };
    $('view').append(row);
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
