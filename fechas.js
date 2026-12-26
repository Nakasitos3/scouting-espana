const FECHAS=(()=>{
  const meses='enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
  const dias='lunes martes miércoles jueves viernes sábado domingo'.split(' ');
  const plural=dias.map((d,i)=>i<5?d:d+'s');
  const normal=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const indice=s=>dias.map(normal).indexOf(s?.replace(/^(sabado|domingo)s$/,'$1'));
  const numeros='cero uno dos tres cuatro cinco seis siete ocho nueve diez'.split(' ');
  const cifra=s=>/^\d+$/.test(s)?+s:/^un[ao]?$/.test(s)?1:numeros.indexOf(s);
  // Días enteros UTC, con meses numerados desde 1.
  const ms=86400000, fecha=(y,m,d=1)=>Date.UTC(y,m-1,d)/ms;
  const iso=n=>new Date(n*ms).toISOString().slice(0,10);
  const semana=n=>((n+3)%7+7)%7;
  const serie=(n,f)=>Array.from({length:n},(_,i)=>f(i));
  function resultado(lista,nombre='Fechas'){
    const a=[...new Set(lista)].sort((x,y)=>x-y);
    if(!a.length||a.length>400||!a.every(Number.isInteger)) return null;
    const rango=a.at(-1)-a[0]===a.length-1;
    return {dias:a.map(iso),tipo:rango?'rango':'sueltos',nombre:rango?'':nombre[0].toUpperCase()+nombre.slice(1)};
  }
  function leer(texto,{hoy,desde,hasta}={}){
    if(typeof texto!=='string'||texto.length>500) return null;
    const [h,a,b]=[hoy,desde,hasta].map(x=>Date.parse(x)/ms);
    if(![h,a,b].every(Number.isInteger)||a>b) return null;
    const [Y,M,D]=hoy.split('-').map(Number), lunes=h-semana(h);
    const mover=n=>Math.min(fecha(Y,M+n,D),fecha(Y,M+n+1)-1);
    const s=normal(texto).replace(/[.,]/g,' ').replace(/\b(el|la|los|las|del?|en|para|partidos?)\b/g,' ')
      .replace(/\s+/g,' ').trim().replace(/\bfin semana\b/g,'finde').replace(/\bfines semana\b/g,'findes')
      .replace(/\bque viene\b/g,'siguiente').replace(/\bal\b/g,'a').replace(/\s+-\s+/g,' a ');
    if(!s) return null;
    const rango=(x,y=x)=>y>=x&&y-x<400?resultado(serie(y-x+1,i=>x+i)):null;
    function punto(t){
      const rel=['anteayer','ayer','hoy','manana','pasado manana'].indexOf(t);
      if(rel>=0) return [h+rel-2,h+rel-2];
      if(/^\d{1,2}$/.test(t)){
        const m=M+(+t<D?1:0), n=fecha(Y,m,+t);
        return +t && n<fecha(Y,m+1)?[n,n]:null;
      }
      const p=t.match(/^(?:(\d{1,2}) )?([a-z]+)(?: (\d{2}|\d{4}))?$/)
        || t.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/);
      if(!p) return null;
      const m=+p[2]||meses.findIndex(x=>[x,x.slice(0,3),'septiembre'===x?'sept':''].includes(p[2]))+1;
      if(m<1||m>12) return null;
      const distancia=(y,x,z)=>Math.max(x-fecha(y,m+1)+1,fecha(y,m)-z,0);
      const candidatos=[Y-1,Y,Y+1,+desde.slice(0,4),+hasta.slice(0,4)];
      const y=p[3]?+p[3]+(p[3].length===2?2000:0):candidatos.sort((i,j)=>
        Number(!distancia(j,a,b))-Number(!distancia(i,a,b))||distancia(i,h,h)-distancia(j,h,h))[0];
      const fin=fecha(y,m+1)-1,n=fecha(y,m,+(p[1]??1));
      return y>=1000&&n>=fecha(y,m)&&n<=fin?[n,p[1]?n:fin]:null;
    }
    function periodo(t){
      if(/^(toda )?temporada$/.test(t)) return [a,b];
      if(t==='resto temporada') return [h,b];
      let p=t.match(/^(primera|segunda) quincena (.+)$/);
      if(p){
        const r=punto(p[2]);
        return r&&r[1]-r[0]>=27?(p[1]==='primera'?[r[0],r[0]+14]:[r[0]+15,r[1]]):null;
      }
      p=t.match(/^(?:(esta|este|proxim[oa]) )?(semana|finde|mes)(?: (.+))?$/);
      if(p){
        const [,pref,u,cola]=p;
        const k=/^(pasad[oa]|anterior)$/.test(cola)?-1:/^(siguiente|proxim[oa])$/.test(cola)||pref?.startsWith('prox')?1:0;
        if(u==='mes') return cola&&!k?null:[fecha(Y,M+k),fecha(Y,M+k+1)-1];
        const n=cola&&!k?punto(cola)?.[0]:h+7*k;
        if(n==null) return null;
        const l=n-semana(n);
        return [l+(u==='finde'?5:0),l+6];
      }
      p=t.match(/^(desde|hasta) (.+)$/);
      if(p&&!p[2].includes(' hasta ')){
        const r=punto(p[2]);
        return r&&(p[1]==='hasta'?[h,r[1]]:[r[0],r[0]>h?b:h]);
      }
      const partes=t.replace(/^(entre|desde) /,'').split(/ (?:a|hasta|y) /);
      if(partes.length===2){
        let [i,j]=partes;
        if(/^\d+$/.test(i)&&/^\d+ /.test(j)) i+=j.slice(j.indexOf(' '));
        const x=punto(i),y=punto(j);
        return x&&y?[x[0],y[1]]:null;
      }
      return punto(t);
    }
    const p=s.match(/^(proxim[oa]s?|ultim[oa]s?) (\w+) (\w+)$/);
    if(p&&cifra(p[2])>=0){
      const n=cifra(p[2]),u=p[3],antes=p[1].startsWith('ult');
      if(!n||n>400) return null;
      if(/^(dias?|semanas?)$/.test(u)){
        const k=n*(u.startsWith('s')?7:1)-1;
        return antes?rango(h-k,h):rango(h,h+k);
      }
      if(/^mes(es)?$/.test(u)) return antes?rango(mover(-n)+1,h):rango(h,mover(n)-1);
      if(/^findes?$/.test(u)) return resultado(serie(n,i=>lunes+5+7*(antes?-1-i:i)).flatMap(x=>[x,x+1]),'Fines de semana');
      const d=indice(u);
      if(d<0) return null;
      const inicio=h+(d-semana(h)+7)%7;
      return resultado(serie(n,i=>inicio+7*(antes?-1-i:i)),plural[d]);
    }
    const palabras=s.split(' '), primero=indice(palabras[0]);
    if(primero>=0&&!/^(sabados|domingos)$/.test(palabras[0])&&/^\d/.test(palabras[1]))
      return aplicar(punto(palabras.slice(1).join(' ')));
    const simple=s.match(/^(?:(este|proximo) )?(\w+)(?: (pasado|siguiente))?$/);
    if(simple&&indice(simple[2])>=0&&(simple[1]||simple[3]||!/^(sabados|domingos)$/.test(simple[2]))){
      const n=h+(indice(simple[2])-semana(h)+7)%7;
      return rango(n-(simple[3]==='pasado'?7:0));
    }
    function aplicar(r){return r?rango(...r):null}
    if(s.startsWith('findes ')||s==='findes'||primero>=0){
      const finde=palabras[0]==='findes', filtro=finde?[5,6]:[];
      if(finde) palabras.shift();
      else while(indice(palabras[0])>=0){
        filtro.push(indice(palabras.shift()));
        if(palabras[0]==='y'&&indice(palabras[1])>=0) palabras.shift();
      }
      const r=palabras.length?periodo(palabras.join(' ')):[h,b];
      if(!r||r[1]<r[0]||r[1]-r[0]>=2800) return null;
      const nombres=filtro.map(i=>plural[i]);
      const nombre=finde?'Fines de semana':nombres.join(', ').replace(/, ([^,]+)$/,' y $1');
      return resultado(serie(r[1]-r[0]+1,i=>r[0]+i).filter(x=>filtro.includes(semana(x))),nombre);
    }
    return aplicar(periodo(s));
  }
  function completar(texto,opciones){
    if(!texto?.trim()||texto.length>500) return '';
    const s=normal(texto).trimStart().replace(/\s+/g,' ');
    const palabra=s.split(' ').at(-1), base=s.slice(0,s.length-palabra.length);
    const cantidad=base.match(/(?:proxim[oa]s?|ultim[oa]s?) (\w+) $/);
    let lista;
    if(cantidad&&cifra(cantidad[1])>0){
      const uno=cifra(cantidad[1])===1;
      lista=uno?['sábado','domingo','fin de semana','día','semana','mes',...dias]:
        ['sábados','domingos','fines de semana','días','semanas','meses',...plural];
    }else{
      if(!palabra||[...meses,...dias,...plural,'hoy','mañana','ayer','anteayer','finde','semana','mes','temporada'].map(normal).includes(palabra)) return '';
      lista=[...(base.endsWith('este ')?['fin de semana']:[]),...meses,'esta semana','este fin de semana','próximo fin de semana','resto de temporada',
        'próximos 3 sábados','fines de semana','fin de semana','sábados','domingos',...dias,
        'semana','mes','mañana','hoy','ayer','anteayer','temporada','desde enero','hasta marzo'];
    }
    const opcionesValidas=lista.filter(x=>normal(x).startsWith(palabra));
    for(const x of opcionesValidas){
      const sufijo=x.slice(palabra.length);
      if(!sufijo||!opciones||leer(texto+sufijo,opciones)) return sufijo;
    }
    return '';
  }
  return {leer,completar};
})();
