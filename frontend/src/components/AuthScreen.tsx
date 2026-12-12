import {useState} from 'react';
import {api} from '../lib/api';

export type Mode='login'|'forgot';

export default function AuthScreen({onAuthenticated}:{onAuthenticated:()=>void}){
 const [mode,setMode]=useState<Mode>('login');
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [msg,setMsg]=useState<{kind:'ok'|'err';text:string}|null>(null);
 const [busy,setBusy]=useState(false);

 const doLogin=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setMsg(null);
  try{await api.login(email.trim(),password);setPassword('');onAuthenticated();}
  catch(err:any){
   let text=String(err?.message||err);
   try{const json=JSON.parse(text);if(json.detail)text=json.detail;}catch{}
   setMsg({kind:'err',text});
  }finally{setBusy(false);}
 };

 if(mode==='forgot')return (
  <main className="auth-wrap">
   <div className="auth-card">
    <h1>Recuperar acceso</h1>
    <p className="hint">La recuperación automática no usa correo. Solicita ayuda a un superadministrador para que establezca una contraseña temporal.</p>
    <button type="button" onClick={()=>{setMode('login');setMsg(null);}}>Volver</button>
   </div>
  </main>
 );

 return (
  <main className="auth-wrap">
   <form className="auth-card" onSubmit={doLogin}>
    <h1>Marimba Organizer</h1>
    <label className="field">Correo
     <input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoFocus autoComplete="username"/>
    </label>
    <label className="field">Contraseña
     <input type="password" value={password} onChange={e=>setPassword(e.target.value)} required autoComplete="current-password"/>
    </label>
    {msg&&<p className="auth-err">{msg.text}</p>}
    <button className="primary" disabled={busy||!email.trim()||!password}>
     {busy?'Entrando…':'Iniciar sesión'}
    </button>
    <button type="button" className="link" onClick={()=>{setMode('forgot');setMsg(null);}}>
     Olvidé mi contraseña
    </button>
   </form>
  </main>
 );
}
