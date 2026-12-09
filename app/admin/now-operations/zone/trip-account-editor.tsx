'use client';
import {useState} from 'react';
import type {ReactNode} from 'react';
import {Save} from 'lucide-react';
import {TripFormHeading,RiderFields,InvoiceFields,InvoiceSection,TransportFields,AdvanceField,TripTotals} from '@/app/admin/now/finance/delivery-partners/trip-form-ui';
import type {Trip,Invoice,Order} from './trip-data';
import c from './trip-desk.module.css';
import s from '@/app/admin/now/finance/delivery-partners/staff-dashboard.module.css';
export type KnownRider={id:string;partner_id:string;name:string;phone:string};
type Props={trip:Trip;live?:Trip;knownRiders:KnownRider[];available:Order[];headingActions?:ReactNode;pending:boolean;run:(action:string,id:string,data:Record<string,unknown>)=>Promise<void>};
const cents=(x:string|number)=>Math.round((Number(x)||0)*100);
export default function TripAccountEditor({trip:t,live,knownRiders,available,headingActions,pending,run}:Props){
 const early=['waiting','collecting'].includes(t.state),waiting=t.state==='waiting',closed=!!t.account?.closed;
 const [name,setName]=useState(t.pickup_name??''),[phone,setPhone]=useState(t.pickup_phone??'');
 const [lines,setLines]=useState<Invoice[]>(t.account?.invoices??t.account_draft?.invoices??t.orders.map(o=>({order_id:o.id,amount:''})));
 const [bus,setBus]=useState(String(t.account?.bus_fee??t.account_draft?.bus??'')),[delivery,setDelivery]=useState(String(t.account?.delivery_fee??t.account_draft?.delivery??'')),[advance,setAdvance]=useState(String(t.account?.rider_advance??t.account_draft?.advance??0));
 const [validation,setValidation]=useState(''),[adding,setAdding]=useState(false),[target,setTarget]=useState('');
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
 const initialLines=t.account?.invoices??t.account_draft?.invoices??t.orders.map(o=>({order_id:o.id,amount:''}));
 const dirty=JSON.stringify(lines)!==JSON.stringify(initialLines)||name!==(t.pickup_name??'')||phone!==(t.pickup_phone??'')||bus!==String(t.account?.bus_fee??t.account_draft?.bus??'')||delivery!==String(t.account?.delivery_fee??t.account_draft?.delivery??'')||advance!==String(t.account?.rider_advance??t.account_draft?.advance??0);
 return <div className={s.root}><section className={s.panel}><TripFormHeading title={t.pickup_name?'حساب '+t.pickup_name:'تسجيل رحلة جديدة'} description="سجّل المصروفات الفعلية للمندوب قبل حفظ الرحلة." actions={headingActions}/><form className={s.form} onSubmit={e=>{e.preventDefault();void save(!early)}}><fieldset className={s.form} disabled={pending||closed||changed}>
 <RiderFields riders={riders} name={name} phone={phone} setName={setName} setPhone={v=>setPhone(v.replace(/\D/g,'').slice(0,11))} locked={!waiting} required={false} hint={waiting?'اترك الاسم والرقم فارغين لو المندوب لسه مش معروف.':undefined}/>
 <InvoiceSection count={lines.length} canAdd={early&&lines.length<30} canManual={lines.length<30} onAdd={()=>setAdding(v=>!v)} onManual={()=>setLines(x=>[...x,{manual_store:'',receipt_ref:'',amount:''}])} extra={adding&&<div className={s.step}><label className={s.label}>إضافة أوردر مؤكد للرحلة<select className={s.input} value={target} onChange={e=>setTarget(e.target.value)}><option value="">{available.length?'اختر الطلب':'لا توجد طلبات جديدة متاحة'}</option>{available.map(o=><option key={o.id} value={o.id}>{o.order_code} · {o.store_name_ar_snapshot}</option>)}</select></label>{dirty?<p className={s.hint}>احفظ الفواتير الحالية أولًا، ثم افتح الحساب لإضافة الأوردر.</p>:<p className={s.hint}>بالتأكيد سيتم ضم الأوردر للرحلة وإظهار فاتورته عند إعادة فتح الحساب.</p>}<button type="button" className={s.secondary} disabled={dirty||!target||!available.some(o=>o.id===target)||pending} onClick={()=>{if(confirm('إضافة الأوردر إلى الرحلة الحالية؟'))void run('add',t.id,{orders:[target]})}}>تأكيد إضافة الأوردر</button></div>}>
 {lines.map((l,i)=><InvoiceFields key={l.id??l.order_id??'manual-'+i} id={'zone-'+t.id+'-'+i} index={i} row={{kind:l.order_id?'linked':'manual',order:l.order_id??'',manualStore:l.manual_store??'',receiptRef:l.receipt_ref??'',search:'',amount:l.amount}} orders={t.orders} locked={true} manualLocked={!!l.id&&!l.order_id} reference required={false} onChange={p=>patch(i,{...(p.amount!==undefined?{amount:p.amount}:{}),...(p.manualStore!==undefined?{manual_store:p.manualStore}:{}),...(p.receiptRef!==undefined?{receipt_ref:p.receiptRef}:{})})} onRemove={!l.order_id&&!l.id?()=>setLines(x=>x.filter((_,n)=>n!==i)):undefined}/>)}
 </InvoiceSection>
 <TransportFields bus={bus} delivery={delivery} setBus={setBus} setDelivery={setDelivery} required={false}/>
 <AdvanceField advance={advance} setAdvance={setAdvance} total={gross} required={false}/>
 </fieldset>
 <TripTotals restaurant={invoices} bus={bus} delivery={delivery} advance={advance} provisional={early}/>
 {changed&&<p className={c.error} role="alert">تم تحديث الرحلة أو الحساب أثناء التسجيل. راجع التغييرات ثم أغلق النموذج وافتحه من جديد قبل الحفظ.</p>}
 {validation&&<p className={c.error} role="alert">{validation}</p>}
 {early&&<p className={s.hint}>المبالغ غير المكتملة تحفظ كمسودة حتى التسليم للميكروباص.</p>}
 <button type="submit" className={s.primary} disabled={pending||closed||changed}><Save size={16}/>{pending?'جاري الحفظ…':early?'حفظ الرحلة (مسودة)':'حفظ الرحلة'}</button>
 {!early&&!t.account_saved&&<button type="button" className={s.secondary} disabled={pending||closed||changed} onClick={()=>void save(false)}>حفظ مؤقت وإكمال لاحقًا</button>}
 </form></section></div>
}
