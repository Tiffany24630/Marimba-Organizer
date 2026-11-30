import {useEffect,useState} from 'react';
import {api} from '../lib/api';

type FormData={title:string;description:string|null;closed:boolean;closes_at:string|null;questions:{id:number;piece_name:string;options:string[];required:boolean}[]};

export default function PublicAssignmentForm({token}:{token:string}){
 const [form,setForm]=useState<FormData|null>(null);
 const [name,setName]=useState('');
 const [answers,setAnswers]=useState<Record<string,string[]>>({});
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{api.publicForm(token).then(setForm).catch(()=>setMessage('Este formulario no existe o ya no está disponible.'));},[token]);
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setMessage('');
  try{await api.submitPublicForm(token,{respondent_name:name,answers});setMessage('Respuesta guardada correctamente.');setForm(f=>f?{...f,closed:true}:f);}
  catch(err:any){let t=String(err.message||err);try{const j=JSON.parse(t);if(j.detail)t=j.detail;}catch{}setMessage(t);}
  finally{setBusy(false);}
 };
 if(!form)return <main className="public-form page"><section className="card"><h1>Formulario</h1><p className="error">{message||'Cargando…'}</p></section></main>;
 if(form.closed&&message!=='Respuesta guardada correctamente.')return <main className="public-form page"><section className="card"><h1>{form.title}</h1><p className="hint">Este formulario está cerrado. Ya no acepta respuestas.</p></section></main>;
 return <main className="public-form page"><form className="card" onSubmit={submit}>
  <h1>{form.title}</h1>{form.description&&<p className="hint">{form.description}</p>}
  <label className="field">Tu nombre
   <input value={name} onChange={e=>setName(e.target.value)} required autoFocus placeholder="Escribe tu nombre"/>
  </label>
  {form.questions.map(q=><fieldset className="form-question" key={q.id}><legend>{q.piece_name} <small>(puedes elegir varios)</small></legend>
   {q.options.map(option=>{const selected=answers[String(q.id)]||[];return <label className="choice" key={option}><input type="checkbox" name={`q-${q.id}`} value={option} checked={selected.includes(option)} onChange={e=>setAnswers(a=>({...a,[q.id]:e.target.checked?[...selected,option]:selected.filter(x=>x!==option)}))}/>{option}</label>})}
  </fieldset>)}
  {message&&<p className={message==='Respuesta guardada correctamente.'?'auth-ok':'error'}>{message}</p>}
  {message!=='Respuesta guardada correctamente.'&&<button className="primary" disabled={busy}>{busy?'Guardando…':'Enviar respuesta'}</button>}
 </form></main>;
}
