'use client';
import { useState } from 'react';
import { Plus, Trash2, CheckCircle2, Save, Receipt, UserRound, Bike } from 'lucide-react';
import {recordTrip} from './actions';
import styles from './staff-dashboard.module.css';

type Order={id:string;order_code:string;store_name_ar_snapshot:string};
type Rider={id:string;name:string;phone:string};
const cents=(v:string)=>Math.round((Number(v)||0)*100);
const format=(v:number)=>(v/100).toLocaleString('en-EG',{minimumFractionDigits:2,maximumFractionDigits:2});
export function TripForm({partner,date,request,orders,riders}:{partner:string;date:string;request:string;orders:Order[];riders:Rider[]}){
 const [rows,setRows]=useState([{key:0,order:'',amount:'',search:''}]);const [next,setNext]=useState(1);
 const [name,setName]=useState(''),[phone,setPhone]=useState(''),[bus,setBus]=useState(''),[delivery,setDelivery]=useState('');
 const [pending,setPending]=useState(false),[saved,setSaved]=useState(false),[message,setMessage]=useState('');
 const restaurant=rows.reduce((a,r)=>a+cents(r.amount),0),total=restaurant+cents(bus)+cents(delivery);
 const update=(key:number,patch:Partial<{order:string;amount:string;search:string}>)=>setRows(old=>old.map(x=>x.key===key?{...x,...patch}:x));
 return <section id="new-trip" className={styles.panel}>
 <div className={styles.head}><div className={styles.identity}><span className={styles.iconBox}><Plus size={20}/></span><div><h2>تسجيل رحلة جديدة</h2><p>سجّل المصروفات الفعلية للمندوب قبل حفظ الرحلة.</p></div></div></div>
 <form className={styles.form} onSubmit={async e=>{e.preventDefault();if(pending||saved)return;setPending(true);setMessage('');try{await recordTrip(new FormData(e.currentTarget));setSaved(true);setMessage('تم تسجيل الرحلة بنجاح. حدّث الصفحة إذا أردت تسجيل رحلة أخرى.');}catch{setMessage('لم يتم تأكيد الحفظ. راجع البيانات والتقرير قبل إعادة المحاولة.');}finally{setPending(false);}}}>
 <input type="hidden" name="partner" value={partner}/><input type="hidden" name="date" value={date}/><input type="hidden" name="request" value={request}/>
 <fieldset disabled={pending||saved} className={styles.form}>
 <div className={styles.step}><div className={styles.stepHeading}><span className={styles.stepNo}>1</span><UserRound size={17}/><strong>بيانات المندوب</strong></div>
 <label className={styles.label}>اختيار مندوب مسجل<select className={styles.input} defaultValue="" onChange={e=>{const r=riders.find(x=>x.id===e.target.value);setName(r?.name??'');setPhone(r?.phone??'');}}><option value="">مندوب جديد / اختيار مندوب</option>{riders.map(r=><option key={r.id} value={r.id}>{r.name} · {r.phone}</option>)}</select></label>
 <div className={styles.fields}><label className={styles.label}>اسم المندوب<input className={styles.input} name="name" value={name} onChange={e=>setName(e.target.value)} required maxLength={100} placeholder="الاسم"/></label><label className={styles.label}>رقم الهاتف<input className={styles.input} name="phone" value={phone} onChange={e=>setPhone(e.target.value)} required pattern="01[0-9]{9}" inputMode="tel" dir="ltr" placeholder="01XXXXXXXXX"/></label></div></div>
 <div className={styles.step}><div className={styles.head}><div className={styles.stepHeading}><span className={styles.stepNo}>2</span><Receipt size={17}/><strong>فواتير المطاعم</strong></div><span className={styles.hint}>{rows.length} فاتورة</span></div>
 {rows.map((r,i)=><div key={r.key} className={styles.invoice}><div className={styles.label}><label htmlFor={'search-'+r.key}>بحث عن الطلب {i+1}</label><input id={'search-'+r.key} className={styles.input} value={r.search} onChange={e=>update(r.key,{search:e.target.value})} placeholder="رقم الطلب أو المطعم"/><label htmlFor={'order-'+r.key}>الطلب</label><select id={'order-'+r.key} name="order" required className={styles.input} value={r.order} onChange={e=>update(r.key,{order:e.target.value})}><option value="">اختر الطلب</option>{orders.filter(o=>o.id===r.order||(!rows.some(x=>x.order===o.id)&&(o.order_code+' '+o.store_name_ar_snapshot).toLowerCase().includes(r.search.trim().toLowerCase()))).map(o=><option key={o.id} value={o.id}>{o.order_code} · {o.store_name_ar_snapshot}</option>)}</select></div><label className={styles.label}>قيمة الفاتورة (ج)<input name="amount" required type="number" min="0" step=".01" className={styles.input} value={r.amount} placeholder="0.00" onChange={e=>update(r.key,{amount:e.target.value})}/></label>{i>0&&<button type="button" aria-label={'حذف الفاتورة '+(i+1)} className={styles.remove} onClick={()=>setRows(old=>old.filter(x=>x.key!==r.key))}><Trash2 size={17}/></button>}</div>)}
 <div><button type="button" disabled={rows.length>=30} className={styles.secondary} onClick={()=>{setRows(old=>[...old,{key:next,order:'',amount:'',search:''}]);setNext(n=>n+1);}}><Plus size={16}/> إضافة فاتورة</button></div></div>
 <div className={styles.step}><div className={styles.stepHeading}><span className={styles.stepNo}>3</span><Bike size={17}/><strong>تكاليف النقل والتوصيل</strong></div><div className={styles.fields}><label className={styles.label}>أجرة الميكروباص (ج)<input name="bus" required type="number" min="0" step=".01" value={bus} onChange={e=>setBus(e.target.value)} className={styles.input} placeholder="0.00"/></label><label className={styles.label}>أجرة التوصيل (ج) — يدوي<input name="delivery" required type="number" min="0" step=".01" value={delivery} onChange={e=>setDelivery(e.target.value)} className={styles.input} placeholder="0.00"/></label></div><p className={styles.hint}>أدخل المبلغ المدفوع فعلياً، بما في ذلك صفر إذا لم توجد تكلفة.</p></div>
 </fieldset>
 <div className={styles.preview}><div className={styles.costRow}><span>إجمالي الفواتير</span><b dir="ltr">{format(restaurant)} EGP</b></div><div className={styles.costRow}><span>الميكروباص</span><b dir="ltr">{format(cents(bus))} EGP</b></div><div className={styles.costRow}><span>أجرة التوصيل</span><b dir="ltr">{format(cents(delivery))} EGP</b></div><div className={styles.previewTotal}><span>إجمالي الرحلة</span><span className={styles.money}>{format(total)} <small className={styles.unit}>EGP</small></span></div></div>
 <button type="submit" disabled={pending||saved} className={styles.primary}>{saved?<CheckCircle2 size={18}/>:<Save size={18}/>} {saved?'تم الحفظ':pending?'جارٍ تسجيل الرحلة…':'حفظ الرحلة'}</button>
 {message&&<p role="status" data-success={saved} className={styles.message}>{message}</p>}
 </form></section>;
}
