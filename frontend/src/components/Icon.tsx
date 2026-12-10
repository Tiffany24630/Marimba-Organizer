type IconName='edit'|'trash'|'lock'|'unlock'|'warning'|'close'|'check'|'menu'|'home'|'user'|'settings'|'logout'|'undo'|'redo'|'plus'|'minus'|'maximize'|'search'|'arrow-up'|'arrow-down'|'arrow-left'|'arrow-right';
export default function Icon({name,size=16}:{name:IconName;size?:number}){
 const common={width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round' as const,strokeLinejoin:'round' as const,ariaHidden:true};
 if(name==='edit')return <svg {...common}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>;
 if(name==='trash')return <svg {...common}><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 15H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>;
 if(name==='warning')return <svg {...common}><path d="m10.3 3.8-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.2l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg>;
 if(name==='close')return <svg {...common}><path d="m6 6 12 12M18 6 6 18"/></svg>;
 if(name==='check')return <svg {...common}><path d="m5 12 4 4L19 6"/></svg>;
 if(name==='menu')return <svg {...common}><path d="M4 6h16M4 12h16M4 18h16"/></svg>;
 if(name==='home')return <svg {...common}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M9 21v-6h6v6"/></svg>;
 if(name==='user')return <svg {...common}><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>;
 if(name==='settings')return <svg {...common}><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/><circle cx="12" cy="12" r="4"/></svg>;
 if(name==='logout')return <svg {...common}><path d="M10 17l5-5-5-5M15 12H3"/><path d="M14 4h5v16h-5"/></svg>;
 if(name==='undo')return <svg {...common}><path d="M9 14 4 9l5-5"/><path d="M4 9h9a7 7 0 1 1 0 14h-2"/></svg>;
 if(name==='redo')return <svg {...common}><path d="m15 14 5-5-5-5"/><path d="M20 9h-9a7 7 0 1 0 0 14h2"/></svg>;
 if(name==='plus')return <svg {...common}><path d="M12 5v14M5 12h14"/></svg>;
 if(name==='minus')return <svg {...common}><path d="M5 12h14"/></svg>;
 if(name==='maximize')return <svg {...common}><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5"/></svg>;
 if(name==='search')return <svg {...common}><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg>;
 if(name==='arrow-up')return <svg {...common}><path d="m5 12 7-7 7 7M12 5v14"/></svg>;
 if(name==='arrow-down')return <svg {...common}><path d="m5 12 7 7 7-7M12 19V5"/></svg>;
 if(name==='arrow-left')return <svg {...common}><path d="m12 5-7 7 7 7M5 12h14"/></svg>;
 if(name==='arrow-right')return <svg {...common}><path d="m12 5 7 7-7 7M19 12H5"/></svg>;
 return <svg {...common}><rect x="4" y="10" width="16" height="10" rx="2"/><path d={name==='lock'?'M8 10V7a4 4 0 0 1 8 0v3':'M8 10V7a4 4 0 0 1 7-2'}/></svg>;
}
