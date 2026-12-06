import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Delete, LoaderCircle, Orbit } from 'lucide-react';
import { useI18n } from '../i18n.ts';
import { balances, topUp, type Data, type StoreIssue } from '../store.ts';
import { Dialog, Notice } from './common.tsx';

export type TopUpAttempt = {id:string; cents:number};

const PIN_LENGTH=6;
const KEYS=[1,2,3,4,5,6,7,8,9,0];
const PAYMENT_DELAY=700;

export function TopUpPayment({attempt,data,close}: {attempt:TopUpAttempt;data:Data;close:(paid:boolean)=>void}) {
  const {t,money}=useI18n();
  const [entered,setEntered]=useState(0);
  const [issue,setIssue]=useState<StoreIssue|'topUpFailed'>(null);
  const count=useRef(0);
  const pending=useRef<{controller:AbortController;timer:number}|null>(null);
  const pinField=useRef<HTMLDivElement>(null);
  const done=useRef<HTMLButtonElement>(null);
  const credited=data.ledger.some(row=>row.id===attempt.id && row.type==='topup');
  const processing=entered===PIN_LENGTH && !credited;

  const cancelPending=useCallback(()=>{
    if (!pending.current) return;
    window.clearTimeout(pending.current.timer);
    pending.current.controller.abort();
    pending.current=null;
  },[]);

  useEffect(()=>{
    function leave() {
      cancelPending();
      count.current=0;
      setEntered(0);
    }
    window.addEventListener('pagehide',leave);
    return ()=>{
      window.removeEventListener('pagehide',leave);
      cancelPending();
    };
  },[cancelPending]);

  useEffect(()=>{
    const frame=requestAnimationFrame(()=> (credited?done.current:pinField.current)?.focus({preventScroll:true}));
    return ()=>cancelAnimationFrame(frame);
  },[credited,issue]);

  function dismiss() {
    cancelPending();
    close(credited);
  }

  // Only the number of key presses is needed for a simulated payment.
  function addDigit() {
    if(credited || count.current===PIN_LENGTH)return;
    setIssue(null);
    count.current++;
    setEntered(count.current);
    if(count.current<PIN_LENGTH)return;
    const controller=new AbortController();
    const timer=window.setTimeout(async ()=>{
      let problem:StoreIssue|'topUpFailed';
      try {problem=await topUp(attempt.cents,attempt.id,controller.signal);}
      catch {problem='topUpFailed';}
      if(controller.signal.aborted)return;
      pending.current=null;
      if(problem) {
        count.current=0;
        setEntered(0);
        setIssue(problem);
      }
    },PAYMENT_DELAY);
    pending.current={controller,timer};
  }

  function deleteDigit() {
    if(credited || count.current===0 || count.current===PIN_LENGTH)return;
    count.current--;
    setEntered(count.current);
  }

  function keydown(event:KeyboardEvent<HTMLDivElement>) {
    if(event.ctrlKey || event.metaKey || event.altKey)return;
    if(/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      if(!event.repeat)addDigit();
    } else if(event.key==='Backspace' || event.key==='Delete') {
      event.preventDefault();
      deleteDigit();
    }
  }

  return <Dialog title={t(credited?'topUpPaid':'topUpConfirm')} close={dismiss}>
    <div className="wallet-payment" onKeyDown={keydown}>
      {credited ? <>
        <div className="topup-receipt" role="status">
          <span className="topup-success-mark" aria-hidden="true"><Check size={31} strokeWidth={2.45}/></span>
          <strong className="topup-charge">{money(attempt.cents,true)}</strong>
          <span>{t('topUpSuccess')}</span>
        </div>
        <div className="topup-balance"><span>{t('topUpBalance')}</span><strong>{money(balances(data).spendable,true)}</strong></div>
        <button type="button" className="primary-button" ref={done} onClick={dismiss}>{t('done')}</button>
      </> : <>
        <div className="topup-summary">
          <div className="topup-merchant">
            <span className="topup-merchant-mark" aria-hidden="true"><Orbit size={21}/></span>
            <div><small>{t('topUpPayee')}</small><strong>WarpGo</strong></div>
          </div>
          <div className="topup-summary-amount"><span>{t('topUpCharge')}</span><strong className="topup-charge">{money(attempt.cents,true)}</strong></div>
        </div>
        <div className="topup-entry">
          {processing ?
            <div className="topup-processing" role="status"><LoaderCircle size={17} aria-hidden="true"/>{t('topUpProcessing')}</div> :
            <strong className="topup-pin-label">{t('topUpPin')}</strong>}
          <div className="topup-pin" ref={pinField} tabIndex={0} role="group" aria-label={t('topUpPin')}>
            {Array.from({length:PIN_LENGTH},(_,index)=><span key={index} data-filled={index<entered} aria-hidden="true"/>)}
            <span className="sr-only" aria-live="polite">{t('topUpPinCount',{count:entered})}</span>
          </div>
        </div>
        {issue && <Notice>{t(issue)}</Notice>}
        <div className="topup-keypad" role="group" aria-label={t('topUpKeypad')}>
          {KEYS.map(digit=><button key={digit} type="button" disabled={processing} onClick={addDigit}>{digit}</button>)}
          <button type="button" className="topup-delete" aria-label={t('topUpDelete')} disabled={processing||entered===0} onClick={deleteDigit}>
            <Delete size={22} aria-hidden="true"/>
          </button>
        </div>
        <button type="button" className="text-button topup-cancel" onClick={dismiss}>{t('cancel')}</button>
        <p className="topup-simulation-note">{t('topUpPinWarning')}</p>
      </>}
    </div>
  </Dialog>;
}
