import {useEffect,useState} from 'react';
import {api} from '../lib/api';

type Question={piece_name:string;options:string};
type FormRow={id:number;title:string;description:string|null;token?:string;closes_at:string|null;closed:boolean;generated_at:string|null;response_count:number;questions:any[]};

export default function AssignmentFormsPanel({projectId,autoOpen=false,onGenerated}:{projectId:number;autoOpen?:boolean;onGenerated?:()=>void}){
 const [forms,setForms]=useState<FormRow[]>([]);
 const [open,setOpen]=useState(autoOpen);
 const [title,setTitle]=useState('');
 const [description,setDescription]=useState('');
 const [closesAt,setClosesAt]=useState('');
 const [questions,setQuestions]=useState<Question[]>([{piece_name:'',options:''}]);
 const [commonOptions,setCommonOptions]=useState('Primera, Segunda, Centro, Bajo, Tenor');
 const [message,setMessage]=useState('');
 const [lastLink,setLastLink]=useState('');
 const [closeDrafts,setCloseDrafts]=useState<Record<number,string>>({});
 const [busy,setBusy]=useState(false);
 const load=()=>api.forms(projectId).then((rows)=>{setForms(rows);setCloseDrafts(Object.fromEntries(rows.map((x:FormRow)=>[x.id,x.closes_at?new Date(x.closes_at).toISOString().slice(0,16):''])));}).catch(e=>setMessage(String(e.message||e)));
 useEffect(()=>{void load();},[projectId]);
 const updateQ=(i:number,key:keyof Question,value:string)=>setQuestions(q=>q.map((x,n)=>n===i?{...x,[key]:value}:x));
 const create=async()=>{
  const payload={title,description,closes_at:closesAt?new Date(closesAt).toISOString():null,questions:questions.map(q=>({piece_name:q.piece_name,options:q.options.split(',').map(x=>x.trim()).filter(Boolean)}))};
  setBusy(true);setMessage('');
  try{const created=await api.createForm(projectId,payload);const url=`${location.origin}/public/forms/${created.token}`;setLastLink(url);setTitle('');setDescription('');setClosesAt('');setQuestions([{piece_name:'',options:''}]);setOpen(false);setMessage('Formulario creado. Comparte este enlace:');await load();}
  catch(e:any){let t=String(e.message||e);try{const j=JSON.parse(t);if(j.detail)t=j.detail;}catch{}setMessage(t);}
  finally{setBusy(false);}
 };
 const copy=async(token:string)=>{const url=`${location.origin}/public/forms/${token}`;await navigator.clipboard?.writeText(url);setMessage(`Enlace copiado: ${url}`);};
 const generate=async(id:number)=>{setBusy(true);try{await api.generateFormSongs(id);setForms(rows=>rows.map(x=>x.id===id?{...x,generated_at:new Date().toISOString()}:x));setMessage('Canciones y asignaciones generadas.');await load();onGenerated?.();}catch(e:any){setMessage(String(e.message||e));}finally{setBusy(false);}};
 const saveClose=async(id:number)=>{setBusy(true);try{await api.updateForm(id,{closes_at:closeDrafts[id]?new Date(closeDrafts[id]).toISOString():null});setMessage('Fecha de cierre actualizada.');await load();}catch(e:any){setMessage(String(e.message||e));}finally{setBusy(false);}};
 return <section className="card assignment-forms">
  <div className="song-header-row"><div><h2>Formularios de asignación</h2><p className="hint">Recibe disponibilidades sin pedir cuentas ni iniciar sesión.</p></div><button className="primary" onClick={()=>setOpen(v=>!v)}>＋ Crear formulario</button></div>
  {open&&<div className="form-builder">
   <label className="field">Título<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Disponibilidad concierto navideño"/></label>
   <label className="field">Instrucciones<input value={description} onChange={e=>setDescription(e.target.value)} placeholder="Escoge un puesto por pieza"/></label>
   <label className="field">Cierre (opcional)<input type="datetime-local" value={closesAt} onChange={e=>setClosesAt(e.target.value)}/></label>
   <h3>Piezas y puestos disponibles</h3>
   <div className="quick-options"><input value={commonOptions} onChange={e=>setCommonOptions(e.target.value)} placeholder="Puestos frecuentes separados por coma"/><button type="button" onClick={()=>setQuestions(x=>x.map(q=>({...q,options:commonOptions})))}>Aplicar puestos a todas</button></div>
   {questions.map((q,i)=><div className="form-question-editor" key={i}><input placeholder="Nombre de la pieza" value={q.piece_name} onChange={e=>updateQ(i,'piece_name',e.target.value)}/><input placeholder="Puestos separados por coma: Primera, Centro" value={q.options} onChange={e=>updateQ(i,'options',e.target.value)}/>{i>0&&<button type="button" onClick={()=>updateQ(i,'options',questions[i-1].options)}>Repetir anterior</button>}<button type="button" onClick={()=>setQuestions(x=>x.filter((_,n)=>n!==i))} disabled={questions.length===1}>Quitar</button></div>)}
   <button onClick={()=>setQuestions(x=>[...x,{piece_name:'',options:''}])}>＋ Agregar pieza</button>{' '}<button className="primary" onClick={create} disabled={busy||!title.trim()}>Crear y generar enlace</button>
  </div>}
  {message&&<p className="hint">{message} {lastLink&&<><input readOnly value={lastLink}/><button onClick={()=>copy(lastLink.split('/').pop()!)}>Copiar</button></>}</p>}
  {forms.length===0&&!open?<p className="hint">Todavía no hay formularios.</p>:forms.map(f=><div className="form-row" key={f.id}><strong>{f.title}</strong><span>{f.response_count} respuestas · {f.closed?'Cerrado':'Abierto'}</span><label>Cierre <input type="datetime-local" value={closeDrafts[f.id]||''} onChange={e=>setCloseDrafts(x=>({...x,[f.id]:e.target.value}))}/></label><div><button onClick={()=>saveClose(f.id)} disabled={busy}>Guardar fecha</button>{!f.generated_at&&<button onClick={()=>generate(f.id)} disabled={busy}>Generar canciones</button>} {f.token&&<button onClick={()=>copy(f.token!)}>Copiar enlace</button>}</div></div>)}
 </section>;
}
