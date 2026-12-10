import {useEffect,useRef,useState} from 'react';
import {api,publicCompositionSocket} from '../lib/api';
import RehearsalView from '../components/RehearsalView';
import type {Element} from '../types';
import CanvasEditor from '../components/CanvasEditor';
import ConfirmProvider from '../components/ConfirmModal';
import {useComposition,setReadOnly} from '../store/composition';

type Datos={name:string;width:number;height:number;
            data:{elements?:Element[]};
            song_name:string|null;project_name:string|null;can_edit?:boolean;
            revision?:string};
type Presence={client_id:string;name:string;x:number;y:number;seen:number};

/**
 * Pagina del enlace PUBLICO de consulta o edicion limitada.
 *
 * Se renderiza SIN sesion y fuera de `App` (ver `App.tsx`): un visitante no
 * debe pasar por el login ni ver la barra de sesion.
 *
 * Decisiones:
 *  - La vista mantiene un canal WebSocket persistente para que varios
 *    colaboradores vean los cambios en tiempo real sin recargar.
 *  - Cualquier fallo (token inexistente, revocado, composicion borrada,
 *    red caida) muestra el MISMO mensaje: ni el error del servidor ni el
 *    token se reflejan aqui.
 *  - La proyeccion es la MISMA de la vista de ensayo (9D): HTML semantico,
 *    sin controles de edicion y imprimible. El lienzo Konva del editor NO se
 *    reutiliza porque arrastra el store editable.
 */
