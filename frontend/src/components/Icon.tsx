type IconName='edit'|'trash'|'lock'|'unlock'|'warning'|'close'|'check'|'menu';
export default function Icon({name,size=16}:{name:IconName;size?:number}){
 const common={width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round' as const,strokeLinejoin:'round' as const,ariaHidden:true};
 if(name==='edit')return <svg {...common}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>;
 if(name==='trash')return <svg {...common}><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 15H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>;
 if(name==='warning')return <svg {...common}><path d="m10.3 3.8-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.2l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg>;
 if(name==='close')return <svg {...common}><path d="m6 6 12 12M18 6 6 18"/></svg>;
 if(name==='check')return <svg {...common}><path d="m5 12 4 4L19 6"/></svg>;
 if(name==='menu')return <svg {...common}><path d="M4 6h16M4 12h16M4 18h16"/></svg>;
 return <svg {...common}><rect x="4" y="10" width="16" height="10" rx="2"/><path d={name==='lock'?'M8 10V7a4 4 0 0 1 8 0v3':'M8 10V7a4 4 0 0 1 7-2'}/></svg>;
}
