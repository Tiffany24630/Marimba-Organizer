import {lazy,Suspense,useCallback,useEffect,useState} from 'react';
import type {CSSProperties} from 'react';
import ConfirmProvider from './components/ConfirmModal';
import {api} from './lib/api';
import {parsePublicPath,parsePublicFormPath} from './lib/publicLink';
import './styles.css';
import Icon from './components/Icon';

const Dashboard=lazy(()=>import('./pages/Dashboard'));
const Project=lazy(()=>import('./pages/Project'));
const PublicComposition=lazy(()=>import('./pages/PublicComposition'));
const PublicAssignmentForm=lazy(()=>import('./pages/PublicAssignmentForm'));
const AuthScreen=lazy(()=>import('./components/AuthScreen'));
const AdminScreen=lazy(()=>import('./components/AdminScreen'));

export type Session={id:number;name:string;email:string;role:string;active:boolean;must_change_password:boolean};
type View='app'|'admin'|'profile';

/**
 * Fase 7C - puerta de entrada de la aplicacion.
 *
 * Al arrancar se consulta SIEMPRE `/auth/me`. La autoridad es el backend: si la
 * sesion caduco, el servidor responde 401 y aqui se vuelve al login. No se
 * guarda nada en localStorage, asi que no se puede "quedarse dentro" sin una
 * sesion real del servidor.
 */
