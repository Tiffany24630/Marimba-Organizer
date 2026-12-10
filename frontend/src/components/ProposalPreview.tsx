import {useState} from 'react';
import {api} from '../lib/api';

export type SlotProposal={
 slot_id:string; marimba_id:string; marimba_name:string;
 position_type:string; slot_index:number;
 occupied_by:number|null; proposed_person_id:number|null;
 proposed_name:string|null; changed:boolean;
};
export type Proposal={
 song_id:number; composition_id:number; slots:SlotProposal[];
 unassigned:{person_id:number;name:string;position_type:string}[];
 changed:number; unchanged:number; capacity:Record<string,number>;
};

/**
 * Panel unico de propuesta (Fase 7A).
 *
 * Reemplaza a "Sugerencias" y "Distribucion propuesta": ambas-now convergen en
 * calcular QUIEN ocupa los puestos de las marimbas que el usuario ya coloco.
 * Nada se persiste hasta pulsar "Aplicar": cancelar, cerrar o rechazar solo
 * descarta la propuesta en memoria.
 */
function readableError(error:any):string{
 let text=String(error?.message||'');
 try{const body=JSON.parse(text);text=body.detail||text;}catch{}
 if(text.includes('no tiene una composici')||text.includes('no tiene marimbas'))
  return 'Esta canción todavía no tiene marimbas. Abre el editor, agrega al menos una marimba y vuelve a calcular.';
 return text||'No se pudo calcular la propuesta.';
}

export default function ProposalPreview({songId,songName,hasMarimbas,onApplied}:{
 songId:number; songName:string; hasMarimbas:boolean; onApplied:(composition:any)=>void;
}){
 const [data,setData]=useState<Proposal|null>(null);
 const [busy,setBusy]=useState(false);
 const [applying,setApplying]=useState(false);
 const [error,setError]=useState('');
 const [target,setTarget]=useState<'current'|'new'>('new');

 const calcular=async()=>{
  setBusy(true); setError('');
  try{ setData(await api.proposeOnComposition(songId)); }
  catch(e:any){ setError(readableError(e)); setData(null); }
  finally{ setBusy(false); }
 };

 // Cancelar / cerrar / rechazar: se descarta TODO. La composicion no se toco.
 const descartar=()=>{ setData(null); setError(''); };

 const aplicar=async()=>{
  if(!data)return;
  setApplying(true); setError('');
  try{
   const assignments=data.slots
    .map(f=>({slot_id:f.slot_id,person_id:f.proposed_person_id}));
   const comp=await api.applyAssignments(data.composition_id,{
    assignments, target, name:target==='new'?`${songName} - propuesta`:songName});
   setData(null);
   onApplied(comp);
  }catch(e:any){ setError(e?.message||'No se pudo aplicar la propuesta.'); }
  finally{ setApplying(false); }
 };

 const board=Object.values(data?.slots.reduce((groups:Record<string,SlotProposal[]>,slot)=>{
  (groups[slot.marimba_name]=groups[slot.marimba_name]||[]).push(slot);
  return groups;
 },{})||{});

 if(!data) return (
  <div className="proposal">
   <p className="hint">El motor propondrá personas para los puestos de las marimbas
    que ya tienes colocadas. No se creará ni moverá ninguna marimba.</p>
   {!hasMarimbas&&<p className="hint">Para proponer puestos primero agrega una marimba en el lienzo.</p>}
   <button className="primary" onClick={calcular} disabled={busy||!songId||!hasMarimbas}>
    {busy?'Calculando…':'Proponer distribución'}
   </button>
   {error&&<p className="error">{error}</p>}
  </div>
 );

 return (
  <div className="proposal">
   <div className="proposal-summary">
    <strong>{data.changed}</strong> cambios · <strong>{data.unchanged}</strong> sin cambio
   </div>

   <section className="proposal-board" aria-label="Vista previa del lienzo propuesto">
    <div className="proposal-board-title">Vista previa en el lienzo</div>
    <div className="proposal-board-grid">
     {board.map(slots=>(
      <article className="proposal-board-marimba" key={slots[0]?.marimba_name}>
       <strong>{slots[0]?.marimba_name}</strong>
       <small>{slots.length} puestos</small>
       <div className="proposal-board-slots">
        {slots.map(slot=>(
         <div className={'proposal-slot '+(slot.changed?'changed':'')} key={slot.slot_id}>
          <span>{slot.position_type}</span>
          <b>{slot.proposed_name||'Vacío'}</b>
         </div>
        ))}
       </div>
      </article>
     ))}
    </div>
   </section>

   <table className="proposal-table">
    <thead><tr><th>Puesto</th><th>Ahora</th><th>Propuesto</th></tr></thead>
    <tbody>
     {data.slots.map(f=>(
      <tr key={f.slot_id} className={f.changed?'row-change':''}>
       <td>{f.marimba_name} · {f.position_type}</td>
       <td className="muted">{f.occupied_by!=null?'ocupado':'vacío'}</td>
       <td className={f.changed?'prop-new':''}>{f.proposed_name??'—'}</td>
      </tr>
     ))}
    </tbody>
   </table>

   {data.unassigned.length>0&&(
    <p className="hint">Sin puesto asignado: {data.unassigned.map(u=>u.name).join(', ')}</p>
   )}

   <div className="proposal-actions">
    <fieldset className="proposal-target">
     <legend>¿Dónde aplicar los cambios?</legend>
     <label><input type="radio" name="proposal-target" checked={target==='current'} onChange={()=>setTarget('current')}/> Actualizar esta composición</label>
     <label><input type="radio" name="proposal-target" checked={target==='new'} onChange={()=>setTarget('new')}/> Crear una nueva versión</label>
    </fieldset>
    <button className="primary" onClick={aplicar} disabled={applying||data.slots.length===0}>
     {applying?'Aplicando…':target==='current'?`Aplicar en esta composición (${data.changed})`:`Crear nueva versión (${data.changed})`}
    </button>{' '}
    <button onClick={calcular} disabled={busy}>Recalcular</button>{' '}
    <button onClick={descartar} disabled={applying}>Rechazar propuesta</button>
   </div>
   {error&&<p className="error">{error}</p>}
  </div>
 );
}
