'use client';
import { useState } from 'react';
import {CheckCircle2,Save} from 'lucide-react';
import {TripFormHeading,RiderFields,InvoiceFields,InvoiceSection,TransportFields,AdvanceField,TripTotals} from './trip-form-ui';
import {recordTrip} from './actions';
import styles from './staff-dashboard.module.css';

type Order={id:string;order_code:string;store_name_ar_snapshot:string};
type Rider={id:string;name:string;phone:string};
const cents=(v:string)=>Math.round((Number(v)||0)*100);
export function TripForm({partner,date,request,orders,riders}:{partner:string;date:string;request:string;orders:Order[];riders:Rider[]}){
 const [rows,setRows]=useState([{key:0,order:'',amount:'',search:'',kind:'linked',manualStore:''}]);const [next,setNext]=useState(1);
 const [name,setName]=useState(''),[phone,setPhone]=useState(''),[bus,setBus]=useState(''),[delivery,setDelivery]=useState(''),[advance,setAdvance]=useState('0');
 const [pending,setPending]=useState(false),[saved,setSaved]=useState(false),[message,setMessage]=useState('');
 const restaurant=rows.reduce((a,r)=>a+cents(r.amount),0),total=restaurant+cents(bus)+cents(delivery),net=total-cents(advance);
 const update=(key:number,patch:Partial<{order:string;amount:string;search:string;kind:string;manualStore:string}>)=>setRows(old=>old.map(x=>x.key===key?{...x,...patch}:x));
 return <section id="new-trip" className={styles.panel}>
 <TripFormHeading/>
 <form className={styles.form} onSubmit={async e=>{e.preventDefault();if(pending||saved||net<0)return;setPending(true);setMessage('');try{await recordTrip(new FormData(e.currentTarget));setSaved(true);setMessage('تم تسجيل الرحلة بنجاح. حدّث الصفحة إذا أردت تسجيل رحلة أخرى.');}catch{setMessage('لم يتم تأكيد الحفظ. راجع البيانات والتقرير قبل إعادة المحاولة.');}finally{setPending(false);}}}>
 <input type="hidden" name="partner" value={partner}/><input type="hidden" name="date" value={date}/><input type="hidden" name="request" value={request}/>
 <fieldset disabled={pending||saved} className={styles.form}>
 <RiderFields riders={riders} name={name} phone={phone} setName={setName} setPhone={setPhone}/>
 <InvoiceSection count={rows.length} canAdd={rows.length<30} canManual={rows.length<30} onAdd={()=>{setRows(old=>[...old,{key:next,order:'',amount:'',search:'',kind:'linked',manualStore:''}]);setNext(n=>n+1)}} onManual={()=>{setRows(old=>[...old,{key:next,order:'',amount:'',search:'',kind:'manual',manualStore:''}]);setNext(n=>n+1)}}>
 {rows.map((r,i)=><InvoiceFields key={r.key} id={'partner-'+r.key} index={i} row={r} orders={orders.filter(o=>o.id===r.order||!rows.some(x=>x.order===o.id))} onChange={p=>update(r.key,p)} onRemove={i>0?()=>setRows(old=>old.filter(x=>x.key!==r.key)):undefined} hiddenFields/>)}
 </InvoiceSection>
 <TransportFields bus={bus} delivery={delivery} setBus={setBus} setDelivery={setDelivery}/>
 <AdvanceField advance={advance} setAdvance={setAdvance} total={total}/>
 </fieldset>
 <TripTotals restaurant={restaurant} bus={bus} delivery={delivery} advance={advance}/>
 <button type="submit" disabled={pending||saved||net<0} className={styles.primary}>{saved?<CheckCircle2 size={18}/>:<Save size={18}/>} {saved?'تم الحفظ':pending?'جارٍ تسجيل الرحلة…':'حفظ الرحلة'}</button>
 {net<0&&<p role="alert" data-success={false} className={styles.message}>المبلغ المستلم أكبر من إجمالي مصروفات الرحلة.</p>}
 {message&&<p role="status" data-success={saved} className={styles.message}>{message}</p>}
 </form></section>;
}
