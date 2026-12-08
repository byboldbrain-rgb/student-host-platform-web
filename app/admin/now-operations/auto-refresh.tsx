'use client';
import {useEffect,useTransition} from 'react';
import {useRouter} from 'next/navigation';
export default function OperationsAutoRefresh(){
 const router=useRouter();const [pending,startTransition]=useTransition();
 useEffect(()=>{
  let dirty=false;
  function edit(e:Event){if(e.target instanceof HTMLElement&&e.target.closest('form'))dirty=true;}
  function submitted(){dirty=false;}
  function tick(){const focused=document.activeElement;if(document.visibilityState!=='visible'||dirty||pending||focused?.matches('input,textarea,select,[contenteditable="true"]')||document.querySelector('dialog[open]'))return;startTransition(()=>router.refresh());}
  document.addEventListener('input',edit);document.addEventListener('change',edit);document.addEventListener('submit',submitted);
  const timer=window.setInterval(tick,15000);
  return()=>{window.clearInterval(timer);document.removeEventListener('input',edit);document.removeEventListener('change',edit);document.removeEventListener('submit',submitted);};
 },[router,pending,startTransition]);
 return null;
}