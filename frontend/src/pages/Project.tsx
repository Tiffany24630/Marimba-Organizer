import {useEffect,useState,useRef,useCallback} from 'react';
import {api,compositionSocket} from '../lib/api';
import {useComposition,setReadOnly} from '../store/composition';
import {clientToWorld,slotCenter} from '../lib/layout';
import CanvasEditor from '../components/CanvasEditor';
import Inspector from '../components/Inspector';
import AccessibleEditor from '../components/AccessibleEditor';
import ProposalPreview from '../components/ProposalPreview';
import MassExport from '../components/MassExport';
import SharePanel,{ACCESS_LABEL} from '../components/SharePanel';
import VersionHistory from '../components/VersionHistory';
import PublicLinkPanel from '../components/PublicLinkPanel';
import RehearsalView from '../components/RehearsalView';
import type {ExportRow} from '../components/MassExport';
import RequirementsPanel from '../components/RequirementsPanel';
import PersonPanel,{DRAG_PERSON_MIME} from '../components/PersonPanel';
import {useConfirm} from '../hooks/useConfirm';
import MarimbaPanel from '../components/MarimbaPanel';
import ImportPanel from '../components/ImportPanel';
import AssignmentFormsPanel from '../components/AssignmentFormsPanel';
import Icon from '../components/Icon';
import type {Song,Template} from '../types';

type SongRow={
 id:number;
 name:string;
 order_index:number;
 assignment_count:number;
 composition_id:number|null;
 composition_name:string|null;
};

type CompRow={
 id:number;
 name:string;
 song_id:number|null;
 width:number;
 height:number;
 data?:{elements?:any[]};
 song?:any;
 created_at?:string;
 updated_at?:string;
};

// Compatibilidad con composiciones creadas por versiones anteriores: algunas
// guardaban el personId dentro del puesto, pero no el elemento visual de la
// persona. Al abrirlas se reconstruye esa representación sin modificar el
// servidor hasta que el usuario decida guardar.
function withVisualPeople(raw:any,assignments:any[]=[]){
 const elements=Array.isArray(raw)?raw.map(e=>({...e})):[];
 const people=new Set(elements.filter(e=>e?.type==='person').map(e=>e.personId));
 for(const marimba of elements.filter(e=>e?.type==='marimba')){
  for(const [slotIndex,slot] of (Array.isArray(marimba.positions)?marimba.positions:[]).entries()){
   const pid=slot?.personId;
   if(pid==null||people.has(pid))continue;
   const a=assignments.find(x=>x.person_id===pid);
   if(!a)continue;
   const center=slotCenter(marimba,slotIndex);
   elements.push({id:`legacy-person-${pid}-${slot.id}`,type:'person',name:a.person,
    personId:pid,positionType:slot.type||a.position||'Primera',x:center.x,y:center.y,
    width:150,height:54,rotation:marimba.rotation||0,scaleX:1,scaleY:1,locked:false,
    marimbaId:marimba.id,marimbaPositionId:slot.id});
   people.add(pid);
  }
 }
 return elements;
}

