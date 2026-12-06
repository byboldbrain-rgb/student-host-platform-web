'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Pencil, Save, X, Search, History} from 'lucide-react';
import type {EditableTrip} from '@/app/admin/delivery-partner/lib/data';
import {editPartnerTrip} from './actions';

const input='block w-full min-w-0 rounded-xl border border-[#d7e5d9] bg-white px-3 py-2.5 text-sm text-[#173326]';
const cents=(value:string|number)=>Math.round((Number(value)||0)*100);
const fmt=(n:number)=>(n/100).toLocaleString('en-EG',{minimumFractionDigits:2,maximumFractionDigits:2});
function EditForm({trip,partner,date,onCancel,onSaved}:{trip:EditableTrip;partner:string;date:string;onCancel:()=>void;onSaved:()=>void}){
 const [name,setName]=useState(trip.name),[phone,setPhone]=useState(trip.phone),[bus,setBus]=useState(String(trip.bus_fee)),[delivery,setDelivery]=useState(String(trip.delivery_fee));
 const [amounts,setAmounts]=useState(trip.invoices.map(i=>String(i.amount)));
 const [reason,setReason]=useState(''),[pending,setPending]=useState(false),[message,setMessage]=useState('');
 const old=trip.invoices.reduce((a,i)=>a+cents(i.amount),0)+cents(trip.bus_fee)+cents(trip.delivery_fee);
 const next=amounts.reduce((a,v)=>a+cents(v),0)+cents(bus)+cents(delivery);
 return <form className="space-y-4 rounded-xl border border-[#d7e5d9] bg-[#f7fbf7] p-4" onSubmit={async e=>{e.preventDefault();if(pending)return;setPending(true);setMessage('');try{await editPartnerTrip(new FormData(e.currentTarget));onSaved();}catch{setMessage('تعذر حفظ التعديل. قد تكون الرحلة عُدلت أو اليوم اتقفل. حدّث الحسابات وراجع الاسم ورقم الهاتف والمبالغ.');}finally{setPending(false);}}}>
 {Object.entries({trip:trip.id,partner,date,revision:String(trip.revision)}).map(([key,value])=><input key={key} type="hidden" name={key} value={value}/>)}
 <fieldset disabled={pending} className="space-y-4 min-w-0">
 <div className="grid gap-3 md:grid-cols-2"><label className="text-sm font-semibold">اسم المندوب<input name="name" required maxLength={100} className={input} value={name} onChange={e=>setName(e.target.value)}/></label><label className="text-sm font-semibold">رقم المندوب<input name="phone" required pattern="01[0-9]{9}" dir="ltr" inputMode="tel" className={input} value={phone} onChange={e=>setPhone(e.target.value)}/></label></div>
 <p className="text-xs text-[#64796b]">يمكن تصحيح المندوب المسؤول عن هذه الرحلة دون تغيير سجلات الرحلات الأخرى. عند اختيار رقم مسجل استخدم اسمه المسجل.</p>
 <div className="space-y-2"><h3 className="font-semibold">فواتير المطاعم</h3>{trip.invoices.map((i,index)=><label key={i.id} className="grid items-center gap-2 rounded-lg border border-[#e0eae2] bg-white p-3 sm:grid-cols-2"><span className="text-sm">{i.store}<small className="block text-slate-500" dir={i.manual?"rtl":"ltr"}>{i.manual?"فاتورة يدوية · "+i.code.slice(7,15):i.code}</small></span><input type="hidden" name="invoice" value={i.id}/><input name="amount" aria-label={'قيمة فاتورة '+i.code} type="number" min="0" max="9999999999.99" step=".01" required className={input} value={amounts[index]} onChange={e=>setAmounts(old=>old.map((v,j)=>j===index?e.target.value:v))}/></label>)}</div>
 <div className="grid gap-3 md:grid-cols-2"><label className="text-sm font-semibold">الميكروباص (ج)<input name="bus" type="number" min="0" max="9999999999.99" step=".01" required className={input} value={bus} onChange={e=>setBus(e.target.value)}/></label><label className="text-sm font-semibold">أجرة التوصيل (ج)<input name="delivery" type="number" min="0" max="9999999999.99" step=".01" required className={input} value={delivery} onChange={e=>setDelivery(e.target.value)}/></label></div>
 <div className="grid gap-3 rounded-xl bg-[#e5f8e6] p-4 sm:grid-cols-3">{[['قبل التعديل',old],['بعد التعديل',next],['فرق الحساب',next-old]].map(([label,value])=><div key={String(label)}><small className="block text-[#396747]">{label}</small><strong dir="ltr" className="text-lg tabular-nums">{fmt(Number(value))} EGP</strong></div>)}</div>
 <label className="block text-sm font-semibold">سبب التعديل<textarea name="reason" required maxLength={300} className={input} value={reason} onChange={e=>setReason(e.target.value)} placeholder="مثال: تصحيح قيمة فاتورة المطعم"/></label>
 </fieldset><div className="flex flex-wrap gap-2"><button type="submit" disabled={pending||!reason.trim()} className="inline-flex items-center gap-2 rounded-lg bg-[#237c45] px-4 py-2.5 font-semibold text-white disabled:opacity-50"><Save size={16}/>{pending?'جارٍ الحفظ…':'حفظ التعديلات'}</button><button type="button" disabled={pending} onClick={onCancel} className="inline-flex items-center gap-2 rounded-lg border bg-white px-4 py-2.5"><X size={16}/>إلغاء</button></div>
 {message&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{message}</p>}
 </form>
}
export function EditTrips({trips,partner,date}:{trips:EditableTrip[];partner:string;date:string}){
 const router=useRouter(),[query,setQuery]=useState(''),[editing,setEditing]=useState<string|null>(null),[message,setMessage]=useState('');
 const filtered=trips.filter(t=>(t.name+' '+t.phone+' '+t.invoices.map(i=>i.code+' '+i.store).join(' ')).toLowerCase().includes(query.trim().toLowerCase()));
 return <section id="edit-trips" className="print:hidden space-y-4 rounded-2xl border border-[#e0eae2] bg-white p-5 text-[#173326]">
 <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-xl font-bold"><Pencil size={19} color="#237c45"/> تعديل حسابات المناديب</h2><p className="text-sm text-[#64796b]">صحح مبالغ الرحلات المسجلة قبل التقفيل. يُسجل كل تعديل مع سببه واسم منفذه في سجل التدقيق.</p></div><label className="flex items-center gap-2"><Search size={17}/><input aria-label="بحث في الرحلات القابلة للتعديل" placeholder="المندوب أو رقم الطلب" className={input} value={query} onChange={e=>setQuery(e.target.value)}/></label></header>
 {message&&<p role="status" className="rounded-lg bg-[#e5f8e6] p-3 text-sm text-[#235e34]">{message}</p>}
 {!filtered.length&&<p className="rounded-xl bg-[#f5faf5] p-4 text-sm text-[#64796b]">لا توجد رحلات قابلة للتعديل مطابقة للبحث.</p>}
 {filtered.map(t=><div key={t.id} className="space-y-3 rounded-xl border border-[#e0eae2] p-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><strong>{t.name}</strong><small className="block text-[#64796b]">{new Date(t.created_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})} · {t.invoices.length} فاتورة</small>{t.revision>0&&<small className="inline-flex items-center gap-1 text-[#237c45]"><History size={13}/>تم التعديل {t.revision} مرة</small>}</div><strong dir="ltr">{fmt(t.invoices.reduce((a,i)=>a+cents(i.amount),0)+cents(t.bus_fee)+cents(t.delivery_fee))} EGP</strong>{editing!==t.id&&<button disabled={editing!==null} type="button" onClick={()=>{setMessage('');setEditing(t.id);}} className="inline-flex items-center gap-2 rounded-lg border border-[#cde8d0] bg-[#e9f8e9] px-3 py-2 text-sm font-semibold text-[#237c45] disabled:opacity-50"><Pencil size={16}/> تعديل</button>}</div>
 {editing===t.id&&<EditForm key={t.id+':'+t.revision} trip={t} partner={partner} date={date} onCancel={()=>setEditing(null)} onSaved={()=>{setEditing(null);setMessage('تم حفظ التعديل. يتم تحديث إجماليات الحسابات.');router.refresh();}}/>}</div>)}
 </section>
}