export default function App(){
 const [user,setUser]=useState<Session|null>(null);
 const [ready,setReady]=useState(false);
 const [view,setView]=useState<View>('app');
 const [project,setProject]=useState<number>();
 const [projectStart,setProjectStart]=useState<'import'|'form'|undefined>();
 const [navCollapsed,setNavCollapsed]=useState(false);
 const [navWidth,setNavWidth]=useState(224);
 const [resizingNav,setResizingNav]=useState(false);
 const [theme,setTheme]=useState<'light'|'dark'>(()=>{
  const saved=window.localStorage.getItem('marimba-theme');
  return saved==='dark'||saved==='light'?saved:'light';
 });

 const check=useCallback(async()=>{
  try{
   const r=await api.me();
   setUser(r.user);
  }catch{
   // Sin sesion valida: se limpia el estado de la sesion anterior, para no
   // mostrar datos de otro usuario al cambiar de cuenta.
   setUser(null);setProject(undefined);setProjectStart(undefined);setView('app');
  }finally{setReady(true);}
 },[]);

 useEffect(()=>{void check();},[check]);
 useEffect(()=>{
  document.documentElement.dataset.theme=theme;
  document.title='Marimba Organizer';
  window.localStorage.setItem('marimba-theme',theme);
 },[theme]);
 useEffect(()=>{
  if(!resizingNav)return;
  const move=(e:PointerEvent)=>setNavWidth(Math.max(72,Math.min(360,e.clientX)));
  const stop=()=>setResizingNav(false);
  window.addEventListener('pointermove',move);
  window.addEventListener('pointerup',stop,{once:true});
  return()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);};
 },[resizingNav]);

 // 9E: el enlace PUBLICO se decide ANTES de mirar la sesion. Un visitante sin
 // cuenta no debe esperar a `/auth/me` ni ver la pantalla de acceso: la ruta
 // `/public/compositions/<token>` renderiza la pagina de solo lectura y ya.
 // No hay enrutador en la app (la vista es estado); esto es toda la "ruta".
 const tokenPublico=parsePublicPath(window.location.pathname);
 if(tokenPublico)return <Suspense fallback={<LoadingScreen/>}><PublicComposition token={tokenPublico}/></Suspense>;
 const tokenFormulario=parsePublicFormPath(window.location.pathname);
 if(tokenFormulario)return <Suspense fallback={<LoadingScreen/>}><PublicAssignmentForm token={tokenFormulario}/></Suspense>;

 if(!ready)return <LoadingScreen/>;

 if(!user)return <Suspense fallback={<LoadingScreen/>}><AuthScreen onAuthenticated={()=>{void check();}}/></Suspense>;

 if(user.must_change_password){
  return <ForcedPasswordChange onDone={()=>{void check();}}/>;
 }

 const salir=async()=>{
  try{await api.logout();}catch{/* se cierra igual: la cookie se limpia */}
  setUser(null);setProject(undefined);setProjectStart(undefined);
 };

 const barra=(
  // 7K: era un `<div>` y axe marcaba su contenido como fuera de cualquier
  // región (`region`). `<header>` en este nivel ES la región `banner`, que es
  // exactamente lo que es: la cabecera de la aplicación.
  <aside className="session-bar" aria-label="Navegación principal">
   <div className="nav-header">
    <div className="nav-brand"><span className="nav-brand-mark"><img src="/marimba-logo.svg" alt=""/></span><span className="nav-brand-text">Marimba<br/>Organizer</span></div>
    <button className="nav-collapse" onClick={()=>setNavCollapsed(v=>!v)} aria-expanded={!navCollapsed} aria-label={navCollapsed?'Mostrar barra lateral':'Ocultar barra lateral'} title={navCollapsed?'Mostrar barra lateral':'Ocultar barra lateral'}><Icon name="menu"/></button>
   </div>
   <nav className="app-nav"><button onClick={()=>{setProject(undefined);setProjectStart(undefined);setView('app')}}><span className="nav-symbol"><Icon name="home"/></span><span className="nav-label">Dashboard</span></button><button onClick={()=>{setProject(undefined);setProjectStart(undefined);setView('profile')}}><span className="nav-symbol"><Icon name="user"/></span><span className="nav-label">Perfil</span></button></nav>
   <span className="nav-user-label">{user.name} · {user.role}</span>
   {user.role==='admin'&&(
     <button className="nav-admin" onClick={()=>setView('admin')}><span className="nav-symbol"><Icon name="settings"/></span><span className="nav-label">Administración</span></button>
   )}
    <button className="nav-logout" onClick={salir}><span className="nav-symbol"><Icon name="logout"/></span><span className="nav-label">Cerrar sesión</span></button>
   <button className="nav-resize" onPointerDown={()=>setResizingNav(true)} aria-label="Redimensionar barra lateral" title="Arrastra para redimensionar"/>
  </aside>
 );

 return (
  <ConfirmProvider><div className={`app-shell${navCollapsed?' nav-collapsed':''}`} style={{'--nav-width':navCollapsed?'72px':`${navWidth}px`} as CSSProperties}>
   {barra}<div className="app-content">
   <Suspense fallback={<LoadingScreen/>}>
    {view==='admin'&&user.role==='admin'
     ?<AdminScreen onBack={()=>setView('app')}/>
     :view==='profile'
     ?<ProfileScreen user={user} theme={theme} onThemeChange={setTheme} onBack={()=>setView('app')} onAdmin={()=>setView('admin')} onLogout={salir}/>
     :project
     ?<Project id={project} initialMode={projectStart} onBack={()=>{setProject(undefined);setProjectStart(undefined);}}/>
     :<Dashboard open={(id,mode)=>{setProject(id);setProjectStart(mode);}}/>}
   </Suspense>
  </div></div></ConfirmProvider>
 );
}

