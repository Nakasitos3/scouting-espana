const local=['localhost','127.0.0.1'].includes(location.hostname) &&
  new URLSearchParams(location.search).has('emulador');
const config=local?{projectId:'demo-scouting',apiKey:'demo'}:window.FIREBASE_CONFIG;
const view=document.getElementById('view');
if(!config) view.textContent='Falta conectar la base de datos. Consulta LEEME.md.';
else iniciar().catch(()=>view.textContent='No se pudo iniciar la aplicación. Revisa la conexión y la configuración.');

async function iniciar(){
  const base='https://www.gstatic.com/firebasejs/13.5.1/';
  const [App,A,F]=await Promise.all(['app','auth','firestore'].map(n=>import(base+'firebase-'+n+'.js')));
  const app=App.initializeApp(config);
  function authFor(instance,persistence){
    const auth=A.initializeAuth(instance,{persistence});
    if(local) A.connectAuthEmulator(auth,'http://127.0.0.1:9099');
    return auth;
  }
  const auth=authFor(app,A.browserLocalPersistence);
  const db=F.getFirestore(app);
  if(local) F.connectFirestoreEmulator(db,'127.0.0.1',8080);
  const col=name=>F.collection(db,name);
  const ref=(name,id)=>F.doc(db,name,id);
  const staff=id=>ref('staff',id);
  function listen(name,filters,receive,error){
    return F.onSnapshot(F.query(col(name),...filters),snapshot=>{
      receive(snapshot.docs.map(d=>({...d.data(),docId:d.id})));
    },error);
  }
  async function addPerson(data){
    const instance=App.initializeApp(config,'alta-'+crypto.randomUUID());
    let second;
    try{
      second=authFor(instance,A.inMemoryPersistence);
      const password=Array.from(crypto.getRandomValues(new Uint8Array(20)),
        n=>'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[n%64]).join('');
      const {user}=await A.createUserWithEmailAndPassword(second,data.correo,password);
      try{await F.setDoc(staff(user.uid),{...data,temporal:true,activo:true})}
      catch(e){
        try{await A.deleteUser(user)}catch{throw Error('revisar alta')}
        throw e;
      }
      return password;
    }finally{
      try{if(second) await A.signOut(second)}finally{await App.deleteApp(instance)}
    }
  }
  window.datos={
    session:fn=>A.onAuthStateChanged(auth,u=>fn(u?.uid)),
    login:(email,password)=>A.signInWithEmailAndPassword(auth,email,password),
    reset:email=>A.sendPasswordResetEmail(auth,email),
    logout:()=>A.signOut(auth),
    async change(password){
      const u=auth.currentUser;
      await A.updatePassword(u,password);
      await F.updateDoc(staff(u.uid),{temporal:false});
    },
    mine:(id,fn,error)=>F.onSnapshot(staff(id),{includeMetadataChanges:true},s=>{if(!s.metadata.hasPendingWrites)fn(s.data())},error),
    watch:(name,fn,error)=>listen(name,[],fn,error),
    week(name,days,uid,fn,error){
      // Firestore admite 30 semanas por consulta: la temporada entera se pide en dos tandas y se junta
      const parts=[],got=[];
      for(let i=0;i<days.length;i+=30)parts.push(days.slice(i,i+30));
      const stops=parts.map((list,i)=>{
        const filters=[F.where('semana','in',list)];
        if(uid) filters.push(F.where('uid','==',uid));
        return listen(name,filters,rows=>{got[i]=rows;if(parts.every((_,k)=>got[k]))fn(got.flat())},error);
      });
      return ()=>stops.forEach(stop=>stop());
    },
    own:(uid,fn,error)=>listen('asignaciones',[F.where('uid','==',uid)],fn,error),
    addPerson,
    edit:(id,data)=>F.updateDoc(staff(id),data),
    photo:data=>F.updateDoc(staff(auth.currentUser.uid),{foto:data||F.deleteField()}),
    assign:(id,data)=>F.setDoc(ref('asignaciones',id),{...data,creado:F.serverTimestamp()}),
    recent:(fn,error)=>listen('asignaciones',[F.orderBy('creado','desc'),F.limit(12)],fn,error),
    // Partidos aplazados: pasa la asignación y su nota (si hay) a la semana nueva, las dos a la vez.
    everyone:async()=>(await F.getDocsFromServer(col('asignaciones'))).docs.map(d=>({...d.data(),docId:d.id})),
    allNotes:async()=>(await F.getDocsFromServer(col('notas'))).docs.map(d=>({...d.data(),docId:d.id})),
    notesOf:async uid=>new Map((await F.getDocsFromServer(F.query(col('notas'),F.where('uid','==',uid)))).docs.map(d=>[d.id,d.data()])),
    move(id,semana,hasNote){
      const batch=F.writeBatch(db);
      batch.update(ref('asignaciones',id),{semana});
      if(hasNote)batch.update(ref('notas',id),{semana});
      return batch.commit();
    },
    seen:(id,visto)=>F.updateDoc(ref('asignaciones',id),{visto}),
    note:(id,data)=>F.setDoc(ref('notas',id),{...data,fecha:F.serverTimestamp()}),
    remove(id,hasNote){
      const batch=F.writeBatch(db);
      batch.delete(ref('asignaciones',id));
      if(hasNote) batch.delete(ref('notas',id));
      return batch.commit();
    },
    // Tareas de cada persona. Si la tarjeta es un partido, el «Visto» se guarda a la vez.
    tasks:(uid,fn,error)=>listen('tareas',[F.where('uid','==',uid)],fn,error),
    saveTask(id,data,visto){
      const batch=F.writeBatch(db);
      batch.set(ref('tareas',id),data);
      if(visto!==undefined)batch.update(ref('asignaciones',id),{visto});
      return batch.commit();
    },
    dropTask:id=>F.deleteDoc(ref('tareas',id)),
    setTime:(m,data)=>F.setDoc(ref('horarios',encodeURIComponent(m.id)),{...data,partido:m.id,z:m.z,uid:auth.currentUser.uid,creado:F.serverTimestamp()}),
    clearTime:m=>F.deleteDoc(ref('horarios',encodeURIComponent(m.id))),
    async upload(rows){
      for(let i=0;i<rows.length;i+=300){
        const filas=rows.slice(i,i+300).map(({id,...row})=>row);
        await F.addDoc(col('lotes'),{filas,creado:F.serverTimestamp()});
      }
    },
    // Primero entra el paquete nuevo y después se quita el anterior: nunca se queda sin partidos.
    async pack(parts,old){
      for(const text of parts)await F.addDoc(col('lotes'),{filas:[text],creado:F.serverTimestamp()});
      await this.clear(old);
    },
    async clear(ids){
      for(let i=0;i<ids.length;i+=400){
        const batch=F.writeBatch(db);
        ids.slice(i,i+400).forEach(id=>batch.delete(ref('lotes',id)));
        await batch.commit();
      }
    }
  };
  const script=document.createElement('script');
  script.src='app.js?v=37';
  script.onerror=()=>view.textContent='No se pudo abrir el calendario.';
  document.body.append(script);
}
