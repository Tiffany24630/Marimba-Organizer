import {useState} from 'react';
import {api} from '../lib/api';
import {useComposition,isReadOnly} from '../store/composition';
import type {MarimbaElement} from '../types';
import Icon from './Icon';

export default function MarimbaPanel({onAddTemplate}:{onAddTemplate:(name:string,positions:string[])=>void}){
 const elements=useComposition(s=>s.elements);
 const selectedId=useComposition(s=>s.selectedId);
 const selectedSlot=useComposition(s=>s.selectedSlot);
 const focus=useComposition(s=>s.focus);
 const selectSlot=useComposition(s=>s.selectSlot);
 const toggleLock=useComposition(s=>s.toggleLock);
 const addPosition=useComposition(s=>s.addPosition);
 const [addingFor,setAddingFor]=useState<string|null>(null);
 const [newPosition,setNewPosition]=useState('');
 const readOnly=isReadOnly();
 const marimbas=elements.filter((e):e is MarimbaElement=>e.type==='marimba');
 return (
  <div className="marimba-panel">
   <div className="pp-group">
    <h3>En el lienzo ({marimbas.length})</h3>
    {marimbas.length===0&&<p className="hint">Sin marimbas. Agrega una desde las plantillas de abajo.</p>}
    {marimbas.map(m=>{
     const occ=m.positions.filter(p=>p.personId!=null).length;
     return (<>
      <div key={m.id} className={`mp-row ${selectedId===m.id?'sel':''} ${m.locked?'locked':''}`}>
       <button className="pp-main" onClick={()=>focus(m.id)}
        title="Clic para seleccionarla y centrar la vista en ella">
       <b>{m.locked&&<Icon name="lock"/>}{m.name}</b>
        <small>{m.positions.length} puestos · {occ} ocupados</small>
       </button>
       <button className="pp-act add-position"
        aria-label={`Agregar puesto a ${m.name}`} title={`Agregar puesto a ${m.name}`}
        disabled={m.locked||readOnly}
        onClick={()=>{setAddingFor(addingFor===m.id?null:m.id);setNewPosition('');}}>＋</button>
       <button className="pp-act lock"
        aria-label={m.locked?`Desbloquear ${m.name}`:`Bloquear ${m.name}`}
        title={m.locked?`${m.name} está bloqueada: clic para desbloquear`:`Bloquear ${m.name} (impide moverla, editar sus puestos y asignar)`}
        onClick={()=>toggleLock(m.id)}><Icon name={m.locked?'lock':'unlock'}/></button>
      </div>
      {addingFor===m.id&&<div className="mp-add-position">
       <input autoFocus value={newPosition} onChange={e=>setNewPosition(e.target.value)} placeholder="Ej. Primera" aria-label={`Nombre del nuevo puesto para ${m.name}`}
        onKeyDown={e=>{if(e.key==='Enter'&&newPosition.trim()){addPosition(m.id,newPosition);setNewPosition('');setAddingFor(null);}}}/>
       <button className="primary" disabled={!newPosition.trim()||m.locked||readOnly} onClick={()=>{addPosition(m.id,newPosition);setNewPosition('');setAddingFor(null);}}>Agregar</button>
      </div>}
     </>);
    })}
    {marimbas.length>0&&(
     <div className="mp-slots">
      {marimbas.map(m=>{
       // UX-4: UN boton por tipo de puesto, con la cantidad. Antes se generaba
       // un chip por puesto y con muchas marimbas se desbordaban y se trababan.
       const byType:Record<string,{total:number;free:number;ids:string[];first:number}>= {};
       m.positions.forEach((p,i)=>{
        const t=byType[p.type]||(byType[p.type]={total:0,free:0,ids:[],first:i});
        t.total+=1;
        if(p.personId==null)t.free+=1;
        t.ids.push(p.id);
       });
       return (
        <div className="mp-group" key={m.id}>
         <span className="mp-group-name">{m.locked&&<Icon name="lock"/>}{m.name}</span>
         <div className="chips">
          {Object.keys(byType).map(t=>(
           <button key={t} className={`chip slot ${byType[t].free===0?'full':''}`}
            title={`${m.name}: ${byType[t].total} puesto(s) "${t}" · ${byType[t].free} libre(s) — toca para seleccionar el primero`}
            onClick={()=>selectSlot({marimbaId:m.id,positionId:byType[t].ids[0]})}>
            {t} <b>×{byType[t].total}</b>
           </button>
          ))}
         </div>
        </div>
       );
      })}
     </div>
    )}
    {marimbas.length>0&&<p className="hint">Toca un puesto para seleccionarlo y ver sus propiedades en el inspector. <Icon name="unlock"/>/<Icon name="lock"/> bloquea la marimba completa.</p>}
   </div>
   <div className="pp-group">
    <h3>Plantillas</h3>
    <TemplatePicker onAdd={onAddTemplate}/>
   </div>
  </div>
 );
}

function TemplatePicker({onAdd}:{onAdd:(name:string,positions:string[])=>void}){
 const [open,setOpen]=useState(false);
 const [list,setList]=useState<{id:number;name:string;positions:string[]}[]|null>(null);
 return (
  <>
   <button className="pp-item tpl-toggle" onClick={async()=>{
    if(!list)setList(await api.templates());
    setOpen(v=>!v);
   }}>＋ Nueva marimba (plantilla) {open?'▾':'▸'}</button>
   {open&&list&&list.map(t=>(
    <button key={t.id} className="pp-item" onClick={()=>onAdd(t.name,t.positions)}>
     <b>+ {t.name}</b><small>{t.positions.length} puestos · {t.positions.join(', ')}</small>
    </button>
   ))}
  </>
 );
}
