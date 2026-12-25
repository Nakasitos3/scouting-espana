// Informe en Excel con el diseño de la app: resumen, una hoja por comunidad e historial completo.
// Usa ExcelJS 4.4.0 (licencia MIT, exceljs.min.js). Único cambio en la librería: el tamaño del escudo (a:xfrm), para que se vea en la vista previa de Mac e iPhone. Lo llama Dirección y también pruebas/excel-ejemplo.cjs.
globalThis.crearExcel=async function(ExcelJS,{filas,zonas,divisiones,generado,temporada,logo,ejemplo}){
  const RED='FFE2231A',INK='FF111318',SOFT='FF62656D',LINE='FFE3E4E8',GRAY='FFF5F5F6',WHITE='FFFFFFFF',GREEN='FF007D58';
  const CATS={Juvenil:'4B515C',Cadete:'966200',Infantil:'007D58',Alevín:'74407F'};
  const mix=(hex,part)=>'FF'+[0,2,4].map(i=>Math.round(255-(255-parseInt(hex.slice(i,i+2),16))*part).toString(16).padStart(2,'0')).join('').toUpperCase();
  const strong=e=>'FF'+(CATS[e]||'62656D'),soft=(e,p=.14)=>mix(CATS[e]||'62656D',p);
  const fill=argb=>({type:'pattern',pattern:'solid',fgColor:{argb}});
  const font=(size,bold,argb=INK,extra)=>({name:'Arial',size,bold:!!bold,color:{argb},...extra});
  const under={bottom:{style:'thin',color:{argb:LINE}}};
  const day=d=>{const [y,m,x]=(d||'').split('-').map(Number);return y?new Date(Date.UTC(y,m-1,x)):''};
  const num=n=>n.toLocaleString('es-ES',{useGrouping:'always'});
  const many=(n,one,more)=>num(n)+' '+(n===1?one:more);
  const people=list=>new Set(list.map(f=>f.scouter)).size,games=list=>new Set(list.map(f=>f.id)).size;
  const seen=list=>list.filter(f=>f.visto).length,notes=list=>list.filter(f=>f.comentario).length;
  const bar=(part,size=12)=>{const n=part>0?Math.max(1,Math.round(part*size)):0;return '█'.repeat(n)+'░'.repeat(size-n)};
  const book=new ExcelJS.Workbook();
  book.creator='Captación Nacional';book.title='Captación Nacional · Informe de partidos vistos';
  const image=logo?book.addImage({base64:logo,extension:'png'}):null;
  const sheetName=z=>z.replace(/[\\/*?:[\]]/g,' ').slice(0,31);
  const link=z=>"#'"+sheetName(z)+"'!A1";

  function sheet(name,title,widths,color){
    const s=book.addWorksheet(sheetName(name),{
      properties:{tabColor:{argb:color}},
      views:[{showGridLines:false,state:'frozen',ySplit:3,zoomScale:90}],
      pageSetup:{orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,margins:{left:.4,right:.4,top:.4,bottom:.5,header:.2,footer:.2}},
      headerFooter:{oddFooter:'&L&9Captación Nacional · Uso interno&R&9Página &P de &N'}
    });
    s.columns=widths.map(width=>({width}));
    [16,34,22].forEach((h,i)=>{s.getRow(i+1).height=h;for(let c=1;c<=widths.length;c++)s.getCell(i+1,c).fill=fill(RED)});
    s.getCell(2,3).value=title.toUpperCase();s.getCell(2,3).font=font(24,true,WHITE);s.getCell(2,3).alignment={vertical:'middle'};
    s.getCell(3,3).value='Captación Nacional · Uso interno · Temporada '+temporada+' · '+generado+(ejemplo?' · EJEMPLO CON DATOS INVENTADOS':'');
    s.getCell(3,3).font=font(10,true,'FFFFE3E1');s.getCell(3,3).alignment={vertical:'top'};
    if(image!=null){ // 62 x 80 píxeles, desde la segunda columna; 9525 unidades son un píxel
      const at=(x,y)=>{
        let col=1,row=0;const w=c=>widths[c]*7+5,h=r=>[21,45,29][r];
        while(x>=w(col))x-=w(col++);
        while(y>=h(row))y-=h(row++);
        return {nativeCol:col,nativeColOff:Math.round(x*9525),nativeRow:row,nativeRowOff:Math.round(y*9525)};
      };
      s.addImage(image,{tl:at(8,8),br:at(70,88),editAs:'oneCell'});
    }
    return s;
  }
  // Tarjetas grandes: cada una ocupa las columnas que se le den.
  function cards(s,row,list){
    s.getRow(row-1).height=14;s.getRow(row).height=40;s.getRow(row+1).height=20;s.getRow(row+2).height=14;
    for(const {from,to,value,label,color=INK} of list){
      for(const r of [row,row+1]){
        s.mergeCells(r,from,r,to);
        for(let c=from;c<=to;c++){s.getCell(r,c).fill=fill(GRAY);if(c===from)s.getCell(r,c).border={left:{style:'thick',color:{argb:RED}}}}
      }
      const a=s.getCell(row,from),b=s.getCell(row+1,from);
      a.value=value;a.numFmt='#,##0';a.font=font(28,true,color);a.alignment={horizontal:'left',vertical:'bottom',indent:1};
      b.value=label;b.font=font(10,false,SOFT);b.alignment={horizontal:'left',vertical:'top',indent:1};
    }
  }
  const heading=(s,row,col,text)=>{const c=s.getCell(row,col);c.value=text;c.font=font(15,true);c.alignment={vertical:'middle'};s.getRow(row).height=28};
  function head(s,row,col,names,color=INK){
    names.forEach((name,i)=>{
      const c=s.getCell(row,col+i);
      c.value=name;c.fill=fill(color);c.font=font(10,true,WHITE);c.alignment={vertical:'middle',horizontal:'left',indent:1};
    });
    s.getRow(row).height=24;
  }
  function line(s,row,col,values,{fonts=[],fills=[],aligns=[],height=20}={}){
    values.forEach((v,i)=>{
      const c=s.getCell(row,col+i);
      c.value=v;c.font=fonts[i]||font(10);c.border=under;
      if(fills[i])c.fill=fill(fills[i]);
      c.alignment={vertical:'middle',horizontal:'left',indent:1,...aligns[i]};
      if(v instanceof Date)c.numFmt='dd/mm/yyyy';else if(typeof v==='number')c.numFmt='#,##0';
    });
    s.getRow(row).height=Math.max(s.getRow(row).height||0,height);
  }
  const byDate=(a,b)=>(a.d+(a.h||'99')).localeCompare(b.d+(b.h||'99'))||a.l.localeCompare(b.l,'es');
  const group=(list,k)=>{const m=new Map();for(const x of list)m.has(k(x))?m.get(k(x)).push(x):m.set(k(x),[x]);return m};
  const byZone=group(filas,f=>f.z);

  // ---- Resumen
  const r=sheet('Resumen','Resumen',[2,20,12,10,13,16,3,24,12,10,13,30],RED);
  cards(r,5,[
    {from:2,to:3,value:games(filas),label:'Partidos con scouter',color:RED},
    {from:4,to:6,value:seen(filas),label:'Visitas hechas (marcadas como vistas)'},
    {from:8,to:9,value:notes(filas),label:'Comentarios'},
    {from:10,to:11,value:people(filas),label:'Scouters'},
    {from:12,to:12,value:zonas.filter(z=>byZone.has(z)).length,label:'Comunidades con partidos, de '+zonas.length}
  ]);
  let a=9,b=9;
  heading(r,a++,2,'Por comunidad');heading(r,b++,8,'Por scouter');
  head(r,a++,2,['Comunidad','Partidos','Vistos','Comentarios','Ya vistos']);
  head(r,b++,8,['Scouter','Partidos','Vistos','Comentarios','Comunidades']);
  const zero=n=>n?font(10,true):font(10,false,'FFB4B7BE');
  for(const z of [...zonas].sort((x,y)=>(byZone.get(y)?.length||0)-(byZone.get(x)?.length||0))){
    const list=byZone.get(z)||[],n=list.length;
    line(r,a++,2,[{text:z,hyperlink:link(z)},games(list),seen(list),notes(list),bar(n?seen(list)/n:0,10)],{
      fonts:[font(10,true,n?RED:SOFT,{underline:false}),zero(n),zero(seen(list)),zero(notes(list)),font(9,false,n?RED:'FFD5D7DC')]});
  }
  for(const [name,list] of [...group(filas,f=>f.scouter)].sort((x,y)=>y[1].length-x[1].length||x[0].localeCompare(y[0],'es')))
    line(r,b++,8,[name,list.length,seen(list),notes(list),[...new Set(list.map(f=>f.z))].join(', ')],{fonts:[font(10,true),zero(list.length),zero(seen(list)),zero(notes(list)),font(9,false,SOFT)],aligns:[,,,,{wrapText:true}],height:[...new Set(list.map(f=>f.z))].join(', ').length>32?30:20});
  if(!filas.length)line(r,b++,8,['Todavía no hay partidos elegidos.','','','',''],{fonts:[font(10,false,SOFT)]});
  b++;heading(r,b++,8,'Por categoría');head(r,b++,8,['Categoría','Partidos','Vistos','Comentarios','Peso']);
  for(const e of Object.keys(CATS)){
    const list=filas.filter(f=>f.e===e);
    line(r,b++,8,[e,games(list),seen(list),notes(list),bar(filas.length?list.length/filas.length:0,14)],{fonts:[font(10,true,WHITE),zero(list.length),zero(seen(list)),zero(notes(list)),font(9,false,strong(e))],fills:[strong(e)]});
  }

  // ---- Una hoja por comunidad
  for(const z of zonas){
    const list=(byZone.get(z)||[]).slice().sort(byDate);
    const s=sheet(z,z,[2,12,9,28,28,28,15,10,20,10,62],list.length?RED:'FFD5D7DC');
    const back=s.getCell(2,11);back.value={text:'‹ Volver al resumen',hyperlink:link('Resumen')};back.font=font(11,true,WHITE);back.alignment={horizontal:'right',vertical:'middle'};
    cards(s,5,[
      {from:2,to:3,value:games(list),label:'Partidos con scouter',color:RED},
      {from:4,to:4,value:seen(list),label:'Visitas hechas'},
      {from:5,to:5,value:notes(list),label:'Comentarios'},
      {from:6,to:6,value:people(list),label:'Scouters'}
    ]);
    let n=9;
    const own=group(list,f=>f.key),known=new Map((divisiones[z]||[]).map(d=>[d.key,d]));
    for(const [key,x] of own)if(!known.has(key))known.set(key,{key,name:x[0].div,age:x[0].e,rank:x[0].rank,total:0});
    const all=[...known.values()].sort((x,y)=>x.rank-y.rank||x.name.localeCompare(y.name,'es'));
    heading(s,n++,2,'Partidos y comentarios');
    if(!list.length){
      s.getCell(n,2).value='Todavía no hay partidos con scouter en esta comunidad. En cuanto alguien elija uno, saldrá aquí.';s.getCell(n,2).font=font(11,false,SOFT);s.getRow(n++).height=24;
    }
    let age='';
    for(const d of all){
      const rows=own.get(d.key);
      if(!rows)continue;
      if(age!==d.age){
        age=d.age;const total=list.filter(f=>f.e===age);
        if(s.getCell(n-1,2).value!=='Partidos y comentarios')s.getRow(n++).height=10;
        for(let c=2;c<=11;c++)s.getCell(n,c).fill=fill(strong(age));
        s.getCell(n,2).value=age.toUpperCase();s.getCell(n,2).font=font(14,true,WHITE);s.getCell(n,2).alignment={vertical:'middle',indent:1};
        s.getCell(n,11).value=many(games(total),'partido','partidos')+' · '+many(notes(total),'comentario','comentarios');s.getCell(n,11).font=font(10,true,WHITE);s.getCell(n,11).alignment={vertical:'middle',horizontal:'right',indent:1};
        s.getRow(n++).height=28;
      }
      for(let c=2;c<=11;c++)s.getCell(n,c).fill=fill(soft(age,.26));
      s.getCell(n,2).value=d.name;s.getCell(n,2).font=font(12,true,strong(age));s.getCell(n,2).alignment={vertical:'middle',indent:1};
      s.getCell(n,11).value=seen(rows)+' de '+rows.length+(rows.length===1?' visto':' vistos');s.getCell(n,11).font=font(10,true,strong(age));s.getCell(n,11).alignment={vertical:'middle',horizontal:'right',indent:1};
      s.getRow(n++).height=24;
      ['Fecha','Hora','Local','Visitante','Campo','Grupo','Jornada','Scouter','Visto','Comentario'].forEach((t,i)=>{
        const c=s.getCell(n,2+i);c.value=t;c.font=font(9,true,SOFT);c.alignment={vertical:'middle',indent:1};c.border={bottom:{style:'medium',color:{argb:strong(age)}}};
      });
      s.getRow(n++).height=20;
      for(const f of rows){
        const wrap={wrapText:true},long=(t,w)=>Math.ceil(((t||'').length||1)/w);
        const lines=Math.max(1,(f.comentario||'').split('\n').reduce((k,t)=>k+long(t,66),0),long(f.l,27),long(f.v,27),long(f.p,25));
        line(s,n++,2,[day(f.d),f.h||'—',f.l,f.v,f.p||'Por confirmar',f.g,f.j,f.scouter,f.visto?'✓ Sí':'No',f.comentario||'Sin comentario'],{
          height:Math.max(24,lines*13.5+10),
          fonts:[font(10,true),font(10),font(10,true),font(10,true),font(9,false,SOFT),font(9,false,SOFT),font(9,false,SOFT),font(10,true,RED),font(10,true,f.visto?GREEN:'FFB4B7BE'),f.comentario?font(10):font(10,false,'FFB4B7BE',{italic:true})],
          fills:f.comentario?Array(9).fill(undefined).concat(soft(age,.08)):[],
          aligns:[,,wrap,wrap,wrap,wrap,,wrap,,wrap]});
      }
      s.getRow(n++).height=8;
    }
    n++;heading(s,n++,2,'Todas las divisiones de '+z);
    const at=n;
    head(s,n++,2,['Categoría','','División','','Con scouter','Vistos','','Comentarios','','Partidos en el calendario']);
    s.mergeCells(at,2,at,3);s.mergeCells(at,4,at,5);s.mergeCells(at,7,at,8);s.mergeCells(at,9,at,10);
    for(const d of all){
      const rows=own.get(d.key)||[],on=rows.length>0;
      line(s,n,2,[d.age,'',d.name,'',games(rows),seen(rows),'',notes(rows),'',d.total||'Sin calendario todavía'],{
        fonts:[font(9,true,WHITE),,font(10,on,on?INK:SOFT),,zero(rows.length),zero(seen(rows)),,zero(notes(rows)),,font(10,false,SOFT)],fills:[strong(d.age),strong(d.age)],aligns:[,,,,{horizontal:'left'},{horizontal:'left'},,{horizontal:'left'},,{horizontal:'left'}]});
      s.mergeCells(n,2,n,3);s.mergeCells(n,4,n,5);s.mergeCells(n,7,n,8);s.mergeCells(n,9,n,10);n++;
    }
    if(!all.length){s.getCell(n,2).value='Divisiones por confirmar.';s.getCell(n,2).font=font(10,false,SOFT)}
  }

  // ---- Historial: una fila por visita, para filtrar y ordenar
  const h=sheet('Historial','Historial',[2,12,9,20,12,34,16,10,28,28,30,20,9,62,14],INK);
  const names=['Fecha','Hora','Comunidad','Categoría','División','Grupo','Jornada','Local','Visitante','Campo','Scouter','Visto','Comentario','Comentado el'];
  h.getRow(4).height=10;head(h,5,2,names);
  h.views=[{showGridLines:false,state:'frozen',ySplit:5,zoomScale:90}];
  h.pageSetup.printTitlesRow='5:5';
  const sorted=filas.slice().sort((x,y)=>-byDate(x,y));
  sorted.forEach((f,i)=>{
    const lines=Math.max(1,Math.ceil((f.comentario||'').length/66),Math.ceil(f.l.length/27),Math.ceil(f.v.length/27)),wrap={wrapText:true};
    line(h,6+i,2,[day(f.d),f.h||'',f.z,f.e,f.div,f.g,f.j,f.l,f.v,f.p,f.scouter,f.visto?'Sí':'No',f.comentario||'',day(f.fecha)],{
      height:Math.max(20,lines*13.5+8),fonts:[font(10,true),,font(10,true),font(10,true,strong(f.e)),,,,font(10,true),font(10,true),font(9,false,SOFT),font(10,true,RED),font(10,true,f.visto?GREEN:'FFB4B7BE')],
      fills:i%2?Array(14).fill('FFFAFAFB'):[],aligns:[,,,,wrap,wrap,,wrap,wrap,wrap,wrap,,wrap]});
  });
  h.autoFilter={from:{row:5,column:2},to:{row:5+Math.max(1,sorted.length),column:15}};
  return book.xlsx.writeBuffer();
};