export default function Project({id,onBack,initialMode}:{id:number;onBack:()=>void;initialMode?:'import'|'form'}){
 const [data,setData]=useState<any>(null);
 const [songs,setSongs]=useState<SongRow[]>([]);
 const [templates,setTemplates]=useState<Template[]>([]);
 const [openSongId,setOpenSongId]=useState<number|null>(null);
 const [compId,setCompId]=useState<number|null>(null);
 const [compName,setCompName]=useState('');
 const [saveStatus,setSaveStatus]=useState<'idle'|'saving'|'saved'|'error'>('idle');
  const [newSong,setNewSong]=useState('');
  const [sidebarW,setSidebarW]=useState(280);
 // 7J: conmutador lienzo <-> vista accesible sin ratón. No guarda estado propio:
 // la alternativa lee el mismo store, así que las dos vistas son la misma.
 const [vistaAccesible,setVistaAccesible]=useState(false);
  // 9D: vista de ensayo/impresion. Es un simple commutador de visualizacion:
  // no guarda estado propio ni toca el store, solo decide si se muestra.
  const [verEnsayo,setVerEnsayo]=useState(false);
 // 7L: confirmación accesible para los cambios sin guardar.
 const confirmar=useConfirm();
 const notify=confirmar.notify;
  const [inspectorW,setInspectorW]=useState(300);
  const [resizing,setResizing]=useState<'left'|'right'|null>(null);
 const [showInspector,setShowInspector]=useState(false);
 // 7D: nivel de acceso del usuario actual. Solo es UX: la seguridad real la
 // comprueba el backend en cada ruta.
 const [access,setAccess]=useState<'owner'|'editor'|'reader'>('owner');
 const readOnly=access==='reader';
 useEffect(()=>{
  // 7E: el modo de solo lectura se aplica UNA vez, en el store, para que cubra
  // raton, tactil y teclado sin repetir comprobaciones en cada componente.
  setReadOnly(readOnly);
  api.projectAccess(id).then(r=>setAccess(r.access)).catch(()=>setAccess('owner'));
  return ()=>setReadOnly(false);
 },[id,readOnly]);
 const [sideTab,setSideTab]=useState<'personas'|'marimbas'|'paneles'>('personas');

 const {
  elements,
  setElements,
  select,
  addPerson,
  addMarimba,
  addCustomMarimba,
  dropPerson,
  undo,
  redo,
  history,
  future,
  isDirty,
  markClean,
  markDirty,
 }=useComposition();

 const liveSocket=useRef<WebSocket|null>(null);
 const liveClient=useRef(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
 const liveLast=useRef<any[]>([]);
 const [livePeers,setLivePeers]=useState<Record<string,{name:string;x:number;y:number;seen:number}>>({});
 const [liveState,setLiveState]=useState<'connecting'|'connected'|'offline'>('offline');

 // Colaboración autenticada: cada composición tiene una sala propia. Los
 // cambios se guardan en el servidor al llegar y se reflejan sin recargar.
 useEffect(()=>{
  liveSocket.current?.close();
  setLivePeers({});
  if(!compId){setLiveState('offline');return;}
  const ws=compositionSocket(compId); liveSocket.current=ws; setLiveState('connecting');
  ws.onopen=()=>{setLiveState('connected'); ws.send(JSON.stringify({type:'presence',client_id:liveClient.current,x:0,y:0}));};
  ws.onclose=()=>setLiveState('offline');
  ws.onerror=()=>setLiveState('offline');
  ws.onmessage=(ev)=>{
   let msg:any; try{msg=JSON.parse(ev.data)}catch{return;}
   if(msg.type==='state'){
    const incoming=withVisualPeople(msg.data?.elements||[],song?.assignments||[]);
    liveLast.current=incoming; setElements(incoming); if(msg.name)setCompName(msg.name); return;
   }
   if(msg.type==='patch'&&msg.element){
    const next=[...useComposition.getState().elements]; const i=next.findIndex((e:any)=>e.id===msg.element.id);
    if(i>=0)next[i]=msg.element; else next.push(msg.element);
    liveLast.current=next; setElements(next); return;
   }
   if(msg.type==='remove'&&msg.id){
    const next=useComposition.getState().elements.filter((e:any)=>e.id!==msg.id);
    liveLast.current=next; setElements(next); return;
   }
   if(msg.type==='presence'&&msg.client_id&&msg.client_id!==liveClient.current){
    if(msg.online===false){setLivePeers(p=>{const n={...p};delete n[msg.client_id];return n;});}
    else setLivePeers(p=>({...p,[msg.client_id]:{name:msg.name||'Colaborador',x:Number(msg.x)||0,y:Number(msg.y)||0,seen:Date.now()}}));
   }
  };
  return()=>{ws.close();liveSocket.current=null;setLivePeers({});};
 },[compId,setElements]);

 useEffect(()=>{
  if(!compId||readOnly||!liveSocket.current||liveSocket.current.readyState!==WebSocket.OPEN)return;
  const previous=liveLast.current; const old=new Map(previous.map((e:any)=>[e.id,JSON.stringify(e)]));
  for(const element of elements){if(old.get(element.id)!==JSON.stringify(element))liveSocket.current.send(JSON.stringify({type:'patch',client_id:liveClient.current,element}));}
  for(const element of previous){if(!elements.some((e:any)=>e.id===element.id))liveSocket.current.send(JSON.stringify({type:'remove',client_id:liveClient.current,id:element.id}));}
  liveLast.current=elements;
 },[elements,compId,readOnly]);

 const emitLivePointer=(ev:React.PointerEvent<HTMLElement>)=>{
  const ws=liveSocket.current; if(!ws||ws.readyState!==WebSocket.OPEN)return;
  const r=ev.currentTarget.getBoundingClientRect();
  ws.send(JSON.stringify({type:'presence',client_id:liveClient.current,x:(ev.clientX-r.left)/r.width,y:(ev.clientY-r.top)/r.height}));
 };
 useEffect(()=>{const t=window.setInterval(()=>setLivePeers(p=>Object.fromEntries(Object.entries(p).filter(([,v])=>Date.now()-v.seen<10000))),4000);return()=>window.clearInterval(t)},[]);

 const canUndo=history.length>0;
 const canRedo=future.length>0;

 const reloadSongs=(pid:number)=>{
  api.songs(pid).then(setSongs).catch(()=>{});
 };
 // UX-5: tras importar piezas adicionales hay que refrescar tambien los datos
 // del proyecto (conteo de canciones y composiciones del encabezado).
 const reloadProject=(pid:number)=>{
  api.project(pid).then(setData).catch(()=>{});
 };

 useEffect(()=>{
  let alive=true;
  setData(null);setSongs([]);setOpenSongId(null);setCompId(null);setElements([]);select(null);
  api.project(id).then(x=>{
   if(!alive)return;
   setData(x);
   reloadSongs(id);
  }).catch((e:any)=>notify({message:e.message||'No se pudo cargar el proyecto.',kind:'error'}));
  api.templates().then(t=>{if(alive)setTemplates(t)}).catch(()=>{});
  return()=>{alive=false};
 },[id,setElements,select]);

 // The Ctrl+S listener is registered once, but the indirection is refreshed on every
 // render (see the effect right below `save`) so it never captures a stale closure.
 const saveRef=useRef<(()=>void)|undefined>(undefined);
 const saveAsRef=useRef<(()=>void)|undefined>(undefined);
const [dropActive,setDropActive]=useState(false);
const onDragOver=useCallback((ev:React.DragEvent<HTMLElement>)=>{
 if(!Array.from(ev.dataTransfer.types).includes(DRAG_PERSON_MIME))return;
 ev.preventDefault();
 ev.dataTransfer.dropEffect='move';
 setDropActive(true);
},[]);
const onDragLeave=useCallback((ev:React.DragEvent<HTMLElement>)=>{
 if(ev.currentTarget.contains(ev.relatedTarget as Node))return;
 setDropActive(false);
},[]);
const onDrop=useCallback((ev:React.DragEvent<HTMLElement>)=>{
 const personElId=ev.dataTransfer.getData(DRAG_PERSON_MIME);
 setDropActive(false);
 if(!personElId)return;
 ev.preventDefault();
 const rect=ev.currentTarget.getBoundingClientRect();
 const world=clientToWorld(ev.clientX,ev.clientY,{left:rect.left,top:rect.top});
 dropPerson(personElId,world,{x:world.x,y:world.y,rotation:0});
},[dropPerson]);


 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
     if(e.shiftKey){
      if(typeof saveAsRef.current==='function')saveAsRef.current();
     }
     else if(useComposition.getState().isDirty){
     saveRef.current?.();
    }
   }
  };
  window.addEventListener('keydown',onKey);
  return()=>window.removeEventListener('keydown',onKey);
 },[]);
 useEffect(()=>{
  const handleBeforeUnload=(e:BeforeUnloadEvent)=>{
   if(isDirty){
    e.preventDefault();
    e.returnValue='';
   }
  };
  window.addEventListener('beforeunload',handleBeforeUnload);
  return()=>window.removeEventListener('beforeunload',handleBeforeUnload);
 },[isDirty]);
 useEffect(()=>{
  if(!resizing)return;
  const onMove=(e:MouseEvent|TouchEvent)=>{
   const el=(document.getElementById('root')||document)?.querySelector('.workspace') as HTMLElement|null;
   if(!el)return;
   const rect=el.getBoundingClientRect();
   const clientX=(e instanceof TouchEvent ? e.touches?.[0]?.clientX : e.clientX);
   if(resizing==='left'){setSidebarW(Math.max(220,Math.min(520,clientX-rect.left)));}
   else{setInspectorW(Math.max(220,Math.min(520,rect.right-clientX)));}
  };
  const onEnd=()=>{setResizing(null);};
  document.addEventListener('mousemove',onMove);
  document.addEventListener('mouseup',onEnd);
  document.addEventListener('touchmove',onMove,{passive:false});
  document.addEventListener('touchend',onEnd);
  return()=>{
   document.removeEventListener('mousemove',onMove);
   document.removeEventListener('mouseup',onEnd);
   document.removeEventListener('touchmove',onMove);
   document.removeEventListener('touchend',onEnd);
  };
 },[resizing]);
 useEffect(()=>{ setShowInspector(false); },[compId]);

 const song:Song|undefined=data?.songs.find((s:Song)=>s.id===openSongId);
 const songRow:SongRow|undefined=songs.find(s=>s.id===openSongId);
 // 7B.3: una fila por composicion guardada del proyecto, con el nombre de su
 // cancion para la rotulacion de la imagen.
 const exportRows:ExportRow[]=(data?.compositions||[]).map((c:CompRow)=>({
  compositionId:c.id,
  name:c.name||'',
  songId:c.song_id,
  songName:c.song_id!=null?(songs.find((s:SongRow)=>s.id===c.song_id)?.name||null):null,
 }));
 const songComps:CompRow[]=(data?.compositions||[]).filter((c:CompRow)=>c.song_id===openSongId);
 const compUpdatedAt:string|null=(data?.compositions||[]).find((c:CompRow)=>c.id===compId)?.updated_at||null;
 const detected=Array.from(new Set((song?.assignments||[]).map(a=>a.position)));
 const placedPersonIds=new Set(elements.filter(e=>e.type==='person').map(e=>(e as any).personId));

 const openSongWithComp=(sid:number,targetCompId?:number|null)=>{
  setOpenSongId(sid);select(null);
  const comps=(data?.compositions||[]).filter((c:CompRow)=>c.song_id===sid);
  const target=targetCompId!=null?comps.find((c:CompRow)=>c.id===targetCompId):comps[0];
  if(target){
   setCompId(target.id);
   setCompName(target.name||'');
   setElements(withVisualPeople(target.data?.elements||[],(data?.songs.find((s:Song)=>s.id===sid)?.assignments||[])));
  }else{
   const sName=data?.songs.find((s:Song)=>s.id===sid)?.name;
   setCompId(null);
   setCompName(sName?`${sName} - Distribución principal`:'Nueva composición');
   setElements([]);
  }
  setSaveStatus('idle');
 };

 const openSongWithNewComp=(sid:number)=>{
  setOpenSongId(sid);select(null);
  const sName=data?.songs.find((s:Song)=>s.id===sid)?.name;
  setCompId(null);
  setCompName(sName?`${sName} - Nueva distribución`:'Nueva composición');
  setElements([]);
  setSaveStatus('idle');
 };

 const backToSongs=async()=>{
  if(isDirty){
   if(!(await confirmar.show({title:'Cambios sin guardar',message:'Tienes cambios sin guardar en esta composición. ¿Deseas salir de todas formas?'}))){
    return;
   }
  }
  setOpenSongId(null);setCompId(null);setElements([]);select(null);
  if(data) reloadSongs(id);
 };

 const loadComposition=async(cid:number)=>{
  if(isDirty){
   if(!(await confirmar.show({title:'Cambios sin guardar',message:'Tienes cambios sin guardar. ¿Deseas cambiar de composición?'}))){
    return;
   }
  }
  const c=(data?.compositions||[]).find((x:CompRow)=>x.id===cid);
  if(!c)return;
  setCompId(c.id);
  setCompName(c.name||'');
  setElements(withVisualPeople(c.data?.elements||[],song?.assignments||[]));
  select(null);
  setSaveStatus('idle');
 };

 const newComposition=async()=>{
  if(isDirty){
   if(!(await confirmar.show({title:'Cambios sin guardar',message:'Tienes cambios sin guardar. ¿Deseas iniciar una nueva composición?'}))){
    return;
   }
  }
  setCompId(null);
  setCompName(song?.name?`${song.name} - Nueva composición`:'Nueva composición');
  setElements([]);
  select(null);
  setSaveStatus('idle');
 };

 const save=async()=>{
  // 7E: un lector no guarda. Se comprueba aqui ademas del store, para que ni un
  // atajo de teclado ni una llamada programatica lleguen a escribir.
  if(readOnly)return;
  if(!data||openSongId==null)return;
  setSaveStatus('saving');
  try{
   const name=compName.trim()||song?.name||'Composición';
   const payload={project_id:id,song_id:openSongId,name,width:1600,height:900,data:{elements}};
   // Pin the exact payload that reached the API: anything typed while the request was
   // in flight must stay dirty instead of being silently marked as saved.
   const savedElements=elements;
   if(compId){
    const updated=await api.updateComposition(compId,payload);
    setData((d:any)=>({...d,compositions:(d.compositions||[]).map((c:any)=>c.id===compId?updated:c)}));
   }else{
    const created=await api.createComposition(payload);
    setCompId(created.id);
    setData((d:any)=>({...d,compositions:[...(d?.compositions||[]),created]}));
   }
   setCompName(name);
   markClean(savedElements);
   setSaveStatus('saved');
   window.setTimeout(()=>setSaveStatus('idle'),3000);
   reloadSongs(id);
  }catch(e:any){
   setSaveStatus('error');
   notify({message:e.message||'No se pudo guardar la composición.',kind:'error'});
  }
 };
