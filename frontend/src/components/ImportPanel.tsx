import {useState} from 'react';
import {api} from '../lib/api';
import Icon from './Icon';

type Assignment={person:string;position:string;mark:string};
type Song={name:string;assignments:Assignment[]};
type Preview={
 sheets:{name:string;songs:Song[]}[];
 people:string[];
 positions:string[];
 marks:string[];
 stats?:{valid_rows:number;empty_rows:number;warnings:string[]};
 matches?:{source:string;candidate:string;score:number}[];
 duplicates?:{exact:string[][];similar:{names:string[];score:number}[]};
 source_filename?:string;
};

const DEFAULT_POSITIONS=['Primera','Segunda','Centro','Bajo','Tenor'];

export default function ImportPanel({onDone,projects,projectId,existingSongNames}:{onDone:(id?:number)=>void;projects?:{id:number,name:string}[];projectId?:number;existingSongNames?:string[]}){
 const [file,setFile]=useState<File|null>(null);
 const [data,setData]=useState<Preview|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const [name,setName]=useState('Nuevo concierto');
 const [targetProject,setTargetProject]=useState<number|null>(projectId??null);
 // UX-5: al confirmar sobre un proyecto existente las canciones se SUMAN.
 // Este panel se reutiliza dentro del proyecto para importar mas piezas.
 const intoExisting=projectId!=null;
 const [result,setResult]=useState<{added:string[];duplicate:string[];ignored:string[]} |null>(null);
 // correcciones manuales: clave "hoja|canción|índice" → {person,position}
 const [fixes,setFixes]=useState<Record<string,{person?:string;position?:string}>>({});

 const validate=(f:File):string|null=>{
  const ext=(f.name.split('.').pop()||'').toLowerCase();
  if(!['xlsx','xlsm','xls'].includes(ext))return `Extensión no válida (.${ext}). Solo se admiten .xlsx, .xlsm y .xls.`;
  if(f.size===0)return 'El archivo está vacío (0 bytes).';
  if(f.size>10*1024*1024)return 'El archivo supera el tamaño permitido (10 MB).';
  return null;
 };

 const run=async()=>{
  if(!file)return;
  setError(null);
  const v=validate(file);
  if(v){setError(v);return;}
  setBusy(true);
  try{
   const p:Preview=await api.preview(file);
   setData(p);
   setFixes({});
   setResult(null);
   if(p.sheets.length===0||p.people.length===0)setError('El archivo no contiene filas válidas. Verifica canciones (fila 1), posiciones (fila 2) y personas con marcas (desde la fila 3).');
  }catch(e:any){
   let msg=e.message;
   try{const j=JSON.parse(msg);msg=j.detail||msg;}catch{/**/}
   setError(msg||'Error al analizar el archivo.');
   setData(null);
  }finally{setBusy(false)}
 };

 const keyOf=(sheet:string,song:string,i:number)=>`${sheet}|${song}|${i}`;

 // Devuelve las hojas ya corregidas. Es defensiva: si no hay analisis todavia
 // devuelve [] en lugar de reventar con `data!.sheets`.
 const buildPayload=()=>{
  if(!data)return [];
  const sheets=data.sheets.map(sh=>({
   name:sh.name,
   songs:sh.songs.map(sg=>({
    name:sg.name,
    assignments:sg.assignments.map((a,i)=>{
     const k=keyOf(sh.name,sg.name,i);
     const f=fixes[k]||{};
     return {person:(f.person??a.person??'').trim(),position:(f.position??a.position??'').trim(),mark:a.mark};
    }).filter(a=>a.person&&a.position),
   })).filter(sg=>sg.assignments.length>0),
  })).filter(sh=>sh.songs.length>0);
  return sheets;
 };

 const confirm=async()=>{
  if(!data)return;
  setBusy(true);
  setError(null);
  try{
   const sheets=buildPayload();
   if(sheets.length===0){setError('No queda ninguna asignación válida tras las correcciones. Revisa las filas advertidas.');setBusy(false);return;}
   const payload=targetProject!=null
    ?{project_id:targetProject,source_filename:data.source_filename,sheets}
    :{project_name:name.trim()||'Nuevo concierto',source_filename:data.source_filename,sheets};
   const res=await api.confirm(payload);
   // UX-5: se informa que se AGREGARON y cuantas havia antes, para que quede
   // claro que nada de lo que ya estaba se toco.
   setResult({added:res.added_songs||[],duplicate:res.duplicate_songs||[],ignored:res.ignored_songs||[]});
   setData(null);setFile(null);
   onDone(res.id);
  }catch(e:any){
   let msg=e.message;
   try{const j=JSON.parse(msg);msg=j.detail||msg;}catch{/**/}
   setError(msg||'Error al confirmar la importación.');
  }finally{setBusy(false)}
 };
 const totalAssignments=data?.sheets.reduce((n,sh)=>n+sh.songs.reduce((m,sg)=>m+sg.assignments.length,0),0)||0;
 const warnings=data?.stats?.warnings||[];
 const dups=data?.duplicates;
 // UX-5: piezas del Excel cuyo nombre ya existe en el proyecto. Se avisa ANTES de
 // confirmar para que el usuario decida, en lugar de duplicar a ciegas.
 const norm=(s:string)=>s.trim().normalize('NFKD').replace(/[^a-z0-9]/gi,'').toLowerCase();
 const yaExisten=(existingSongNames||[]).length>0&&data
  ?Array.from(new Set(data.sheets.flatMap(sh=>sh.songs.map(sg=>sg.name.trim()))
    .filter(nm=>nm&&existingSongNames!.some(x=>norm(x)===norm(nm)))))
  :[];
 // Cantidad real de piezas que se van a sumar (lo que quedo tras las correcciones).
 // BUG: antes se llamaba `buildPayload()` sin mirar `data`, y esa funcion hace
 // `data!.sheets`. En un proyecto recien creado (sin Excel analizado) `data` es
 // null, la expresion reventaba al renderizar y React dejaba la pantalla en
 // blanco. Se calcula solo cuando hay analisis, y `buildPayload` es defensivo.
 const countPiezas=intoExisting&&data
  ?buildPayload().reduce((n,sh)=>n+sh.songs.length,0)
  :0;

 return (
  <section className="card">
   <h2>{intoExisting?'Agregar piezas con Excel':'Importar Excel'}</h2>
   <p>{intoExisting
    ?'Las canciones del archivo se SUMAN a las que ya tiene este proyecto. Nada de lo que ya está se modifica ni se elimina.'
    :'Formato esperado: canciones en la fila 1, puestos musicales en la fila 2 y personas con marcas desde la fila 3. Límite: 10 MB (.xlsx, .xlsm, .xls).'}</p>
   {/* 7I: el selector de archivo no tenía etiqueta. Es un `input type=file`
      sin `label` ni `aria-label`, y axe lo marca como `label` CRITICA: un
      lector de pantalla solo anuncia "botón de elección de archivo".
      El texto visible ya explica el formato, asi que se reutiliza como
      nombre accesible sin cambiar el aspecto ni el comportamiento. */}
  <input type="file" aria-label="Archivo Excel de canciones (xlsx, xlsm o xls)"
   accept=".xlsx,.xlsm,.xls" onChange={e=>{setFile(e.target.files?.[0]||null);setData(null);setError(null);setResult(null);}}/>
   <button onClick={run} disabled={!file||busy}>{busy?'Procesando…':'Analizar'}</button>
   {error&&<p className="import-error"><Icon name="warning"/> {error}</p>}

   {result&&(
    <div className="import-result">
     <h3>Importación completada</h3>
     <p><Icon name="check"/> Se agregaron {result.added.length} pieza(s) a este proyecto.</p>
     {result.added.length>0&&<div className="chips">{result.added.map(s=><span className="chip" key={s}>{s}</span>)}</div>}
     {result.duplicate.length>0&&(
      <p className="hint warn">Estas piezas ya tenían una canción con el mismo nombre; se agregó una copia adicional: {result.duplicate.join(', ')}</p>
     )}
     {result.ignored.length>0&&(
      <p className="hint warn">Repetidas dentro del mismo archivo (se conservó la primera): {result.ignored.join(', ')}</p>
     )}
    </div>
   )}

   {data&&<div className="import-result">
    {!intoExisting&&<input value={name} onChange={e=>setName(e.target.value)} placeholder="Nombre del trabajo" disabled={targetProject!=null}/>}
    {!intoExisting&&projects&&projects.length>0&&(
     <label className="field">O importar en un proyecto existente
      <select value={targetProject??''} onChange={e=>setTargetProject(e.target.value?Number(e.target.value):null)}>
       <option value="">— crear proyecto nuevo —</option>
       {projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
     </label>)}

    <p><Icon name="check"/> {data.sheets.length} hojas · {data.people.length} personas · {data.positions.length} posiciones · {totalAssignments} asignaciones · {data.stats?.valid_rows??0} filas válidas · {data.stats?.empty_rows??0} filas vacías</p>
    <p className="hint">Posiciones detectadas: {data.positions.length?data.positions.join(', '):'ninguna'} · Marcas: {data.marks.join(', ')||'—'}</p>

    {yaExisten.length>0&&(
     <div className="review-block warn">
      <h3>{yaExisten.length} pieza(s) ya existen en este proyecto</h3>
      <p className="hint">
       {yaExisten.join(' · ')} — se agregarán como piezas ADICIONALES con el mismo
       nombre; las que ya existen no se modifican. Si prefieres no duplicarlas,
       quita esas filas del archivo o renómbralas antes de confirmar.
      </p>
     </div>
    )}

    {dups&&dups.exact.length>0&&<div className="review-block warn"><h3>Posibles duplicados exactos</h3>
     <ul>{dups.exact.map((g,i)=><li key={i}>{g.join(' · ')}</li>)}</ul></div>}
    {dups&&dups.similar.length>0&&<div className="review-block warn"><h3>Nombres similares (revisa si son la misma persona)</h3>
     <ul>{dups.similar.slice(0,10).map((d,i)=><li key={i}>{d.names.join(' ↔ ')} ({d.score}%)</li>)}</ul></div>}
    {data.matches&&data.matches.length>0&&<div className="review-block"><h3>Coincidencias con personas existentes</h3>
     <ul>{data.matches.slice(0,12).map(m=><li key={m.source}>{m.source} → {m.candidate} ({m.score}%)</li>)}</ul></div>}
    {warnings.length>0&&<div className="review-block warn"><h3>Filas con advertencias ({warnings.length})</h3>
     <ul>{warnings.slice(0,15).map((w,i)=><li key={i}>{w}</li>)}</ul></div>}

    <h3>Asignaciones persona → posición (editable)</h3>
    <div className="review-block">
     {data.sheets.map(sh=><div key={sh.name}>
      <h4>Hoja: {sh.name}</h4>
      {sh.songs.map(sg=><div key={sg.name}>
       <strong>{sg.name}</strong>
       <table className="review-table">
        <thead><tr><th>Persona</th><th>Posición</th><th>Marca</th></tr></thead>
        <tbody>
         {sg.assignments.map((a,i)=>{
          const k=keyOf(sh.name,sg.name,i);
          const f=fixes[k]||{};
          const bad=!((f.person??a.person)&&(f.position??a.position));
          return <tr key={i} className={bad?'bad':''}>
           <td><input list="import-people" value={f.person??a.person} onChange={e=>setFixes(s=>({...s,[k]:{...f,person:e.target.value}}))}/></td>
           <td><input list="import-positions" value={f.position??a.position} onChange={e=>setFixes(s=>({...s,[k]:{...f,position:e.target.value}}))}/></td>
           <td>{a.mark}</td>
          </tr>;
         })}
        </tbody>
       </table>
      </div>)}
     </div>)}
     <datalist id="import-people">{data.people.map(p=><option key={p} value={p}/>)}</datalist>
     <datalist id="import-positions">{Array.from(new Set([...DEFAULT_POSITIONS,...data.positions])).map(p=><option key={p} value={p}/>)}</datalist>
    </div>

    <button className="primary" onClick={confirm} disabled={busy}>
     {intoExisting?`Agregar ${countPiezas} pieza(s) a este proyecto`:'Confirmar importación'}
    </button>
   </div>}
  </section>
 );
}

