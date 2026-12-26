// Arriba a la derecha: la foto de cada persona y las tres rayitas que abren sus opciones.
let userKey='',cropping=false;
const accountIcons={
  photo:'M4 8h3.2L9 5.500h6L16.800 8H20v11H4zM12 16.200a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  bin:'M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7',
  agenda:'M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4',
  board:'M4 4.5h4.500v15H4zM10 4.5h4.500v10H10zM16 4.5h4v6.500h-4z',
  key:'M8 15.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 11.500h8.500M17.500 11.500v3',
  out:'M14 4.500H5v15h9M10.500 12H20M16.500 8.500 20 12l-3.500 3.500'
};
function userBar(){
  const seen=ownFull.filter(r=>r.visto).length,left=ownFull.length-seen;
  const key=JSON.stringify([user,profile,seen,left]);
  if($('me')&&(cropping||key===userKey))return;
  userKey=key;
  const open=$('account')&&!$('account').hidden,name=personName(user),chief=boss();
  const powers=chief?['Lo ve y lo hace todo']:Object.keys(rights).filter(can).map(k=>rights[k]);
  const zonesText=chief||!profile.zonas?.length?'Toda España':profile.zonas.join(', ');
  const agesText=chief||!profile.edades?.length?'Todas':profile.edades.join(', ');
  const option=(id,path,text,extra='')=>'<button type="button" id="'+id+'" '+extra+'>'+icon(path)+'<span>'+text+'</span></button>';
  $('identity').innerHTML=
    '<button id="me" type="button" aria-label="Opciones de '+esc(name)+'" aria-expanded="'+!!open+'" aria-controls="account">'+face(name,profile.foto)+'<span class="bars" aria-hidden="true"><i></i><i></i><i></i></span></button>'+
    '<div id="account"'+(open?'':' hidden')+'>'+
      '<div class="who">'+face(name,profile.foto)+'<div><b>'+esc(name)+'</b><small>'+esc(profile.correo||'')+'</small><span class="seen'+(chief?' chief':'')+'">'+(chief?'Responsable':'Scouter')+'</span></div></div>'+
      '<div class="facts"><div><strong>'+fmt(left)+'</strong>Por ver</div><div><strong>'+fmt(seen)+'</strong>Vistos</div>'+
        '<div><small>Zonas</small>'+esc(zonesText)+'</div><div><small>Edades</small>'+esc(agesText)+'</div>'+
        '<div class="full"><small>Permisos</small>'+(powers.map(esc).join('<br>')||'Elegir sus partidos')+'</div></div>'+
      '<div class="choices">'+option('photo',accountIcons.photo,profile.foto?'Cambiar foto o logo':'Subir foto o logo')+
        (profile.foto?option('noPhoto',accountIcons.bin,'Quitar foto'):'')+
        option('toAgenda',accountIcons.agenda,'Mi agenda')+
        option('toTasks',accountIcons.board,'Mis tareas')+
        option('newKey',accountIcons.key,'Cambiar contraseña')+
        option('exit',accountIcons.out,'Salir')+'</div>'+
      '<input type="file" id="photoFile" accept="image/*" aria-label="Foto o logo" hidden></div>';
  $('me').onclick=()=>showAccount($('account').hidden);
  $('exit').onclick=()=>leave('');
  $('toAgenda').onclick=()=>{showAccount(false);go('agenda')};
  $('toTasks').onclick=()=>{showAccount(false);go('tareas')};
  $('photo').onclick=()=>$('photoFile').click();
  if($('noPhoto'))$('noPhoto').onclick=()=>savePhoto('');
  $('newKey').onclick=async()=>{
    $('newKey').disabled=true;
    try{await api.reset(profile.correo);notice('Te hemos enviado un correo para cambiar la contraseña.')}
    catch{notice('No se pudo enviar el correo. Inténtalo más tarde.')}
    if($('newKey'))$('newKey').disabled=false;
  };
  $('photoFile').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)cropPhoto(file)};
}
function showAccount(on){
  const box=$('account');
  if(!box||box.hidden===!on)return;
  if(on&&miniOpen)showMini(false);
  if(!on&&cropping){cropping=false;userKey='';$('identity').replaceChildren();userBar();return}
  box.hidden=!on;box.scrollTop=0;$('me').setAttribute('aria-expanded',on);
  if(on&&!reduced.matches&&box.animate)box.animate([{opacity:0,transform:'translateY(-10px) scale(.94)'},{opacity:1,transform:'none'}],{duration:220,easing:'cubic-bezier(.2,.9,.3,1)'});
}
document.addEventListener('click',e=>{if(e.target.isConnected&&!e.target.closest('#identity'))showAccount(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('account')&&!$('account').hidden){showAccount(false);$('me').focus()}});
addEventListener('hashchange',()=>showAccount(false));