// Keep the Ctrl+S indirection pointing at the CURRENT save closure. Declared here (not
// in the component body) so `save` is already initialised: assigning it earlier was a
// temporal-dead-zone crash that took the whole editor down on every render.
useEffect(()=>{saveRef.current=save;});
 useEffect(()=>{saveAsRef.current=saveAs;});


 const saveAs=async()=>{
  if(!data||openSongId==null)return;
  const defaultName=compName?`${compName} (copia)`:`${song?.name||'Composición'} - Copia`;
  const targetName=await confirmar.prompt({title:'Guardar como nueva composición',message:'Escribe el nombre de la nueva composición.',defaultValue:defaultName,placeholder:'Nombre de la composición',okLabel:'Guardar'});
  if(targetName===null)return;
  const trimmed=targetName.trim();
  if(!trimmed){
   notify({message:'El nombre no puede estar vacío.',kind:'error'});
   return;
  }
  if(trimmed===compName.trim()){
   notify({message:'El nombre de la copia debe ser distinto al de la composición actual.',kind:'error'});
   return;
  }
  if(elements.length===0){
   notify({message:'No hay nada que copiar: el lienzo está vacío.',kind:'error'});
   return;
  }
  setSaveStatus('saving');
  try{
   const payload={
    project_id:id,
    song_id:openSongId,
    name:trimmed,
    width:1600,
    height:900,
    data:{elements},
   };
   const created=await api.createComposition(payload);
   setData((d:any)=>({...d,compositions:[...(d?.compositions||[]),created]}));
   setCompId(created.id);
   setCompName(created.name);
   markClean(useComposition.getState().elements);
   setSaveStatus('saved');
   window.setTimeout(()=>setSaveStatus('idle'),3000);
   reloadSongs(id);
  }catch(e:any){
   setSaveStatus('error');
   notify({message:'No se pudo guardar la copia: '+(e.message||e),kind:'error'});
  }
 };

 const duplicateComp=async(cid:number,currentName:string)=>{
 const targetName=await confirmar.prompt({title:'Duplicar composición',message:'Escribe el nombre de la copia independiente.',defaultValue:`${currentName} (copia)`,placeholder:'Nombre de la copia',okLabel:'Duplicar'});
  if(targetName===null)return;
  try{
   const copy=await api.duplicateComposition(cid,{name:targetName.trim()||undefined});
   setData((d:any)=>({...d,compositions:[...(d.compositions||[]),copy]}));
   reloadSongs(id);
   if(openSongId!=null&&copy.song_id===openSongId){
    setCompId(copy.id);
    setCompName(copy.name||'');
    setElements(withVisualPeople(copy.data?.elements||[],song?.assignments||[]));
    select(null);
    setSaveStatus('idle');
   }
  }catch(e:any){
   notify({message:e.message||'No se pudo duplicar la composición.',kind:'error'});
  }
 };

 const renameComp=async(cid:number,currentName:string)=>{
  const n=await confirmar.prompt({title:'Renombrar composición',message:'Escribe el nuevo nombre.',defaultValue:currentName,placeholder:'Nombre de la composición',okLabel:'Guardar'});
  if(n===null)return;
  const trimmed=n.trim();
  if(!trimmed){
   notify({message:'El nombre no puede estar vacío.',kind:'error'});
   return;
  }
  try{
   const updated=await api.renameComposition(cid,trimmed);
   setData((d:any)=>({...d,compositions:(d.compositions||[]).map((c:any)=>c.id===cid?{...c,name:updated.name}:c)}));
   if(compId===cid){
    setCompName(updated.name);
   }
   reloadSongs(id);
  }catch(e:any){
   notify({message:e.message||'No se pudo renombrar la composición.',kind:'error'});
  }
 };

 const deleteComp=async(cid:number,currentName:string)=>{
  if(!(await confirmar.show({title:'Eliminar la composición',message:`¿Eliminar la composición "${currentName}"?\n\nEsta acción NO eliminará la canción, personas ni asignaciones del proyecto.`,destructive:true}))){
   return;
  }
  try{
   await api.deleteComposition(cid);
   setData((d:any)=>({...d,compositions:(d.compositions||[]).filter((c:any)=>c.id!==cid)}));
   if(compId===cid){
    const remaining=(data?.compositions||[]).filter((c:any)=>c.song_id===openSongId&&c.id!==cid);
    if(remaining.length>0){
     loadComposition(remaining[0].id);
    }else{
     newComposition();
    }
   }
   reloadSongs(id);
  }catch(e:any){
   notify({message:e.message||'No se pudo eliminar la composición.',kind:'error'});
  }
 };

 if(!data)return <main className="page project-loading" aria-live="polite">
  <div className="project-loading-head"><div className="skeleton-line short"/><div className="skeleton-line wide"/><div className="skeleton-line medium"/></div>
  <div className="project-loading-grid"><section className="card"><div className="skeleton-line wide"/><div className="skeleton-line"/><div className="skeleton-list"><i/><i/><i/><i/></div></section><section className="card"><div className="skeleton-line wide"/><div className="skeleton-line"/><div className="skeleton-list"><i/><i/><i/></div></section></div>
  <p className="hint project-loading-label">Preparando canciones, formularios y composiciones…</p>
 </main>;

 // ============ VISTA 1: CANCIONES DEL PROYECTO ============
 if(openSongId===null){
  return (
   <main className="page">
    <header className="proj-head">
     <div className="proj-head-nav">
     <button onClick={onBack} title="Volver al inicio">← Inicio</button>
     <button title="Renombrar este proyecto"
      onClick={async()=>{
       const n=await confirmar.prompt({title:'Renombrar proyecto',message:'Escribe el nuevo nombre del proyecto.',defaultValue:data.project.name,placeholder:'Nombre del proyecto',okLabel:'Guardar'});
       if(!n||!n.trim())return;
       try{
        const up=await api.renameProject(id,n.trim());
        setData((d:any)=>({...d,project:{...d.project,name:up.name}}));
       }catch(e:any){notify({message:e.message||'No se pudo renombrar el proyecto.',kind:'error'});}
      }}><Icon name="edit"/></button>
     </div>
     <h1>{data.project.name}</h1>
     {/* 7D: indicador de permiso. Un lector ve el aviso y la interfaz se
         adapta; la seguridad la sigue aplicando el backend. */}
     <span className={`access-badge role-${access}`}>
      {ACCESS_LABEL[access]||access}
     </span>
     {readOnly&&(
      <p className="hint warn">Estás viendo este proyecto en modo solo lectura:
       no puedes modificar ni guardar nada.</p>
     )}
     <p className="hint">
      {data.project.source_filename?`Excel: ${data.project.source_filename} · `:''}
      {songs.length} canciones · {(data.compositions||[]).length} composiciones
     </p>
      {/* 7B.3: exportacion masiva de TODAS las composiciones del trabajo.
          Cada imagen sale de su propia composicion GUARDADA, con el nombre de
          la cancion rotulado, y no modifica ningun dato. */}
      <MassExport rows={exportRows}/>
    </header>

    <div className="proj-grid">
     <section className="card">
      <h2>Canciones</h2>
      <div className="newsong">
       <input value={newSong} onChange={e=>setNewSong(e.target.value)} placeholder="Nombre de la nueva canción"
        onKeyDown={e=>{if(e.key==='Enter'&&newSong.trim())api.createSong(id,newSong.trim()).then(()=>{setNewSong('');reloadSongs(id);}).catch(err=>notify({message:err.message||'No se pudo crear la canción.',kind:'error'}));}}/>
       <button className="primary" disabled={!newSong.trim()} onClick={()=>{
        api.createSong(id,newSong.trim()).then(()=>{setNewSong('');reloadSongs(id);}).catch(e=>notify({message:e.message||'No se pudo crear la canción.',kind:'error'}));
       }}>+ Nueva canción</button>
      </div>

      {songs.length===0&&<p className="hint">No hay canciones todavía. Créalas aquí o impórtalas desde el Excel.</p>}
      <AssignmentFormsPanel projectId={id} autoOpen={initialMode==='form'} onGenerated={()=>{reloadSongs(id);reloadProject(id);}}/>

       <details className="more-songs" open={songs.length>0||initialMode==='import'}>
       <summary>Agregar más piezas con un Excel</summary>
       <p className="hint">
        Sube otro Excel para sumar canciones a este proyecto. Las piezas nuevas se
        agregan al final y <b>las que ya están no se modifican</b>.
       </p>
       <ImportPanel projectId={id} existingSongNames={songs.map(s=>s.name)}
        onDone={()=>{reloadSongs(id);reloadProject(id);}}/>
      </details>

      {songs.map(s=>{
       const comps=(data.compositions||[]).filter((c:CompRow)=>c.song_id===s.id);
       return (
        <div className="song-card-block" key={s.id}>
         <div className="song-header-row">
          <div className="song-info">
           <strong>{s.name}</strong>
           <small>{s.assignment_count} participación(es) registradas</small>
          </div>
          <div className="song-actions">
           <button className="primary" onClick={()=>openSongWithComp(s.id)}>
            {comps.length>0?'Abrir editor':'+ Crear composición'}
           </button>
           <button title="Renombrar canción" onClick={async()=>{
            const n=await confirmar.prompt({title:'Renombrar canción',message:'Escribe el nuevo nombre de la canción.',defaultValue:s.name,placeholder:'Nombre de la canción',okLabel:'Guardar'});
            if(n&&n.trim())try{await api.renameSong(s.id,n.trim());reloadSongs(id);}catch(e:any){notify({message:e.message||'No se pudo renombrar la canción.',kind:'error'});}
           }}><Icon name="edit"/></button>
           <button className="danger" title="Eliminar canción" onClick={async()=>{
            if(!(await confirmar.show({title:'Eliminar la canción',message:`¿Eliminar la canción "${s.name}" y sus asignaciones?\n\nEsta acción quitará la canción y sus asignaciones de este proyecto. No se puede deshacer.`,okLabel:'Eliminar canción',destructive:true})))return;
            try{await api.deleteSong(s.id);reloadSongs(id);}catch(e:any){notify({message:e.message||'No se pudo eliminar la canción.',kind:'error'});}
           }}><Icon name="close"/></button>
          </div>
         </div>

         <div className="song-comps-box">
          <div className="song-comps-header">
           <span>Composiciones ({comps.length}):</span>
           <button className="mini-link" onClick={()=>openSongWithNewComp(s.id)}>+ Nueva versión</button>
          </div>
          {comps.length===0?(
           <p className="hint">Sin composiciones guardadas para esta canción.</p>
          ):(
           comps.map((c:CompRow)=>(
            <div className="comp-row-item" key={c.id}>
             <span className="comp-item-name"><Icon name="check"/> {c.name}</span>
             <div className="comp-item-btns">
              <button className="mini-btn" onClick={()=>openSongWithComp(s.id,c.id)}>Abrir</button>
              <button className="mini-btn" title="Duplicar" onClick={()=>duplicateComp(c.id,c.name)}>Duplicar</button>
              <button className="mini-btn" title="Renombrar" onClick={()=>renameComp(c.id,c.name)}>Renombrar</button>
              <button className="mini-btn danger" title="Eliminar composición" onClick={()=>deleteComp(c.id,c.name)}>Eliminar</button>
             </div>
            </div>
           ))
          )}
         </div>
        </div>
       );
      })}
     </section>

     <section className="card">
      <h2>Todas las composiciones</h2>
      {(data.compositions||[]).length===0&&<p className="hint">Aún no hay composiciones guardadas en este proyecto.</p>}
      {(data.compositions||[]).map((c:CompRow)=>{
       const s=songs.find(x=>x.id===c.song_id);
       return (
        <div className="comp-global-row" key={c.id}>
         <div className="comp-info">
          <strong>{c.name}</strong>
          <small>{s?`Canción: ${s.name}`:'Sin canción asociada'}</small>
         </div>
         <div className="comp-item-btns">
          <button onClick={()=>{if(c.song_id) openSongWithComp(c.song_id,c.id);}}>Abrir</button>
          <button title="Duplicar" onClick={()=>duplicateComp(c.id,c.name)}>Duplicar</button>
          <button title="Renombrar" onClick={()=>renameComp(c.id,c.name)}>Renombrar</button>
          <button className="danger" title="Eliminar" onClick={()=>deleteComp(c.id,c.name)}><Icon name="close"/></button>
         </div>
        </div>
       );
      })}
     </section>
    </div>
   </main>
  );
 }

 // ============ VISTA 2: EDITOR DE COMPOSICIÓN ============
 const editingSaved=compId!=null;

 return (
  <main className="editor-page">
   <header className="topbar">
    <button onClick={backToSongs} title="Volver a lista de canciones">← Canciones</button>
    <div className="editor-title-box">
     <strong>{data.project.name}</strong>
     <span className="editor-subtitle">
      Canción: <strong>{songRow?.name||'Sin canción'}</strong> · Composición: <strong>{compName||'Distribución sin título'}</strong>
     </span>
    </div>

    <div className="status-container">
     {compId!=null&&<span className={`live-status ${liveState}`} title="Estado de la colaboración">{liveState==='connected'?`En vivo · ${Object.keys(livePeers).length+1} en línea`:liveState==='connecting'?'Conectando…':'Sin conexión en vivo'}</span>}
     {saveStatus==='saving'&&(
      <span className="status-badge saving">Guardando...</span>
     )}
     {saveStatus==='saved'&&(
      <span className="status-badge saved">Guardado <Icon name="check"/></span>
     )}
     {saveStatus==='error'&&(
      <span className="status-badge error"><Icon name="warning"/> Error al guardar</span>
     )}
     {saveStatus==='idle'&&isDirty&&(
      <span className="status-badge dirty" title="Hay cambios sin guardar">Cambios sin guardar ●</span>
     )}
     {saveStatus==='idle'&&!isDirty&&editingSaved&&(
      <span className="status-badge idle">Guardado <Icon name="check"/></span>
     )}
    </div>

    <div className="actions">
     <h1 className="sr-only">{compName||'Composicion sin guardar'}{songRow?`, de ${songRow.name}`:''}</h1>
      <div className="undo-redo-box">
      {/* 7X: el contenido es un simbolo, y el contenido tiene prioridad sobre
          `title` al calcular el nombre accesible: sin `aria-label` un lector de
          pantalla solo anunciaba "↶". El `title` se conserva como tooltip. */}
      <button className="icon-button" disabled={!canUndo} onClick={undo} title="Deshacer (Ctrl+Z)"
       aria-label="Deshacer el último cambio"><Icon name="undo"/></button>
      <button className="icon-button" disabled={!canRedo} onClick={redo} title="Rehacer (Ctrl+Y)"
       aria-label="Rehacer el cambio deshecho"><Icon name="redo"/></button>
     </div>

     {/* 7I: este selector no tenía nombre accesible y axe lo marcaba como
         `select-name` CRITICA: el lector de pantalla anunciaba solo
         "combo box". La etiqueta no altera el aspecto ni el comportamiento. */}
     {songComps.length>0&&(
      <select aria-label="Composición de esta canción" value={compId??''} onChange={e=>{const v=Number(e.target.value);if(v)loadComposition(v);else newComposition();}}>
       {songComps.map((c:CompRow)=><option key={c.id} value={c.id}>{c.name}</option>)}
       {compId===null&&<option value="">— Nueva (sin guardar) —</option>}
       <option value="">+ Nueva composición...</option>
      </select>
     )}

     <input className="cname" value={compName} onChange={e=>{setCompName(e.target.value);markDirty();}} placeholder={songRow?.name||'Nombre de la composición'}/>

     <button className="primary" onClick={save} disabled={saveStatus==='saving'||readOnly}>
      {editingSaved?'Guardar':'Guardar'}
     </button>

     <button onClick={saveAs} disabled={saveStatus==='saving'||elements.length===0} title="Guardar como una nueva copia independiente (Ctrl+Shift+S)">
      Guardar como...
     </button>

     {/* 7J - conmutador entre el lienzo de Konva y su alternativa accesible.
          Ambos leen el MISMO estado del store, asi que los cambios se reflejan
          al instante en cualquiera de las dos. El boton declara su estado con
          `aria-pressed`, para que se anuncie al activarlo. */}
    <button className={vistaAccesible?'':'primary'} aria-pressed={vistaAccesible}
     onClick={()=>setVistaAccesible(v=>!v)}
     title="Alternar entre el lienzo y la vista accesible sin ratón">
     {vistaAccesible?'Ver el lienzo':'Edición sin ratón'}
    </button>

{verEnsayo&&
     <RehearsalView elements={elements} compName={compName||songRow?.name||''}
      songName={songRow?.name} onClose={()=>setVerEnsayo(false)}/>}

     {editingSaved&&(
      <button className="danger mini" onClick={()=>deleteComp(compId!,compName)} title="Eliminar únicamente esta composición">
       Eliminar
      </button>
     )}
    </div>
   </header>

   {vistaAccesible&&(
    <div className="acc-wrap">
     <AccessibleEditor readOnly={readOnly}/>
    </div>
   )}

   {!vistaAccesible&&(
    <div className="workspace" style={{'--side-w':`${sidebarW}px`,'--insp-w':`${inspectorW}px`} as React.CSSProperties}>
    <aside className="sidebar" aria-label="Personas, marimbas y paneles" style={{width:sidebarW,maxWidth:sidebarW,minWidth:0}}>
     <div className="sidebar-head">
      <div className="side-tabs" role="tablist">
       {(['personas','marimbas','paneles'] as const).map(t=>(
        <button key={t} role="tab" aria-selected={sideTab===t}
         className={`side-tab ${sideTab===t?'active':''}`}
         onKeyDown={e=>{if(e.key===' '){e.preventDefault();e.stopPropagation();setSideTab(t);}}}
         onClick={()=>setSideTab(t)}>{t==='personas'?'Personas':t==='marimbas'?'Marimbas':'Paneles'}</button>
       ))}
      </div>
      <button className="icon toggle-btn" id="toggle-inspector" aria-label="Abrir inspector" title="Abrir inspector"
       onClick={()=>setShowInspector(v=>!v)}><Icon name="search"/></button>
     </div>
     {sideTab==='personas'&&(
      <div className="side-scroll">
       <h2>Personas de la pieza</h2>
       {(song?.assignments||[]).length===0&&<p className="hint">Sin personas en esta canción.</p>}
       {(song?.assignments||[]).map((a:any)=>{
        const onCanvas=placedPersonIds.has(a.person_id);
        return (
         <button className="item" key={a.id} onClick={()=>{if(!onCanvas)addPerson({id:a.person_id,name:a.person,position:a.position});}}>
          <b>{onCanvas&&<Icon name="check"/>}{a.person}</b><small>{a.position}</small>
         </button>);
       })}
       <PersonPanel projectId={id}/>
      </div>
     )}
     {sideTab==='marimbas'&&(
      <div className="side-scroll">
       <MarimbaPanel onAddTemplate={(name,positions)=>addMarimba({name,positions})}/>
       <button className="item custom" onClick={()=>addCustomMarimba()}>
        <b>+ Marimba personalizada</b><small>Empieza con un puesto y configúrala en el inspector</small>
       </button>
       <p className="hint">Las plantillas son solo punto de partida: luego puedes agregar, quitar, cambiar o reordenar puestos sin afectar la plantilla.</p>
      </div>
     )}
     {sideTab==='paneles'&&(
      <div className="side-scroll">
       <h2>Puestos detectados</h2>
       {detected.length>0
        ?<div className="chips">{detected.map(p=><span className="chip" key={p}>{p}</span>)}</div>
        :<p className="hint">Sin puestos en esta canción.</p>}
       {openSongId!=null&&(
        <RequirementsPanel songId={openSongId} compositionId={compId} refreshKey={compUpdatedAt} dirty={isDirty}/>
       )}
        {/* Fase 7A: un solo panel de propuesta. Sustituye a DistributionPanel
         y SuggestionsPanel: calcula SIEMPRE sobre las marimbas ya colocadas
         y no persiste hasta pulsar Aplicar. */}
       {openSongId!=null&&songRow&&(
        <ProposalPreview songId={openSongId} songName={songRow.name}
          hasMarimbas={elements.some(e=>e.type==='marimba')}
         onApplied={(comp:any)=>{
          setData((d:any)=>d?{...d,compositions:(d.compositions||[]).some((x:any)=>x.id===comp.id)
            ?d.compositions.map((x:any)=>x.id===comp.id?comp:x)
            :[...(d.compositions||[]),comp]}:d);
           // Defensa adicional de UI: una respuesta antigua o incompleta del
           // backend nunca debe vaciar el lienzo que el usuario ya tenía.
           const proposedElements=Array.isArray(comp?.data?.elements)&&comp.data.elements.length>0
            ?comp.data.elements
            :elements;
           const nextElements=withVisualPeople(proposedElements,song?.assignments||[]);
           setCompId(comp.id);setCompName(comp.name||'');setElements(nextElements);select(null);setSaveStatus('saved');notify({message:`Propuesta aplicada en «${comp.name||'nueva composición'}».`,kind:'ok'});reloadSongs(id);reloadProject(id);
         }} />
       )}
       {/* 7D: la seccion Compartir es solo del propietario. El backend la
        protege igual, esto es solo la interfaz. */}
       {access==='owner'&&<SharePanel projectId={id}/>}
        {/* Fase 9C: historial PERSISTENTE de versiones. Es distinto del
         deshacer/rehacer del lienzo: vive en el servidor y sobrevive a recargar.
         Se repinta con la via EXISTENTE (`setElements`), sin tocar el store. */}
        {compId!=null&&
         <VersionHistory compositionId={compId} readOnly={access==='reader'}
          onRestored={(comp:any)=>{
           setData((d:any)=>d?{...d,compositions:(d?.compositions||[])
            .map((c:any)=>(c.id===comp.id?comp:c))}:d);
           setCompName(comp.name||'');
           setElements(withVisualPeople(comp.data?.elements||[],song?.assignments||[]));
           select(null);
           setSaveStatus('idle');
          }}/>}
        {/* 9D: la vista de ensayo se abre desde aqui, en el panel lateral, y NO
          desde la barra del editor. Se coloque alli a proposito: botones nuevos
          junto a «Guardar» alteran el orden de foco de esa barra y rompen la
          confirmacion por `blur` de los campos numericos (`Numero`), que es lo
          que verifica `geometria.spec.ts`. */}
        {compId!=null&&!verEnsayo&&
         <div className="rh-launch">
          <button onClick={()=>setVerEnsayo(true)}
           title="Abrir la vista de ensayo, pensada para imprimir">
           Vista de ensayo
          </button>
          <p className="hint">Consulta la distribución e imprímela, sin editar.</p>
         </div>}
         {/* 9E: gestion del enlace PUBLICO. Igual que 9D, en el panel lateral y
          NO en la barra del editor: alla cualquier boton nuevo rompe la
          confirmacion por `blur` de `Numero`. Solo propietario, como en
          SharePanel: el backend lo exige igual; esto es solo la interfaz. */}
         {compId!=null&&access==='owner'&&
          <PublicLinkPanel compositionId={compId}/>}
      </div>
     )}
    </aside>
    <div className={`splitter ${resizing==='left'?'dragging':''}`} onMouseDown={()=>setResizing('left')} onTouchStart={()=>setResizing('left')} title="Arrastra para cambiar el ancho" aria-hidden="true"></div>
    <section className="canvas-panel" onPointerMove={emitLivePointer} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
    <div className={`dropzone ${dropActive?'active':''}`} aria-hidden={!dropActive}>Suelta para asignar a un puesto</div>
    <CanvasEditor/>
    {Object.entries(livePeers).map(([key,p])=><span key={key} className="live-cursor" style={{left:`${p.x*100}%`,top:`${p.y*100}%`}}><i/> {p.name}</span>)}
   </section>
    <div className={`splitter right ${resizing==='right'?'dragging':''}`} onMouseDown={()=>setResizing('right')} onTouchStart={()=>setResizing('right')} title="Arrastra para cambiar el ancho del inspector" aria-hidden="true"></div>
 <Inspector detectedPositions={detected} drawerOpen={showInspector} onDrawerToggle={setShowInspector} width={inspectorW}/>
   </div>
   )}
  </main>
 );
}
