import { useEffect,useId,useRef,type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronRight, Orbit, X } from 'lucide-react';
import { useI18n } from '../i18n.ts';

export function Brand({onClick}: {onClick:()=>void}) {
  return <button type="button" className="brand" onClick={onClick} aria-label="WarpGo 躍行">
    <span className="brand-mark"><Orbit size={24} strokeWidth={2.25}/></span><span>WarpGo<span className="brand-zh">躍行</span></span>
  </button>;
}
export function Dialog({title,children,close,back,wide}: {title:string;children:ReactNode;close:()=>void;back?:()=>void;wide?:boolean}) {
  const {t} = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => {if (el?.open) el.close();};
  },[]);
  return <dialog ref={ref} className={'dialog ' + (wide?'dialog-wide':'')} aria-labelledby={titleId}
    onCancel={event=>{event.preventDefault();close();}} onClick={event=>{if(event.target===event.currentTarget) close();}}>
    <div className="dialog-body">
      <header className="dialog-header">
        {back && <button type="button" className="icon-button" aria-label={t('back')} onClick={back}><ArrowLeft size={20}/></button>}
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label={t('close')} onClick={close}><X size={21}/></button>
      </header>
      <div className="dialog-scroll">{children}</div>
    </div>
  </dialog>;
}
export function Values({rows}: {rows: [ReactNode,ReactNode][]}) {
  return <dl className="values">{rows.map(([label,value],index)=><div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
export function ListButton({icon,title,sub,end,onClick,disabled}: {
  icon?:ReactNode;title:ReactNode;sub?:ReactNode;end?:ReactNode;onClick:()=>void;disabled?:boolean;
}) {
  return <button type="button" className="row-button" onClick={onClick} disabled={disabled}>
    {icon && <span className="row-icon">{icon}</span>}
    <span className="row-text"><strong>{title}</strong>{sub && <small>{sub}</small>}</span>
    {end ?? <ChevronRight className="row-chevron" size={17}/>}
  </button>;
}
export function Chip({children,onClick,selected}: {children:ReactNode;onClick:()=>void;selected?:boolean}) {
  return <button type="button" className={'chip '+(selected?'chip-selected':'')} aria-pressed={selected} onClick={onClick}>{children}</button>;
}
export function Notice({children,good=false}: {children:ReactNode;good?:boolean}) {
  return <div className={'notice '+(good?'notice-good':'')} role={good?'status':'alert'}>{good&&<Check size={16}/>}<span>{children}</span></div>;
}
