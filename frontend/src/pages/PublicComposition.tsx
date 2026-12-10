import {useEffect,useState} from 'react';
import {api} from '../lib/api';
import RehearsalView from '../components/RehearsalView';
import type {Element} from '../types';
import CanvasEditor from '../components/CanvasEditor';
import ConfirmProvider from '../components/ConfirmModal';
import {useComposition,setReadOnly} from '../store/composition';

type Datos={name:string;width:number;height:number;
            data:{elements?:Element[]};
            song_name:string|null;project_name:string|null;can_edit?:boolean;
            revision?:string};

/**
 * Pagina del enlace PUBLICO de consulta o edicion limitada.
 *
 * Se renderiza SIN sesion y fuera de `App` (ver `App.tsx`): un visitante no
 * debe pasar por el login ni ver la barra de sesion.
 *
 * Decisiones:
 *  - La vista consulta periodicamente el estado persistido para que varios
 *    colaboradores vean los cambios sin recargar. Mientras alguien edita se
 *    pausa la sincronizacion para no pisar cambios locales sin guardar.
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
 const elements=useComposition(s=>s.elements);
 const setElements=useComposition(s=>s.setElements);
 useEffect(()=>{setReadOnly(false);return()=>setReadOnly(false);},[]);

 useEffect(()=>{
  let vivo=true;
  setDatos(null);setError(false);setLimitado(false);
  api.publicComposition(token).then(
   r=>{if(vivo){setDatos(r);setElements(r.data?.elements||[]);}},
   (e:unknown)=>{
    if(!vivo)return;
    const msg=String((e as {message?:unknown}).message||e||'');
    if(/demasiadas solicitudes/i.test(msg))setLimitado(true);
    else setError(true);
   },
  );
  return ()=>{vivo=false;};
 },[token]);

 // Sincronizacion ligera entre colaboradores. El lienzo local ya se actualiza
 // al instante; este intervalo lleva los guardados de otros navegadores a la
 // vista actual sin refrescar la pagina. Se pausa durante la edicion local y
 // vuelve a arrancar al guardar o cancelar.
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
     {datos.can_edit?'Enlace de edición limitado a esta composición.':'Compartida en modo consulta.'}
    </span>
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
   {editando&&<div className="public-editor"><CanvasEditor/></div>}
   <div className={editando?'public-view-hidden':''}>
   <RehearsalView elements={elements} compName={datos.name}
     songName={datos.song_name} kicker="Composición compartida"/>
   </div>
  </main>
  </ConfirmProvider>
 );
}
