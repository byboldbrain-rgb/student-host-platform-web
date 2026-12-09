'use client';
import {useState} from 'react';
import {Plus,Save,Trash2,UserRound,Receipt,Truck,Wallet} from 'lucide-react';
import type {Trip,Invoice} from './trip-data';
import c from './trip-desk.module.css';
import s from '@/app/admin/now/finance/delivery-partners/staff-dashboard.module.css';
export type KnownRider={id:string;partner_id:string;name:string;phone:string};
type Props={trip:Trip;live?:Trip;knownRiders:KnownRider[];pending:boolean;run:(action:string,id:string,data:Record<string,unknown>)=>Promise<void>};
const cents=(x:string|number)=>Math.round((Number(x)||0)*100);
const money=(n:number)=>(n/100).toFixed(2)+' ج';
const step=(n:number,title:string,Icon:typeof UserRound)=><div className={s.stepHeading}><span className={s.stepNo}>{n}</span><Icon size={15}/><strong>{title}</strong></div>;
export default function TripAccountEditor({trip:t,live,knownRiders,pending,run}:Props){
 const early=['waiting','collecting'].includes(t.state),waiting=t.state==='waiting',closed=!!t.account?.closed;
 const [name,setName]=useState(t.pickup_name??''),[phone,setPhone]=useState(t.pickup_phone??'');
 const [lines,setLines]=useState<Invoice[]>(t.account?.invoices??t.account_draft?.invoices??t.orders.map(o=>({order_id:o.id,amount:''})));
 const [bus,setBus]=useState(String(t.account?.bus_fee??t.account_draft?.bus??'')),[delivery,setDelivery]=useState(String(t.account?.delivery_fee??t.account_draft?.delivery??'')),[advance,setAdvance]=useState(String(t.account?.rider_advance??t.account_draft?.advance??0));
 const [validation,setValidation]=useState('');
 const riders=knownRiders.filter(r=>r.partner_id===t.partner_id);
 const changed=!live||live.state!==t.state||live.draft_revision!==t.draft_revision||live.account?.revision!==t.account?.revision||!!live.account?.closed!==closed;
 const invoices=lines.reduce((n,l)=>n+cents(l.amount),0),gross=invoices+cents(bus)+cents(delivery),net=gross-cents(advance);
 const patch=(i:number,v:Partial<Invoice>)=>setLines(x=>x.map((l,n)=>n===i?{...l,...v}:l));
 const save=async(final:boolean)=>{setValidation('');if(changed||closed||pending)return;
 if(waiting&&(name.trim()||phone.trim())&&(name.trim().length<2||!/^01[0-9]{9}$/.test(phone.trim()))){setValidation('اكتب اسم المندوب ورقم هاتفه الصحيح معًا، أو اتركهما فارغين.');return;}
 const valid=(v:string)=>v===''||/^\d{1,10}(\.\d{1,2})?$/.test(v);
 if([bus,delivery,advance,...lines.map(l=>l.amount)].some(v=>!valid(v))){setValidation('راجع المبالغ، يجب ألا تكون سالبة أو أكثر من منزلتين عشريتين.');return;}
 if(final&&(lines.some(l=>l.amount==='')||[bus,delivery,advance].some(v=>v==='')||net<0)){setValidation('استكمل جميع المبالغ قبل اعتماد الحساب.');return;}
 if(lines.some(l=>!l.order_id&&!l.id&&(!l.manual_store?.trim()||!l.receipt_ref?.trim()))){setValidation('اكتب اسم المطعم ومرجع كل فاتورة يدوية.');return;}
 await run(final?'account':'account_editor',t.id,{invoices:lines,bus,delivery,advance,revision:t.account?.revision??null,draft_revision:t.draft_revision??0,...(!final&&waiting?{pickup_name:name.trim(),pickup_phone:phone.trim()}:{})});
 };
 return <div className={s.root+' '+c.accountForm}><form className={s.form} onSubmit={e=>{e.preventDefault();void save(!early)}}><fieldset className={s.form} disabled={pending||closed||changed}>
 <section className={s.step}>{step(1,'بيانات المندوب',UserRound)}
 {waiting?<><label className={s.label}>اختيار مندوب مسجل<select className={s.input} value={riders.find(r=>r.phone===phone)?.id??''} onChange={e=>{const r=riders.find(r=>r.id===e.target.value);setName(r?.name??'');setPhone(r?.phone??'')}}><option value="">مندوب جديد / اختيار مندوب</option>{riders.map(r=><option key={r.id} value={r.id}>{r.name} · {r.phone}</option>)}</select></label><div className={s.fields}><label className={s.label}>اسم المندوب<input className={s.input} value={name} maxLength={100} onChange={e=>setName(e.target.value)} placeholder="اسم المندوب"/></label><label className={s.label}>رقم الهاتف<input className={s.input} type="tel" dir="ltr" value={phone} maxLength={11} onChange={e=>setPhone(e.target.value.replace(/\D/g,''))} placeholder="01XXXXXXXXX"/></label></div><p className={s.hint}>تسجيل الاسم والرقم مع حفظ الفواتير يعيّن المندوب للرحلة. اتركهما فارغين لو لسه مش معروف.</p></>:<div className={s.fields}><label className={s.label}>اسم المندوب<input className={s.input} value={name} readOnly/></label><label className={s.label}>رقم الهاتف<input className={s.input} dir="ltr" value={phone} readOnly/></label></div>}
 </section>
 <section className={s.step}><div className={s.head}>{step(2,'فواتير المطاعم',Receipt)}<small className={s.hint}>{lines.length} فاتورة</small></div>
 {lines.map((l,i)=>{const o=t.orders.find(o=>o.id===l.order_id);return <div key={l.id??l.order_id??'manual-'+i} className={c.accountInvoice}><label className={s.label}>نوع الفاتورة<div className={c.invoiceType}>{l.order_id?'طلب مسجل على السيستم':'فاتورة يدوية'}</div></label>
 {l.order_id?<label className={s.label}>الأوردر<div className={c.invoiceType}><b>{o?.store_name_ar_snapshot??'أوردر'}</b><small dir="ltr">{o?.order_code}</small></div></label>:l.id?<label className={s.label}>المطعم<div className={c.invoiceType}>{l.manual_store}</div></label>:<><label className={s.label}>اسم المطعم<input className={s.input} value={l.manual_store??''} maxLength={120} onChange={e=>patch(i,{manual_store:e.target.value})}/></label><label className={s.label}>رقم / مرجع الفاتورة<input className={s.input} value={l.receipt_ref??''} maxLength={100} onChange={e=>patch(i,{receipt_ref:e.target.value})}/></label></>}
 <label className={s.label}>قيمة الفاتورة (ج)<input className={s.input} type="number" min="0" step=".01" value={l.amount} placeholder="0.00" onChange={e=>patch(i,{amount:e.target.value})}/></label>{!l.order_id&&!l.id&&<button type="button" className={s.textButton} onClick={()=>setLines(x=>x.filter((_,n)=>n!==i))}><Trash2 size={14}/> حذف الفاتورة</button>}</div>})}
 <button type="button" className={s.secondary} disabled={lines.length>=30} onClick={()=>setLines(x=>[...x,{manual_store:'',receipt_ref:'',amount:''}])}><Plus size={15}/> فاتورة يدوية</button><p className={s.hint}>أوردرات الرحلة مضافة تلقائيًا مرة واحدة. لتضم أوردرًا جديدًا استخدم إضافة لرحلة موجودة من قسم الطلبات.</p></section>
 <section className={s.step}>{step(3,'تكاليف النقل والتوصيل',Truck)}<div className={s.fields}><label className={s.label}>أجرة الميكروباص (ج)<input className={s.input} type="number" min="0" step=".01" placeholder="0.00" value={bus} onChange={e=>setBus(e.target.value)}/></label><label className={s.label}>أجرة المندوب (ج)<input className={s.input} type="number" min="0" step=".01" placeholder="0.00" value={delivery} onChange={e=>setDelivery(e.target.value)}/></label></div></section>
 <section className={s.step}>{step(4,'المبلغ الذي استلمه المندوب منك',Wallet)}<label className={s.label}>المبلغ المستلم (ج)<input className={s.input} type="number" min="0" step=".01" value={advance} onChange={e=>setAdvance(e.target.value)}/></label><p className={s.hint}>يُخصم من إجمالي المستحقات.</p></section>
 </fieldset>
 <div className={s.preview}>{[{name:'إجمالي الفواتير',n:invoices},{name:'الميكروباص',n:cents(bus)},{name:'أجرة المندوب',n:cents(delivery)},{name:'إجمالي المصروفات',n:gross},{name:'استلمه المندوب (خصم)',n:-cents(advance)}].map(x=><div className={s.costRow} key={x.name}><span>{x.name}</span><b>{money(x.n)}</b></div>)}<div className={s.previewTotal}><span>{early?'صافي المستحق المبدئي':'صافي المستحق'}</span><strong className={s.money}>{money(net)}</strong></div></div>
 {changed&&<p className={c.error} role="alert">تم تحديث الرحلة أو الحساب أثناء التسجيل. راجع التغييرات ثم أغلق النموذج وافتحه من جديد قبل الحفظ.</p>}
 {validation&&<p className={c.error} role="alert">{validation}</p>}
 {early&&<p className={s.hint}>المبالغ غير المكتملة تحفظ كمسودة حتى التسليم للميكروباص.</p>}
 <button type="submit" className={s.primary} disabled={pending||closed||changed}><Save size={16}/>{pending?'جاري الحفظ…':early?(waiting&&name.trim()&&phone.trim()?'حفظ المندوب والفواتير':'حفظ الفواتير'):'حفظ الحساب'}</button>
 {!early&&!t.account_saved&&<button type="button" className={s.secondary} disabled={pending||closed||changed} onClick={()=>void save(false)}>حفظ مؤقت وإكمال لاحقًا</button>}
 </form></div>
}
