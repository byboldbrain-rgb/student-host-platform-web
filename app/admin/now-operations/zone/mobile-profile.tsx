'use client';
import {useActionState,useState,useEffect} from 'react';
import {UserRound,LockKeyhole,LogOut,ChevronDown,Bell,RefreshCw} from 'lucide-react';
import {changeOwnPassword,logoutOwnAccount,type ProfileResult} from './profile-actions';
import c from './trip-desk.module.css';
import ZonePushButton from './zone-push-button';
const initial:ProfileResult={ok:false,message:''};
export default function MobileProfile({staff,area,sound,toggleSound,refresh,canLeave,rider=false}:{rider?:boolean;staff:string;area:string;sound:boolean;toggleSound:()=>void;refresh:()=>void;canLeave:()=>boolean}){
 const [expanded,setExpanded]=useState(false),[endpoint,setEndpoint]=useState('');
 useEffect(()=>{if('serviceWorker'in navigator)void navigator.serviceWorker.getRegistration().then(r=>r?.pushManager.getSubscription()).then(s=>setEndpoint(s?.endpoint??'')).catch(()=>{})},[]);
 const [change,changeAction,changing]=useActionState(changeOwnPassword,initial);
 const [logout,logoutAction,leaving]=useActionState(logoutOwnAccount,initial);
 return <section className={c.mobileProfile} aria-label="الحساب">
 <div className={c.profileIdentity}><span className={c.profileAvatar}><UserRound size={28}/></span><div><h1>{staff}</h1><p>{rider?'مندوب التوصيل':'موظف التشغيل'} · {area}</p></div></div>
 <div className={c.profileGroup}>
 <button type="button" className={c.profileRow} aria-expanded={expanded} onClick={()=>setExpanded(x=>!x)}><LockKeyhole size={20}/><span>تغيير كلمة المرور</span><ChevronDown size={17} className={expanded?c.rotated:undefined}/></button>
 {expanded&&<form action={changeAction} className={c.passwordForm} onSubmit={e=>{if(!canLeave())e.preventDefault()}}><input type="hidden" name="push_endpoint" value={endpoint}/><label>كلمة المرور الحالية<input type="password" name="current" autoComplete="current-password" required disabled={changing}/></label><label>كلمة المرور الجديدة<input type="password" name="next" autoComplete="new-password" minLength={12} maxLength={72} required disabled={changing}/></label><label>تأكيد كلمة المرور الجديدة<input type="password" name="confirmation" autoComplete="new-password" minLength={12} maxLength={72} required disabled={changing}/></label><p>12 حرفًا على الأقل. بعد التغيير سجّل الدخول بكلمة المرور الجديدة.</p>{change.message&&<p role="alert" className={c.error}>{change.message}</p>}<button type="submit" className={c.primary} disabled={changing||leaving}>{changing?'جارٍ التغيير…':'حفظ كلمة المرور'}</button></form>}
 <ZonePushButton rider={rider} onEndpointChange={setEndpoint}/>
 <button type="button" className={c.profileRow} onClick={toggleSound} aria-pressed={sound}><Bell size={20}/><span>صوت التنبيه داخل الصفحة</span><small>{sound?'مفعّل':'غير مفعّل'}</small></button>
 <button type="button" className={c.profileRow} onClick={refresh}><RefreshCw size={20}/><span>تحديث البيانات</span></button>
 </div>
 <form action={logoutAction} onSubmit={e=>{if(!canLeave())e.preventDefault()}} className={c.profileGroup}><input type="hidden" name="push_endpoint" value={endpoint}/><button type="submit" className={c.profileLogout} disabled={leaving||changing}><LogOut size={20}/><span>{leaving?'جارٍ تسجيل الخروج…':'تسجيل الخروج'}</span></button>{logout.message&&<p role="alert" className={c.error}>{logout.message}</p>}</form>
 </section>
}
