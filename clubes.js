// Buscador de clubes: cada club con todos sus equipos por categoría y el calendario entero de cada uno.
// --- Qué equipos son del mismo club ---
// Dentro de cada comunidad manda el escudo de la federación. Los nombres de División de Honor y
// Liga Nacional, que vienen escritos de otra forma, se unen por el nombre.
const clubStop=new Set('cd cf ud sd ad ce cp cde sad fc club de del la el los las futbol football y i ef efb emf edm ed eud ucd cda adc aad fb cdf ue ac ca ea uesc kf ke kke ft fk scd ssd sdc cdb cfb'.split(' '));
const clubLegal=new Set('cd cf ud sd ad ce cp cde fc ef efb emf edm ed eud ucd cda adc fb cdf ue ac ca ea uesc kf ke fk'.split(' '));
const clubAlias={
  'R.C. Celta de Vigo':'R.C. CELTA','R.C. Deportivo de La Coruña':'R.C. DEPORTIVO','Real Racing Club de Santander':'REAL RACING CLUB SAD',
  'Club Atlético Osasuna':'C.A. Osasuna','C.D. Filial de Fund. C.A. Osasuna':'C.A. Osasuna','C.D. Filial de Fund. de C.A. Osasuna':'C.A. Osasuna',
  'R.C.D. Mallorca':'R C D MALLORCA SAD','Alavés':'DEPORTIVO ALAVES','Athletic Bilbao':'ATHLETIC','Antiguoko Kirol Elkartea':'ANTIGUOKO K.E.',
  'Danok Bat':'Danok Bat Club de Fica','EF MAREO':'EF MAREO Logroño','Espanyol':'R.C.D. Espanyol de Barcelona','UE Olot':'FUNDACIO UNIÓ ESPORTIVA OLOT',
  'C.F. ALHENDÍN BALOMPIÉ':'C.F. FUTBOL TOURS C.F. ALHENDIN BALOMPIÉ INMOBILIARIA MARACENA','CF Alhendin Balompié':'C.F. FUTBOL TOURS C.F. ALHENDIN BALOMPIÉ INMOBILIARIA MARACENA',
  'CLUB SPORTING ATLETICO DE CEUTA':'Sporting Atlético','Recreativo':'R.C.R. HUELVA, S.A.D.','Dos Hermanas CF':'DOS HERMANAS CLUB DE FÚTBOL 1971',
  'CD Arucas CF-98':'ARUCAS C.F.','C.D. Union Sur Yaiza Montaña - La Cinta':'UNION SUR YAIZA, C.D.','MONZÓN FÚTBOL BASE - AT. Gigamontrans':'MONZÓN FÚTBOL BASE-AT. AHP Guarvi'
};
function clubWords(name){
  const s=norm(name).replace(/\s*["'“”´`]\s*[a-z0-9]{0,2}\s*["'“”´`]?\s*$/,' ').replace(/\bat[ºo]?\.|\batº|\batco\b\.?|\batl\b\.?/g,' atletico ')
    .replace(/\bunion? (deportiva|esportiva)\b/g,'ud').replace(/\bunio esportiva\b/g,'ue').replace(/\b([a-z])\.(?=[a-z]\b)/g,'$1').replace(/\b([a-z])\. (?=[a-z]\.)/g,'$1')
    .replace(/[^a-z0-9]+/g,' ').trim().replace(/(\S) [a-z]$/,'$1')
    .replace(/\bclub deportivo\b/g,'cd').replace(/\breal club\b/g,'real').replace(/\brcd?\b/g,'real').replace(/\batletic\b/g,'atletico');
  const every=s.split(' '),core=[...new Set(every.filter(w=>w.length>1&&!clubStop.has(w)))].sort(),words=core.length?core:every;
  return {key:words.join(' '),core:new Set(words),legal:new Set(every.filter(w=>clubLegal.has(w)))};
}
function groupClubs(list){
  const groups=[],byKey=new Map(),byName=new Map();
  const within=(a,b)=>[...a].every(x=>b.has(x)),sameKind=(a,b)=>within(a,b)||within(b,a);
  const put=(map,k,g)=>{const l=map.get(k);if(!l)map.set(k,[g]);else if(!l.includes(g))l.push(g)};
  const index=(z,key,g)=>{put(byKey,z+'|'+key,g);put(byName,key,g)};
  for(const t of list)Object.assign(t,clubWords(clubAlias[t.n]||t.n));
  const byLogo=new Map(),rest=[];
  for(const t of list)t.logo?put(byLogo,t.z+'|'+t.logo,t):rest.push(t);
  for(const same of byLogo.values()){
    const parts=[];
    for(const t of same){
      const near=parts.filter(p=>p.some(x=>[...t.core].some(w=>x.core.has(w))));
      for(const p of near)parts.splice(parts.indexOf(p),1);
      parts.push([t,...near.flat()]);
    }
    // tres nombres que no se parecen en nada: es un escudo repetido por error, no un club
    for(const p of parts.length>2?parts:[same]){
      const legal=new Set(p.flatMap(t=>[...t.legal])),z=p[0].z;
      let g=p.flatMap(t=>byKey.get(z+'|'+t.key)||[]).find(x=>sameKind(x.legal,legal));
      if(g)g.teams.push(...p);else groups.push(g={z,teams:p,legal});
      p.forEach(t=>index(z,t.key,g));
    }
  }
  // Sin escudo de federación: su comunidad es donde juega de local
  const homes=new Map(),placed=new Map();
  for(const t of rest)if(t.home&&!(homes.get(t.n)?.home>=t.home))homes.set(t.n,t);
  for(const t of rest){
    let g=placed.get(t.n);
    if(!g){
      const z=(homes.get(t.n)||t).z,near=byKey.get(z+'|'+t.key)||[],every=(byName.get(t.key)||[]).filter(x=>sameKind(x.legal,t.legal)),far=clubAlias[t.n]&&every.length>1?every.filter(x=>x.z==='Ceuta'):every;
      g=near.find(x=>sameKind(x.legal,t.legal))||near[0]||(far.length===1&&(t.national||clubAlias[t.n]||[z,far[0].z].some(x=>x==='Ceuta'||x==='Melilla'))?far[0]:null); // Ceuta y Melilla juegan contra andaluces
      if(!g)groups.push(g={z,teams:[],legal:t.legal});
      index(z,t.key,g);placed.set(t.n,g);
    }
    g.teams.push(t);
  }
  return groups;
}
const letterEnd=/\s*["'“”´`]\s*([A-Za-z0-9]{0,2})\s*["'“”´`]?\s*$/;
const teamLetter=n=>((n.match(letterEnd)||n.match(/\S{2,}\s([A-Z])$/)||[])[1]||'').toUpperCase();
const teamBase=n=>n.replace(letterEnd,'').replace(/(\S{2,})\s[A-Z]$/,'$1').replace(/[\s,]+$/,'');
// Con patrocinadores detrás («E.F. Arnedo Calzados…», «E.F. Arnedo Garrido…»), el club es lo que tienen en común
function commonName(bases){
  const lists=bases.map(b=>b.split(' '));let n=0;
  while(lists.every(l=>l[n]&&norm(l[n])===norm(lists[0][n])))n++;
  const text=lists[0].slice(0,n).join(' ').replace(/[\s\-–,]+$/,'');
  return !/\s(de|del|la|las|los|el|y)$/i.test(text)&&[...clubWords(text).core].some(w=>w.length>3&&!clubStop.has(w)&&!clubLegal.has(w))?text:'';
}
let clubCache=null;
function clubIndex(){
  const logos=[...zoneCrests.values()].reduce((n,m)=>n+m.size,0);
  if(clubCache&&clubCache.all===all&&clubCache.user===user&&clubCache.logos===logos)return clubCache;
  const names=new Map(),list=[];
  for(const rows of weeks.values())for(const m of rows){
    let z=names.get(m.z);
    if(!z)names.set(m.z,z=new Map());
    for(let i=0;i<2;i++){
      const n=i?m.v:m.l;
      let t=z.get(n);
      if(!t){z.set(n,t={z:m.z,n,home:0,away:0,squads:new Map(),last:null,national:true});if(!/no asignado|^descans/i.test(n))list.push(t)}
      i?t.away++:t.home++;
      if(t.last!==m.c||t.lastAge!==m.e){
        t.last=m.c;t.lastAge=m.e;t.squads.set([m.e,m.s,m.c].join('|'),m);
        if(!/^(División de Honor|Liga Nacional) Juvenil/.test(m.c))t.national=false;
      }
    }
  }
  for(const t of list){
    const i=t.z==='Madrid'?crests.madrid[t.n]:undefined,url=zoneCrests.get(t.z)?.get(t.n)||'';
    t.logo=crests.honor[t.n]?'':i!==undefined?'M'+i:/^http/.test(url)?url:'';
  }
  const clubs=groupClubs(list).map(g=>{
    const bases=new Map(),ages=new Set(),squad=new Set();let top=99;
    for(const t of g.teams){
      const b=teamBase(t.n);bases.set(b,(bases.get(b)||0)+t.squads.size);
      for(const [k,m] of t.squads){squad.add(k+'|'+t.n);ages.add(m.e);top=Math.min(top,level(m))}
    }
    const known=g.teams.find(t=>crests.honor[t.n]);
    const shared=!known&&bases.size>2?commonName([...bases.keys()]):'';
    const name=teamName(known?known.n:shared||[...bases].sort((a,b)=>b[1]-a[1]||a[0].length-b[0].length)[0][0]);
    const pic=[known,...g.teams].find(t=>t&&crest(t.n,t.z));
    const plain=norm(name).replace(/\b([a-z])\.\s?(?=[a-z]\.)/g,'$1').replace(/[^a-z0-9]+/g,' ').trim();
    const own=new Map();
    for(const t of g.teams){if(!own.has(t.z))own.set(t.z,new Set());own.get(t.z).add(t.n)}
    return {id:g.z+'|'+name,z:g.z,name,plain,bare:plain.replace(/^((real|club|de|cd|cf|ud|sd|ad|rc|rcd|fc|ce|cp|cda|ef|ue) )+/,''),squads:squad.size,top,ages,own,pic:pic?crest(pic.n,pic.z):'',text:' '+norm([name,...bases.keys(),g.z].join(' ')).replace(/[^a-z0-9]+/g,' ')};
  });
  const ids=new Map();
  for(const c of clubs){while(ids.has(c.id))c.id+='·';ids.set(c.id,c)}
  return clubCache={all,user,logos,clubs,ids};
}
// --- Buscar ---
let clubId='',clubPick='',clubMonth='',clubTab='calendar',clubPast=false,clubFrom='partidos',clubWeeks=[],clubHits=[],clubAt=0;
const recentKey=()=>'clubes:'+user;
const recentClubs=()=>{try{return JSON.parse(localStorage.getItem(recentKey()))||[]}catch{return []}};
function searchClubs(q){
  const {clubs,ids}=clubIndex(),words=norm(q).replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(Boolean);
  if(!words.length){
    const recents=recentClubs().map(id=>ids.get(id)).filter(Boolean),here=clubs.filter(c=>!recents.includes(c)&&(!filters.z||c.z===filters.z));
    return [...recents,...here.sort((a,b)=>a.top-b.top||b.squads-a.squads).slice(0,12)];
  }
  // Primero el que empieza así (sin contar «Real», «Club», «C.D.»…) y, entre iguales, el de más categoría
  const start=words.join(' '),near=c=>c.plain.startsWith(start)||c.bare.startsWith(start)?0:words.every(w=>(' '+c.plain).includes(' '+w))?1.6:words.every(w=>c.text.includes(' '+w))?3.4:6;
  return clubs.filter(c=>words.every(w=>c.text.includes(w))).map(c=>[c,near(c)+c.top*.6-Math.min(c.squads,24)*.03-(filters.z===c.z?1:0)]).sort((a,b)=>a[1]-b[1]).slice(0,40).map(x=>x[0]);
}
const agesOf=c=>ages.slice(1).filter(e=>c.ages.has(e));
function clubButton(){
  const c=location.hash==='#club'&&clubId?clubIndex().ids.get(clubId):null;
  return '<button id="findClub" aria-haspopup="dialog" aria-expanded="'+!$('clubBox').hidden+'" aria-controls="clubBox">'+(c?.pic||lens())+'<span>'+(c?'Cambiar club':'Buscar club')+'</span></button>';
}
function showClubs(on){
  const box=$('clubBox');
  if(box.hidden===!on)return;
  if(on){showMini(false);showAccount(false)}
  box.hidden=!on;$('findClub')?.setAttribute('aria-expanded',on);
  if(!on){box.replaceChildren();return}
  box.innerHTML='<div class="sheet">'+askBox('clubText',lens(),'¿Qué club buscas?','Buscar un club')+
    '<div id="clubList" role="listbox" aria-label="Clubes"></div></div><p class="foot"><span role="status"></span></p>';
  const input=$('clubText');
  input.setAttribute('role','combobox');input.setAttribute('aria-expanded',true);input.setAttribute('aria-controls','clubList');
  const paint=()=>{
    const q=input.value;
    clubHits=searchClubs(q);clubAt=0;
    const first=clubHits[0]?.name||'',rest=q&&norm(first).startsWith(norm(q))&&norm(first).length===first.length?first.slice(q.length):'';
    ghost(box,q,rest);
    const recents=q?0:recentClubs().filter(id=>clubIndex().ids.has(id)).length;
    $('clubList').innerHTML=clubHits.map((c,i)=>(!q&&recents&&i===0?'<h4>Últimos que has mirado</h4>':!q&&i===recents?'<h4>'+(filters.z?'Clubes de '+esc(filters.z):'Clubes de División de Honor')+'</h4>':'')+
      '<button type="button" role="option" id="club-'+i+'" aria-selected="'+(i===0&&!!q)+'" data-club="'+esc(c.id)+'"><span class="shield">'+c.pic+'</span><span><b>'+esc(c.name)+'</b><small>'+esc(c.z)+' · '+c.squads+(c.squads===1?' equipo':' equipos')+'</small></span><span class="marks">'+agesOf(c).map(e=>'<i class="'+tone({e,c:''})+'" title="'+e+'"></i>').join('')+'</span></button>').join('');
    box.querySelector('[role=status]').textContent=clubHits.length?q?(clubHits.length===40?'Más de 40 clubes: sigue escribiendo.':clubHits.length+(clubHits.length===1?' club':' clubes')):'Escribe el nombre de un club o de su pueblo.':'No hay ningún club con ese nombre en tus zonas.';
    $('clubList').scrollTop=0;
  };
  input.oninput=paint;
  input.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();if(clubHits[clubAt])openClub(clubHits[clubAt].id)}
    else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();clubAt=Math.max(0,Math.min(clubHits.length-1,clubAt+(e.key==='ArrowDown'?1:-1)));
      $('clubList').querySelectorAll('[role=option]').forEach((b,i)=>b.setAttribute('aria-selected',i===clubAt));
      $('club-'+clubAt)?.scrollIntoView({block:'nearest'});input.setAttribute('aria-activedescendant','club-'+clubAt);
    }else acceptGhost(e,box,paint);
  };
  box.querySelector('.wipe').onclick=()=>{input.value='';input.focus();paint()};
  $('clubList').onclick=e=>{const b=e.target.closest('[data-club]');if(b)openClub(b.dataset.club)};
  paint();placeClubs();popIn(box);input.focus({preventScroll:true});
}
function placeClubs(){ // justo debajo de su botón
  const b=$('findClub')?.getBoundingClientRect(),page=document.body.getBoundingClientRect(),box=$('clubBox');
  if(!b)return;
  const pad=parseFloat(getComputedStyle($('week')).paddingLeft);
  box.style.top=b.bottom-page.top+9+'px';
  box.style.left=Math.max(pad,Math.min(b.left-page.left,page.width-pad-box.offsetWidth))+'px';
  $('clubList').style.maxHeight=Math.max(190,Math.min(430,(window.visualViewport?.height||innerHeight)-b.bottom-125))+'px'; // con el teclado abierto cabe menos
}
for(const x of [window,window.visualViewport])x?.addEventListener('resize',()=>{if(!$('clubBox').hidden)placeClubs()});
function openClub(id){
  if(!clubIndex().ids.has(id))return;
  if(location.hash!=='#club')clubFrom=location.hash.slice(1)||'partidos';
  clubId=id;clubPick='';clubMonth='';clubPast=false;page=0;
  try{localStorage.setItem(recentKey(),JSON.stringify([id,...recentClubs().filter(x=>x!==id)].slice(0,5)))}catch{}
  showClubs(false);
  if(location.hash==='#club'){scrollTo(0,0);render()}else location.hash='#club';
}
// --- La página del club ---
const clubMatches=c=>{
  const list=[];
  for(const rows of weeks.values())for(const m of rows){const own=c.own.get(m.z);if(own&&(own.has(m.l)||own.has(m.v)))list.push(m)}
  return list.sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:(a.h||'99')<(b.h||'99')?-1:1);
};
const bornIn=e=>{ // años de nacimiento de cada categoría esta temporada
  const [y,m]=localDate(new Date()).split('-').map(Number),s=m>=7?y:y-1,[old,n]=({Juvenil:[18,3],Cadete:[15,2],Infantil:[13,2],Alevín:[11,2]})[e]||[0,0];
  const years=Array.from({length:n},(_,i)=>s-old+i);
  return n?'Nacidos en '+years.slice(0,-1).join(', ')+' y '+years.at(-1):'';
};
let clubShown=null;
function clubTeams(c){
  if(clubShown?.club===c)return clubShown;
  const rows=clubMatches(c),teams=new Map(),sides=new Map();
  for(const m of rows){
    const own=c.own.get(m.z),mine=[];
    for(const n of [m.l,m.v]){
      if(!own.has(n))continue;
      const k=[m.e,m.s,m.c,n].join('|');
      let t=teams.get(k);
      if(!t)teams.set(k,t={key:k,e:m.e,s:m.s,c:m.c,n,z:m.z,rank:rank(m),tone:tone(m),groups:new Set(),rows:[]});
      if(m.g)t.groups.add(m.g);
      t.rows.push(m);mine.push(t);
    }
    sides.set(m.id,mine);
  }
  const list=[...teams.values()].sort((a,b)=>a.rank-b.rank||a.n.localeCompare(b.n,'es',{numeric:true}));
  const bases=new Set(list.map(t=>norm(teamBase(t.n))));
  for(const t of list){
    const letter=teamLetter(t.n);
    t.label=t.e+(t.s==='F'?' femenino':'')+(letter?' '+letter:'');
    t.extra=bases.size>1&&clubWords(teamBase(t.n)).key!==clubWords(c.name).key?teamName(teamBase(t.n)):''; // solo si dice algo más: patrocinador, sede…
  }
  return clubShown={club:c,rows,teams:list,sides};
}
const wantedWeeks=()=>location.hash==='#club'&&clubId?clubWeeks:periodWeeks();
function clubReady(){ // antes de pintar: qué semanas hacen falta para saber quién va
  const c=clubIndex().ids.get(clubId);
  if(!c)return false;
  clubWeeks=[...new Set(clubTeams(c).rows.map(m=>monday(m.d)))].sort();
  return true;
}
function clubBar(){
  $('week').innerHTML='<div class="when"><button id="clubBack">'+icon('M15 5L8 12L15 19')+'<b>Volver</b></button>'+clubButton()+'</div>';
  $('clubBack').onclick=()=>go(clubFrom);
}
function clubView(){
  const c=clubIndex().ids.get(clubId),{rows:every,teams,sides}=clubTeams(c),now=localDate(new Date());
  if(clubPick&&!teams.some(t=>t.key===clubPick||t.e===clubPick))clubPick='';
  const mine=t=>!clubPick||t.key===clubPick||t.e===clubPick;
  const rows=clubPick?every.filter(m=>sides.get(m.id).some(mine)):every;
  const left=every.filter(m=>m.d>=now).length,chosen=teams.find(t=>t.key===clubPick);
  const taken=every.filter(m=>assigned(m).length).length;
  const months=groupBy(rows,m=>m.d.slice(0,7));
  if(!months.has(clubMonth))clubMonth=[...months.keys()].find(k=>months.get(k).some(m=>m.d>=now))||[...months.keys()].at(-1)||now.slice(0,7);
  const shield=t=>{const next=t.rows.find(m=>m.d>=now),n=t.rows.filter(m=>m.d>=now).length,rival=next&&(next.l===t.n?next.v:next.l);
    return '<button class="squad '+t.tone+'" data-squad="'+esc(t.key)+'" aria-pressed="'+(clubPick===t.key)+'"><b>'+esc(t.label)+'</b><span class="badge">'+esc(t.c)+'</span>'+(t.extra?'<small>'+esc(t.extra)+'</small>':'')+
      '<small>'+(t.groups.size===1?esc([...t.groups][0])+' · ':'')+(n?fmt(n)+' por jugar':fmt(t.rows.length)+(t.rows.length===1?' jugado':' jugados'))+'</small>'+(next?'<small class="next">'+esc(short(next.d))+' · '+crest(rival,t.z)+esc(teamName(rival))+'</small>':'')+'</button>'};
  const groups=ages.slice(1).map(e=>[e,teams.filter(t=>t.e===e)]).filter(x=>x[1].length);
  const title=chosen?chosen.label+' · '+chosen.c:clubPick?clubPick+' · todos sus equipos':'Todo el club';
  const cal=clubTab==='calendar',list=cal?months.get(clubMonth)||[]:rows;
  const cell=(d,weekend)=>{
    const day=d.startsWith(clubMonth)?list.filter(m=>m.d===d):[],top=weekend?6:2;
    return {count:day.length,hot:day.some(m=>assigned(m).length),label:day.length+(day.length===1?' partido':' partidos'),html:cal?day.slice(0,top).map(m=>{
      const t=sides.get(m.id).find(mine)||sides.get(m.id)[0],home=m.l===t.n;
      if(!weekend)return '<button class="game mark '+tone(m)+'" data-go="'+esc(m.id)+'" aria-label="'+esc(t.label+' · '+(m.h||'Sin hora')+' · '+teamName(home?m.v:m.l))+'">'+(crest(home?m.v:m.l,m.z)||icon(paths[1]))+'<small>'+esc(m.h||'Sin hora')+'</small></button>';
      return '<button class="game slim '+tone(m)+'" data-go="'+esc(m.id)+'"><small>'+esc([m.h||'Sin hora',chosen?'':t.label,home?'Casa':'Fuera'].filter(Boolean).join(' · '))+'</small>'+teamTag(home?m.v:m.l,m.z)+(assigned(m).length?'<em>Con scouter</em>':'')+'</button>';
    }).join('')+(day.length>top?'<button class="more" data-day="'+d+'">'+(day.length-top)+' más</button>':''):''};
  };
  picked='';
  $('view').innerHTML='<section class="clubHead"><span class="shield">'+c.pic+'</span><div><h2>'+esc(c.name)+'</h2><p>'+esc(c.z)+' · '+fmt(teams.length)+(teams.length===1?' equipo':' equipos')+' · '+fmt(left)+' partidos por jugar'+(taken?' · '+fmt(taken)+' con scouter':'')+'</p></div></section>'+
    '<div class="club"><div class="squads"><button class="whole" data-squad="" aria-pressed="'+!clubPick+'"><b>Todo el club</b><small>'+fmt(every.length)+' partidos</small></button>'+
    groups.map(([e,own])=>'<section><button class="squadAge '+own[0].tone.split(' ')[0]+'" data-squad="'+e+'" aria-pressed="'+(clubPick===e)+'"><b>'+e+'</b><small>'+bornIn(e)+'</small></button><div>'+own.map(shield).join('')+'</div></section>').join('')+'</div>'+
    '<div id="clubCal"><div class="row between"><h3>'+esc(title)+'<small>'+fmt(rows.length)+(rows.length===1?' partido':' partidos')+' en la temporada</small></h3><div class="switch" role="group" aria-label="Ver como"><button data-tab="calendar" aria-pressed="'+cal+'">Calendario</button><button data-tab="list" aria-pressed="'+!cal+'">Lista entera</button></div></div>'+
    (cal?'<div class="months" role="group" aria-label="Mes">'+[...months].map(([k,l])=>'<button data-month="'+k+'" aria-pressed="'+(k===clubMonth)+'">'+esc(monthName(k).split(' ')[0].slice(0,3))+'<small>'+l.length+'</small></button>').join('')+'</div>'+calendarGrid(clubMonth,cell):'')+
    '<div class="row between lookRow"><div id="past"></div>'+lookSwitch()+'</div><div id="list"></div></div></div>';
  const before=list.filter(m=>m.d<now).length,hide=!clubPast&&before&&before<list.length;
  if(hide){
    $('past').innerHTML='<button id="older">Ver también '+(before===1?'1 partido anterior':fmt(before)+' partidos anteriores')+' a hoy</button>';
    $('older').onclick=()=>{clubPast=true;page=0;refresh(true)};
  }
  draw(hide?list.slice(before):list,false);
  const jump=(day,id)=>{
    if(day<now&&hide){clubPast=true;page=0;refresh(true)}
    const at=(clubPast?list:list.slice(hide?before:0)).findIndex(m=>id?m.id===id:m.d===day);
    if(at>=0&&Math.floor(at/perPage())!==page){page=Math.floor(at/perPage());refresh(true)}
    const el=id?$('list').querySelector('[data-match="'+CSS.escape(id)+'"]'):$('list').querySelector('[data-date="'+day+'"]');
    el?.scrollIntoView({block:'center',behavior:reduced.matches?'auto':'smooth'});
    if(id&&el){el.classList.add('found');setTimeout(()=>el.classList.remove('found'),1600)}
  };
  $('view').querySelectorAll('[data-squad]').forEach(b=>b.onclick=()=>{
    clubPick=clubPick===b.dataset.squad?'':b.dataset.squad;clubPast=false;page=0;refresh(true);
    if(innerWidth<1000)$('clubCal').scrollIntoView({block:'start',behavior:reduced.matches?'auto':'smooth'});
  });
  $('view').querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{clubTab=b.dataset.tab;page=0;refresh(true)});
  $('view').querySelectorAll('[data-month]').forEach(b=>b.onclick=()=>{clubMonth=b.dataset.month;page=0;clubPast=false;refresh(true)});
  $('view').querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>jump(b.dataset.day));
  $('view').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const m=findMatch(b.dataset.go);if(m)jump(m.d,m.id)});
  const on=$('view').querySelector('.months [aria-pressed=true]');
  if(on)on.parentElement.scrollLeft=on.offsetLeft-on.parentElement.clientWidth/2+on.offsetWidth/2;
}
document.addEventListener('click',e=>{if(e.target.closest('#findClub'))showClubs($('clubBox').hidden)});
document.addEventListener('click',e=>{if(!$('clubBox').hidden&&e.target.isConnected&&!e.target.closest('#clubBox,#findClub'))showClubs(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('clubBox').hidden){showClubs(false);$('findClub')?.focus()}});
