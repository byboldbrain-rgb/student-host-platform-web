'use client';
import {useEffect,useState} from 'react';
import {Bell,BellRing,LoaderCircle} from 'lucide-react';
import {zonePushStatus,enableZonePush,disableZonePush} from './push-actions';
import c from './trip-desk.module.css';
function supported(){return typeof window!=='undefined'&&'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window}
function key(v:string){const b=window.atob((v+'='.repeat((4-v.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,x=>x.charCodeAt(0))}
export default function ZonePushButton({onEndpointChange,rider=false}:{rider?:boolean;onEndpointChange?:(endpoint:string)=>void}){
 const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;async function load(){if(!supported())return;try{const reg=await navigator.serviceWorker.register('/sw.js');const sub=await reg.pushManager.getSubscription();if(live&&sub)onEndpointChange?.(sub.endpoint);if(sub&&Notification.permission==='granted'){const on=await zonePushStatus(sub.endpoint);if(live)setEnabled(on)}}catch{}}void load();return()=>{live=false}},[onEndpointChange]);
 async function toggle(){
  if(busy)return;setBusy(true);setMessage('');setFailed(false);
  try{
   if(!supported())throw Error(/iPhone|iPad|iPod/.test(navigator.userAgent)?'على iPhone أضف الموقع إلى الشاشة الرئيسية وافتحه من الأيقونة، ثم فعّل الإشعارات.':'المتصفح لا يدعم إشعارات Web Push.');
   const pub=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
   if(!pub)throw Error('إعداد الإشعارات غير متاح حاليًا.');
   if(!enabled&&await Notification.requestPermission()!=='granted')throw Error('اسمح بالإشعارات من إعدادات الجهاز أو المتصفح.');
   await navigator.serviceWorker.register('/sw.js');
   const reg=await navigator.serviceWorker.ready;
   let sub=await reg.pushManager.getSubscription();
   if(enabled){if(sub)await disableZonePush(sub.endpoint);setEnabled(false);setMessage('تم إيقاف إشعارات التشغيل على هذا الجهاز.');return}
   if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key(pub)});
   await enableZonePush(sub.toJSON());
   onEndpointChange?.(sub.endpoint);
   setEnabled(true);setMessage(rider?'تم تفعيل إشعارات الرحلات الجديدة على هذا الجهاز.':'تم تفعيل إشعارات الطلبات الجديدة على هذا الجهاز.');
   // Local confirmation only; does not imply a server push was delivered.
   try{await reg.showNotification('Navienty Now',{body:'تم تفعيل إشعارات التشغيل',tag:'zone-push-enabled',icon:'/icon-192.png',data:{url:rider?'/admin/now-operations/rider':'/admin/now-operations/zone'}})}catch{}
  }catch(e){setFailed(true);setMessage(e instanceof Error?e.message:'تعذر تفعيل الإشعارات.')}
  finally{setBusy(false)}
 }
 return <div className={c.profilePush}><button type="button" className={c.profileRow} disabled={busy} aria-pressed={enabled} aria-label={enabled?'إيقاف إشعارات الطلبات':'تفعيل إشعارات الطلبات'} onClick={()=>void toggle()}>{busy?<LoaderCircle size={20} className={c.pushSpin}/>:enabled?<BellRing size={20}/>:<Bell size={20}/>}<span>{rider?'إشعارات الرحلات الجديدة':'إشعارات الطلبات الجديدة'}</span><small>{busy?'جارٍ الحفظ…':enabled?'مفعّل':'غير مفعّل'}</small></button>{message&&<div className={c.profilePushMessage} data-error={failed} role={failed?'alert':'status'}><span>{message}</span><button type="button" aria-label="إغلاق الرسالة" onClick={()=>setMessage('')}>×</button></div>}</div>
}
