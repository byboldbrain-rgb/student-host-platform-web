'use client';
import {useState} from 'react';
import {recordTrip} from './actions';
type Order={id:string;order_code:string;store_name_ar_snapshot:string};
type Rider={id:string;name:string;phone:string};
const input='block w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm';
export function TripForm({partner,date,request,orders,riders}:{partner:string;date:string;request:string;orders:Order[];riders:Rider[]}){
 const [rows,setRows]=useState([{key:0,order:'',amount:''}]);const [next,setNext]=useState(1);
 const [name,setName]=useState(''),[phone,setPhone]=useState(''),[bus,setBus]=useState(''),[delivery,setDelivery]=useState('');
 const [pending,setPending]=useState(false),[message,setMessage]=useState('');
 const cents=(v:string)=>Math.round((Number(v)||0)*100);
 const total=(rows.reduce((a,r)=>a+cents(r.amount),0)+cents(bus)+cents(delivery))/100;
 return <form dir="rtl" className="space-y-4 rounded-2xl border bg-white p-5" onSubmit={async e=>{e.preventDefault();if(pending)return;setPending(true);setMessage('');try{await recordTrip(new FormData(e.currentTarget));setMessage('تم تسجيل الرحلة. حدّث الصفحة لتسجيل رحلة أخرى.');}catch{setMessage('لم يتم التسجيل. راجع البيانات أو تكرار الطلب. حدّث التقرير قبل إعادة المحاولة.');setPending(false);}}}>
 <input type="hidden" name="partner" value={partner}/><input type="hidden" name="date" value={date}/><input type="hidden" name="request" value={request}/>
 <h2 className="text-xl font-bold">تسجيل رحلة جديدة</h2>
 <label>مندوب سابق<select className={input} defaultValue="" onChange={e=>{const r=riders.find(x=>x.id===e.target.value);setName(r?.name??'');setPhone(r?.phone??'');}}><option value="">مندوب جديد / اختيار مندوب</option>{riders.map(r=><option key={r.id} value={r.id}>{r.name} · {r.phone}</option>)}</select></label>
 <div className="grid gap-3 md:grid-cols-2"><label>اسم المندوب<input className={input} name="name" value={name} onChange={e=>setName(e.target.value)} required maxLength={100}/></label><label>رقم الهاتف<input className={input} name="phone" value={phone} onChange={e=>setPhone(e.target.value)} required pattern="01[0-9]{9}" inputMode="tel"/></label></div>
 {rows.map((r,i)=><div key={r.key} className="grid gap-2 rounded-xl border p-3 md:grid-cols-[2fr_1fr_auto]"><label>الطلب<select name="order" required className={input} value={r.order} onChange={e=>setRows(old=>old.map(x=>x.key===r.key?{...x,order:e.target.value}:x))}><option value="">اختر الطلب</option>{orders.filter(o=>o.id===r.order||!rows.some(x=>x.order===o.id)).map(o=><option key={o.id} value={o.id}>{o.order_code} · {o.store_name_ar_snapshot}</option>)}</select></label><label>الفاتورة (ج)<input name="amount" required type="number" min="0" step=".01" className={input} value={r.amount} onChange={e=>setRows(old=>old.map(x=>x.key===r.key?{...x,amount:e.target.value}:x))}/></label>{i>0&&<button type="button" className="self-end p-2 text-red-700" onClick={()=>setRows(old=>old.filter(x=>x.key!==r.key))}>حذف</button>}</div>)}
 <button type="button" disabled={rows.length>=30} className="rounded-xl border px-4 py-2" onClick={()=>{setRows(old=>[...old,{key:next,order:'',amount:''}]);setNext(n=>n+1);}}>+ إضافة فاتورة</button>
 <div className="grid gap-3 md:grid-cols-2"><label>أجرة الميكروباص (ج)<input name="bus" required type="number" min="0" step=".01" value={bus} onChange={e=>setBus(e.target.value)} className={input}/></label><label>أجرة التوصيل — يدوي (ج)<input name="delivery" required type="number" min="0" step=".01" value={delivery} onChange={e=>setDelivery(e.target.value)} className={input}/></label></div>
 <p className="text-xl font-bold">إجمالي الرحلة: {total.toFixed(2)} ج</p><button disabled={pending} className="rounded-xl bg-blue-700 px-5 py-3 text-white disabled:opacity-50">حفظ الرحلة</button><p role="status">{message}</p></form>;
}