function ProfileScreen({user,theme,onThemeChange,onBack,onAdmin,onLogout}:{user:Session;theme:'light'|'dark';onThemeChange:(theme:'light'|'dark')=>void;onBack:()=>void;onAdmin:()=>void;onLogout:()=>void}){
 const [current,setCurrent]=useState('');
 const [next,setNext]=useState('');
 const [confirm,setConfirm]=useState('');
 const [message,setMessage]=useState<{kind:'ok'|'error';text:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const changePassword=async(e:React.FormEvent)=>{
  e.preventDefault();setMessage(null);
  if(next!==confirm){setMessage({kind:'error',text:'Las nuevas contraseñas no coinciden.'});return;}
  setBusy(true);
  try{await api.changePassword(current,next);setCurrent('');setNext('');setConfirm('');setMessage({kind:'ok',text:'Contraseña actualizada correctamente.'});}
  catch(err:any){let text=String(err?.message||err);try{const json=JSON.parse(text);if(json.detail)text=json.detail;}catch{}setMessage({kind:'error',text});}
  finally{setBusy(false);}
 };
 return <main className="profile-page page"><div className="profile-head"><div><span className="eyebrow">Cuenta</span><h1>Perfil</h1></div><button onClick={onBack}>Volver al dashboard</button></div>
  <section className="card profile-card"><div className="profile-avatar">{user.name.slice(0,1).toUpperCase()}</div><div><h2>{user.name}</h2><p className="hint">{user.email}</p><span className="profile-role">{user.role}</span></div></section>
  <section className="card profile-settings"><h2>Apariencia</h2><p className="hint">Elige cómo quieres ver Marimba Organizer en este dispositivo.</p><div className="theme-switcher" role="group" aria-label="Tema de la aplicación"><button type="button" className={theme==='light'?'selected':''} onClick={()=>onThemeChange('light')}>Modo claro</button><button type="button" className={theme==='dark'?'selected':''} onClick={()=>onThemeChange('dark')}>Modo oscuro</button></div></section>
  <form className="card profile-settings" onSubmit={changePassword}><h2>Cambiar contraseña</h2><p className="hint">Usa una contraseña de al menos 10 caracteres, con letras y números.</p><div className="profile-password-grid"><label className="field">Contraseña actual<input type="password" autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)} required/></label><label className="field">Nueva contraseña<input type="password" autoComplete="new-password" value={next} onChange={e=>setNext(e.target.value)} required/></label><label className="field">Repetir nueva contraseña<input type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required/></label></div>{message&&<p className={message.kind==='ok'?'auth-ok':'auth-err'}>{message.text}</p>}<button className="primary" disabled={busy}>{busy?'Guardando…':'Actualizar contraseña'}</button></form>
  <section className="card profile-actions"><h2>Acciones de cuenta</h2><p className="hint">Administra tu sesión y las opciones disponibles para tu cuenta.</p><div className="profile-action-row">{user.role==='admin'&&<button className="primary" onClick={onAdmin}>Administración</button>}<button className="danger" onClick={onLogout}>Cerrar sesión</button></div></section>
 </main>;
}

function LoadingScreen(){
 const [slow,setSlow]=useState(false);
 useEffect(()=>{const timer=window.setTimeout(()=>setSlow(true),5000);return()=>window.clearTimeout(timer)},[]);
 return <main className="loading-screen"><section className="loading-card">
  <div className="loading-brand" aria-hidden="true"><span className="loading-mark"><img src="/marimba-logo.svg" alt=""/></span></div>
  <h1>Marimba Organizer</h1>
  <p>Cargando tu espacio de trabajo…</p>
  <div className="loading-track" aria-label="Cargando"><span/></div>
  <div className="loading-steps"><span className="done">✓ Sesión segura</span><span className={slow?'active':''}>{slow?'Despertando servidor':'Cargando datos'}</span><span>Tu tablero</span></div>
  <p className="loading-status">{slow?'El servidor esta despertando. Casi listo...':'Conectando con tu espacio de trabajo'}</p>
  <small>Conectando con tu sesión y tus proyectos.</small>
 </section></main>;
}

function ForcedPasswordChange({onDone}:{onDone:()=>void}){
 const [current,setCurrent]=useState('');
 const [next,setNext]=useState('');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setMessage('');
  try{await api.changePassword(current,next);onDone();}
  catch(err:any){
   let text=String(err?.message||err);
   try{const json=JSON.parse(text);if(json.detail)text=json.detail;}catch{}
   setMessage(text);
  }finally{setBusy(false);}
 };
 return <main className="auth-wrap"><form className="auth-card" onSubmit={submit}>
  <h1>Cambia tu contraseña</h1>
  <p className="hint">Un superadministrador estableció una contraseña temporal. Debes cambiarla antes de continuar.</p>
  <label className="field">Contraseña temporal<input type="password" value={current} onChange={e=>setCurrent(e.target.value)} required/></label>
  <label className="field">Nueva contraseña<input type="password" value={next} onChange={e=>setNext(e.target.value)} required/></label>
  {message&&<p className="auth-err">{message}</p>}
  <button className="primary" disabled={busy||!current||!next}>{busy?'Guardando…':'Cambiar contraseña'}</button>
 </form></main>;
}