export default function PublicComposition({token}:{token:string}){
 const [datos,setDatos]=useState<Datos|null>(null);
 const [error,setError]=useState(false);
 // Fase 9J: el GET publico puede responder 429 (rate-limit por IP). El fetch
 // central (`api.ts`) propaga el cuerpo como mensaje, asi que se detecta por
 // contenido y se muestra un aviso minimo y accesible, sin IP, contadores,
 // limites internos ni token.
 const [limitado,setLimitado]=useState(false);
 const [editando,setEditando]=useState(false);
 const [guardando,setGuardando]=useState(false);
 const [conflicto,setConflicto]=useState<Datos|null>(null);
 const [conexion,setConexion]=useState<'conectando'|'conectado'|'desconectado'>('conectando');
 const [colaboradores,setColaboradores]=useState<Record<string,Presence>>({});
 const editorRef=useRef<HTMLDivElement>(null);
 const socketRef=useRef<WebSocket|null>(null);
 const clientId=useRef(`cliente-${Math.random().toString(36).slice(2)}`);
 const lastElements=useRef<Element[]>([]);
 const skipLivePatch=useRef(false);
 const elements=useComposition(s=>s.elements);
 const setElements=useComposition(s=>s.setElements);
 useEffect(()=>{setReadOnly(false);return()=>setReadOnly(false);},[]);

 useEffect(()=>{
  let vivo=true;
  setDatos(null);setError(false);setLimitado(false);
  api.publicComposition(token).then(
   r=>{if(vivo){const incoming=r.data?.elements||[];setDatos(r);lastElements.current=incoming;setElements(incoming);}},
   (e:unknown)=>{
    if(!vivo)return;
    const msg=String((e as {message?:unknown}).message||e||'');
    if(/demasiadas solicitudes/i.test(msg))setLimitado(true);
    else setError(true);
   },
  );
  return ()=>{vivo=false;};
 },[token]);

 // Canal persistente: cada cambio se fusiona en el servidor y se retransmite
 // a las demas ventanas sin esperar al boton Guardar.
 useEffect(()=>{
  if(!datos)return;
  let vivo=true;
  let socket:WebSocket;
  try{socket=publicCompositionSocket(token);}catch{setConexion('desconectado');return;}
  socketRef.current=socket;setConexion('conectando');
  socket.onopen=()=>{if(vivo){setConexion('conectado');socket.send(JSON.stringify({type:'presence',source:clientId.current,client_id:clientId.current,name:'Colaborador'}));}};
  socket.onmessage=(event)=>{
   try{
    const message=JSON.parse(event.data) as {type?:string;source?:string;data?:{elements?:Element[]};revision?:string;name?:string};
    if(message.type==='presence'){
     if(message.source===clientId.current)return;
     const id=String((message as any).client_id||'');
     if(!id)return;
     setColaboradores(prev=>({...prev,[id]:{client_id:id,name:String((message as any).name||'Colaborador'),x:Number((message as any).x)||0,y:Number((message as any).y)||0,seen:Date.now()}}));
     return;
    }
    if(message.type!=='state')return;
    const incoming=message.data?.elements||[];
    lastElements.current=incoming;
    setDatos(prev=>prev?{...prev,name:message.name||prev.name,revision:message.revision||prev.revision}:prev);
    if(message.source===clientId.current)return;
    skipLivePatch.current=true;
    setElements(incoming);
   }catch{/* Ignorar mensajes malformados sin romper la edicion. */}
  };
  socket.onerror=()=>{if(vivo)setConexion('desconectado');};
  socket.onclose=()=>{if(vivo)setConexion('desconectado');};
  return()=>{vivo=false;if(socketRef.current===socket)socketRef.current=null;socket.close();};
 },[token,datos!==null]);

 useEffect(()=>{
  if(conexion!=='conectado')return;
  const id=window.setInterval(()=>{
   const socket=socketRef.current;
   if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({type:'presence',source:clientId.current,client_id:clientId.current,name:'Colaborador'}));
   const cutoff=Date.now()-10000;
   setColaboradores(prev=>Object.fromEntries(Object.entries(prev).filter(([,p])=>p.seen>cutoff)));
  },4000);
  return()=>window.clearInterval(id);
 },[conexion]);

 const emitirPresencia=(event:any)=>{
  const socket=socketRef.current;const host=editorRef.current;
  if(!host||socket?.readyState!==WebSocket.OPEN)return;
  const rect=host.getBoundingClientRect();
  socket.send(JSON.stringify({type:'presence',source:clientId.current,client_id:clientId.current,name:'Colaborador',x:(event.clientX-rect.left)/rect.width,y:(event.clientY-rect.top)/rect.height}));
 };

 useEffect(()=>{
  if(!editando||!datos||conexion!=='conectado')return;
  if(skipLivePatch.current){skipLivePatch.current=false;return;}
  const socket=socketRef.current;
  if(!socket||socket.readyState!==WebSocket.OPEN)return;
  const previous=new Map(lastElements.current.map(item=>[item.id,item]));
  const current=new Map(elements.map(item=>[item.id,item]));
  const changed=elements.filter(item=>JSON.stringify(previous.get(item.id))!==JSON.stringify(item));
  const removed=[...previous.keys()].filter(id=>!current.has(id));
  if(!changed.length&&!removed.length)return;
  const timer=window.setTimeout(()=>{
   socket.send(JSON.stringify({type:'patch',source:clientId.current,elements:changed,removed}));
   lastElements.current=elements;
  },180);
  return()=>window.clearTimeout(timer);
 },[elements,editando,datos!==null,conexion]);

 // Respaldo para recuperar cambios si el canal en vivo se desconecta mientras
 // la vista esta en modo consulta.
 useEffect(()=>{
  if(!datos||editando)return;
  let vivo=true;
  const sincronizar=async()=>{
   try{
    const r=await api.publicComposition(token);
    if(!vivo)return;
    setDatos(r);
    setElements(r.data?.elements||[]);
   }catch{
    // Mantener la ultima version visible si una consulta puntual falla.
   }
  };
  const id=window.setInterval(()=>void sincronizar(),2000);
  return()=>{vivo=false;window.clearInterval(id);};
 },[token,editando,datos!==null]);

 const guardar=async(revisionOverride?:string)=>{
  setGuardando(true);
  try{
   const r=await api.updatePublicComposition(token,{name:datos?.name,data:{elements},revision:revisionOverride||datos?.revision});
   setDatos(prev=>prev?{...prev,revision:r.revision||prev.revision}:prev);
   setConflicto(null);setEditando(false);
  }catch(e:any){
   if(e?.status===409){
    try{setConflicto(await api.publicComposition(token));}
    catch{setError(true);}
   }else setError(true);
  }
  finally{setGuardando(false);}
 };

 const cargarVersionRemota=()=>{
  if(!conflicto)return;
  setDatos(conflicto);setElements(conflicto.data?.elements||[]);
  setConflicto(null);setEditando(true);
 };

 if(limitado){
  return (
   <main className="pub-page pub-error">
    <h1>Demasiadas solicitudes</h1>
    <p>Demasiadas solicitudes. Inténtalo de nuevo en unos momentos.</p>
   </main>
  );
 }

 if(error){
  return (
   <main className="pub-page pub-error">
    <h1>Este enlace no funciona</h1>
    <p>El enlace no es valido, ha sido revocado o la composicion ya no existe.</p>
    <p className="hint">Pide a quien lo compartio que genere uno nuevo.</p>
   </main>
  );
 }

 if(!datos){
  return <main className="pub-page pub-loading" aria-live="polite">
   <section className="pub-loading-card"><div className="pub-loading-mark">M</div><div className="skeleton-line wide"/><div className="skeleton-line"/><div className="skeleton-list"><i/><i/><i/></div><p className="hint">Cargando la composición compartida…</p></section>
  </main>;
 }

 return (
  <ConfirmProvider>
  <main className="pub-page">
   {/* Aviso del permiso del enlace. Fuera de la vista de ensayo y NO impreso:
       `pub-page .rehearsal` deja de ser capa superpuesta para que este aviso
       no quede debajo. */}
   <header className="pub-banner no-print">
    <strong className={datos.can_edit?'public-mode-edit':'public-mode-read'}>
     {datos.can_edit?'Edición compartida':'Solo lectura'}
    </strong>
    <span>
     {datos.project_name?`${datos.project_name} · `:''}
     {datos.can_edit?'Edición sincronizada en tiempo real.':'Compartida en modo consulta.'}
    </span>
    {datos.can_edit&&<small className="live-status"> · {conexion==='conectado'?'Conectado':conexion==='conectando'?'Conectando…':'Desconectado'} · {Object.keys(colaboradores).length+1} en línea</small>}
    {datos.can_edit&&<div className="public-edit-actions">
     {!editando?<button className="primary" onClick={()=>setEditando(true)}>Editar composición</button>
      :<><button className="primary" onClick={()=>void guardar()} disabled={guardando}>{guardando?'Guardando…':'Guardar cambios'}</button><button onClick={()=>setEditando(false)} disabled={guardando}>Cancelar</button></>}
    </div>}
    {conflicto&&<div className="public-conflict no-print" role="alert">
     <strong>Hay cambios nuevos de otro colaborador.</strong>
     <span>Tus cambios locales se conservaron sin sobrescribirse.</span>
     <div>
      <button onClick={cargarVersionRemota} disabled={guardando}>Cargar versión recibida</button>
      <button className="primary" onClick={()=>void guardar(conflicto.revision)} disabled={guardando}>Conservar mis cambios</button>
     </div>
    </div>}
   </header>
   {editando&&<div className="public-editor" ref={editorRef} onPointerMove={emitirPresencia}>
    <CanvasEditor/>
    {Object.values(colaboradores).map(peer=><span key={peer.client_id} className="live-cursor" style={{left:`${Math.max(0,Math.min(100,peer.x*100))}%`,top:`${Math.max(0,Math.min(100,peer.y*100))}%`}} title={`${peer.name} está editando`}><i/> {peer.name}</span>)}
   </div>}
   <div className={editando?'public-view-hidden':''}>
   <RehearsalView elements={elements} compName={datos.name}
     songName={datos.song_name} kicker="Composición compartida"/>
   </div>
  </main>
  </ConfirmProvider>
 );
}