// La foto se recorta y se encoge en el propio aparato: solo se guarda una miniatura de 240 × 240.
function cropPhoto(file){
  const img=new Image(),url=URL.createObjectURL(file),token=generation;
  img.onerror=()=>{URL.revokeObjectURL(url);notice('No se pudo abrir esa imagen. Prueba con una JPG o PNG.')};
  img.onload=()=>{
    if(token!==generation||!$('account'))return URL.revokeObjectURL(url);
    cropping=true;
    const side=220,w=img.naturalWidth||side,h=img.naturalHeight||side,whole=side/Math.max(w,h),cover=side/Math.min(w,h);
    let scale=cover,x=0,y=0;
    $('account').innerHTML='<form class="crop"><b>Ajusta tu foto</b><small>Arrástrala para colocarla. Si es un logo, aléjala hasta que se vea entero.</small><div class="frame" tabindex="0" role="img" aria-label="Foto. Muévela con el dedo, el ratón o las flechas."></div>'+
      '<label>Tamaño<input type="range" min="0" max="100" step="1"></label><div class="row"><button type="button">Cancelar</button><button class="primary">Guardar foto</button></div></form>';
    const form=$('account').firstChild,frame=form.querySelector('.frame'),range=form.querySelector('input');
    const lowest=whole*.76,highest=cover*3;
    const place=()=>{
      const limit=n=>Math.max(0,(n*scale-side)/2);
      x=Math.max(-limit(w),Math.min(limit(w),x));y=Math.max(-limit(h),Math.min(limit(h),y));
      img.style.cssText='width:'+w*scale+'px;height:'+h*scale+'px;left:'+(side/2-w*scale/2+x)+'px;top:'+(side/2-h*scale/2+y)+'px';
    };
    range.value=100*Math.log(cover/lowest)/Math.log(highest/lowest);
    img.alt='';img.draggable=false;frame.append(img);place();
    range.oninput=()=>{const old=scale;scale=lowest*(highest/lowest)**(range.value/100);x*=scale/old;y*=scale/old;place()};
    let from=null;
    frame.onpointerdown=e=>{frame.setPointerCapture(e.pointerId);from=[e.clientX-x,e.clientY-y]};
    frame.onpointermove=e=>{if(from){x=e.clientX-from[0];y=e.clientY-from[1];place()}};
    frame.onpointerup=frame.onpointercancel=()=>{from=null};
    frame.onkeydown=e=>{
      const step={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[e.key];
      if(step){e.preventDefault();x+=step[0];y+=step[1];place()}
    };
    const back=()=>{URL.revokeObjectURL(url);cropping=false;userKey='';userBar()};
    form.querySelector('[type=button]').onclick=e=>{e.stopPropagation();back()};
    form.onsubmit=e=>{
      e.preventDefault();
      const size=240,k=size/side,canvas=document.createElement('canvas'),pen=canvas.getContext('2d');
      canvas.width=canvas.height=size;pen.fillStyle='#fff';pen.fillRect(0,0,size,size);pen.imageSmoothingQuality='high';
      pen.drawImage(img,k*(side/2-w*scale/2+x),k*(side/2-h*scale/2+y),k*w*scale,k*h*scale);
      let data='';
      for(const q of [.86,.75,.6,.45]){data=canvas.toDataURL('image/jpeg',q);if(data.length<40000)break}
      back();savePhoto(data);
    };
  };
  img.src=url;
}
function savePhoto(data){
  return write(api.photo(data),()=>notice(data?'Foto guardada.':'Foto quitada.'));
}
