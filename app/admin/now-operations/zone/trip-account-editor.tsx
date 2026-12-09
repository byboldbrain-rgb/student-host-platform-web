'use client';
import {useState,useRef,useEffect} from 'react';
import type {ReactNode} from 'react';
import {Save} from 'lucide-react';
import {TripFormHeading,RiderFields,InvoiceFields,InvoiceSection,TransportFields,AdvanceField,TripTotals,type InvoiceRowValue} from '@/app/admin/now/finance/delivery-partners/trip-form-ui';
import type {Trip,Invoice,Order} from './trip-data';
import s from '@/app/admin/now/finance/delivery-partners/staff-dashboard.module.css';
export type KnownRider={id:string;partner_id:string;name:string;phone:string};
type Props={trip?:Trip;live?:Trip;knownRiders:KnownRider[];available:Order[];openTrips:Trip[];allTrips:Trip[];onOpenTrip:(trip:Trip)=>void;partners:{id:string;name:string}[];initialIds?:string[];headingActions?:ReactNode;onDirty:(dirty:boolean)=>void;pending:boolean;run:(action:string,id:string,data:Record<string,unknown>)=>Promise<void>};
type Row=InvoiceRowValue&{key:number;existing?:Invoice;bound?:boolean};
const cents=(v:string)=>Math.round((Number(v)||0)*100);
const blank=(key:number,kind='linked'):Row=>({key,kind,order:'',amount:'',search:'',manualStore:'',receiptRef:''});
export default function TripAccountEditor({trip:t,live,knownRiders,available,openTrips,allTrips,onOpenTrip,partners,initialIds=[],headingActions,onDirty,pending,run}:Props){
 const current=live??t;
 const early=!current||['waiting','collecting'].includes(current.state),canPost=!!current?.pickup_phone&&!!current.pickup_name&&current.state!=='waiting',closed=!!current?.account?.closed;
 const partner=t?.partner_id??'';
 const name=current?.pickup_name??'',phone=current?.pickup_phone??'';
 const [rows,setRows]=useState<Row[]>(()=>{const items=t?([...(t.account?.invoices??[]),...(t.account_draft?.invoices??[]).filter(l=>!l.order_id||!t.account?.invoices.some(i=>i.order_id===l.order_id)),...t.orders.filter(o=>!t.account?.invoices.some(i=>i.order_id===o.id)&&!t.account_draft?.invoices.some(i=>i.order_id===o.id)).map(o=>({order_id:o.id,amount:''} as Invoice))]):initialIds.map(id=>({order_id:id,amount:available.find(o=>o.id===id)?.pending_invoice??''} as Invoice));return items.length?items.map((l,i)=>({key:i,kind:l.order_id?'linked':'manual',order:l.order_id??'',amount:l.amount,search:'',manualStore:l.manual_store??'',receiptRef:l.receipt_ref??'',existing:l,bound:!!t&&!!l.order_id})): [blank(0)]});
 const next=useRef(rows.length);
 const [bus,setBus]=useState(String(t?.account_missing_costs?.includes('bus')?'':t?.account?.bus_fee??t?.account_draft?.bus??'')),[delivery,setDelivery]=useState(String(t?.account_missing_costs?.includes('delivery')?'':t?.account?.delivery_fee??t?.account_draft?.delivery??'')),[advance,setAdvance]=useState(String(t?.account_missing_costs?.includes('advance')?'':t?.account?.rider_advance??t?.account_draft?.advance??0));
 const [validation,setValidation]=useState('');
 const initial=useRef(JSON.stringify({rows,bus,delivery,advance}));
 const dirty=initial.current!==JSON.stringify({rows,bus,delivery,advance});
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false)},[dirty,onDirty]);
 const changed=!!t&&(!live||live.draft_revision!==t.draft_revision||live.account?.revision!==t.account?.revision||!!live.account?.closed!==!!t.account?.closed);
 const riders=knownRiders.filter(r=>r.partner_id===partner);
 const retained=allTrips.filter(x=>!x.account_saved&&['waiting','collecting','handoff','received'].includes(x.state)).flatMap(x=>x.orders.filter(o=>rows.some(r=>r.order===o.id)&&['confirmed','preparing','out_for_delivery'].includes(o.status)));
 const allOrders=t?t.orders:[...available,...retained.filter(o=>!available.some(a=>a.id===o.id))];
 // Existing open-trip orders are navigation choices, never new invoice lines.
 const existingTrips=new Map((t?[]:allTrips).filter(x=>x.id!==t?.id&&!x.account?.closed&&['waiting','collecting','handoff','received','completed'].includes(x.state)).flatMap(x=>x.orders.filter(o=>['confirmed','preparing','out_for_delivery','delivered'].includes(o.status)).map(o=>[o.id,x] as const)));
 const pickerOrders=[...allOrders.map(o=>o.status==='out_for_delivery'&&available.some(x=>x.id===o.id)?{...o,store_name_ar_snapshot:o.store_name_ar_snapshot+' — جاري التوصيل / بدون رحلة'}:o),...(early?Array.from(existingTrips.entries()).flatMap(([id,trip])=>{const order=trip.orders.find(o=>o.id===id);return order&&!allOrders.some(o=>o.id===id)?[{...order,store_name_ar_snapshot:order.store_name_ar_snapshot+' — '+(trip.pickup_name?'رحلة '+trip.pickup_name:'بانتظار مندوب')}]:[]}):[])];
 const restaurant=rows.reduce((n,r)=>n+cents(r.amount),0),gross=restaurant+cents(bus)+cents(delivery),net=gross-cents(advance);
 const update=(key:number,p:Partial<InvoiceRowValue>)=>{if(p.order&&p.order!==rows.find(r=>r.key===key)?.order&&existingTrips.has(p.order)){onOpenTrip(existingTrips.get(p.order)!);return;}setRows(old=>old.map(r=>r.key===key?{...r,...p,...(p.order!==undefined&&p.order!==r.order?{amount:available.find(o=>o.id===p.order)?.pending_invoice??''}:{})}:r));};
 const add=(kind:string)=>{const key=next.current++;setRows(old=>[...old,blank(key,kind)])};
 const save=async(final:boolean)=>{setValidation('');if(changed||closed||pending)return;
 
 const valid=(v:string)=>v===''||/^\d{1,10}(\.\d{1,2})?$/.test(v);
 if([bus,delivery,advance,...rows.map(r=>r.amount)].some(v=>!valid(v))){setValidation('راجع المبالغ المدخلة.');return;}
 if(rows.some(r=>r.kind==='linked'&&!r.order)||!rows.some(r=>r.kind==='linked')){setValidation('اختر أوردرًا واحدًا على الأقل.');return;}
 const selected=rows.filter(r=>r.kind==='linked').map(r=>r.order);
 if(new Set(selected).size!==selected.length||selected.some(id=>!allOrders.some(o=>o.id===id))){setValidation('راجع الطلبات؛ قد يكون أحدها مسندًا بالفعل.');return;}
 if(t&&rows.some(r=>r.kind==='manual'&&!r.existing?.id&&(!r.manualStore.trim()||!r.receiptRef?.trim()))){setValidation('أدخل اسم المطعم ومرجع الفاتورة اليدوية.');return;}
 if(canPost&&rows.some(r=>r.existing?.id&&r.amount==='')){setValidation('لا يمكن حذف قيمة فاتورة مسجلة.');return;}
 const invoices=rows.map(r=>({...(r.existing?.id?{id:r.existing.id}:{}),...(r.kind==='linked'?{order_id:r.order}:{manual_store:r.manualStore,receipt_ref:r.receiptRef}),amount:r.amount}));
 if(!t){if(rows.some(r=>r.kind!=='linked'||r.amount==='')){setValidation('سجل قيمة كل فاتورة قبل الحفظ. المصروفات والفواتير اليدوية تُضاف بعد إنشاء الرحلة.');return;}await run('pending_invoices',selected[0],{invoices});return;}
 if(canPost){const entered=invoices.filter(i=>i.amount!=='');if(!entered.length){setValidation('أدخل قيمة فاتورة واحدة على الأقل.');return;}await run('post_invoice',t.id,{invoices:entered,bus,delivery,advance,revision:t.account?.revision??null,draft_revision:t.draft_revision??0});return;}
 await run('draft',t.id,{invoices,bus,delivery,advance,revision:t.account?.revision??null,draft_revision:t.draft_revision??0});
 };
 return <div className={s.root}><section className={s.panel}><TripFormHeading title={name?'حساب '+name:'تسجيل الحسابات'} description="سجل الفواتير والمصاريف فقط؛ إدارة الرحلات من قسم التشغيل." actions={headingActions}/><form className={s.form} noValidate onSubmit={e=>{e.preventDefault();void save(false)}}><fieldset className={s.form} disabled={pending||closed||changed}>
 <RiderFields riders={riders} name={name} phone={phone} setName={()=>{}} setPhone={()=>{}} locked required={false} hint={name?'بيانات المندوب من قسم التشغيل.': 'يتم تعيين المندوب من قسم التشغيل، وليس من الحسابات.'}/>
 <InvoiceSection count={rows.length} canAdd={!t&&rows.length<30} canManual={!!t&&rows.length<30} onAdd={()=>add('linked')} onManual={()=>add('manual')}>
 {rows.map((r,i)=><InvoiceFields key={r.key} id={'zone-'+r.key} index={i} row={r} orders={pickerOrders.filter(o=>o.id===r.order||!rows.some(x=>x.order===o.id))} locked={!!r.bound||!!r.existing?.id||(!early&&r.kind==='linked')} manualLocked={!!r.existing?.id&&!r.order} reference required={false} onChange={p=>update(r.key,p)} onRemove={!r.bound&&!r.existing?.id&&rows.length>1?()=>setRows(x=>x.filter(y=>y.key!==r.key)):undefined}/>)}
 </InvoiceSection>
 <fieldset className={s.form} disabled={!t}><TransportFields bus={bus} delivery={delivery} setBus={setBus} setDelivery={setDelivery} required={false}/>
 <AdvanceField advance={advance} setAdvance={setAdvance} total={gross} required={false}/></fieldset>
 </fieldset>
 <TripTotals restaurant={restaurant} bus={bus} delivery={delivery} advance={advance}/>
 {!t?<p className={s.hint}>احفظ فواتير الطلبات قبل توزيعها. تُربط تلقائيًا بالرحلة بعد إنشائها من قسم التشغيل. المصاريف تُسجل بعد إنشاء الرحلة.</p>:canPost?<p className={s.hint}>الفواتير المدخلة تُسجل فورًا في دفتر الشركة. يمكن استكمال المصروفات والفواتير الأخرى لاحقًا دون تعطيل التشغيل.</p>:<p className={s.hint}>الفاتورة محفوظة حتى تعيين المندوب؛ لا يمكن تسجيل مستحقات الشركة دون مندوب محدد.</p>}{changed&&<p className={s.message} data-success={false}>تغيرت الرحلة أثناء التسجيل. أعد فتح الحساب لمراجعة البيانات قبل الحفظ.</p>}
 {validation&&<p className={s.message} data-success={false} role="alert">{validation}</p>}
 <button type="submit" className={s.primary} disabled={pending||closed||changed}><Save size={18}/>{pending?'جارٍ الحفظ…':!t?'حفظ الفواتير':canPost?'حفظ الفواتير والحساب':'حفظ الفواتير قبل تعيين المندوب'}</button>
 </form></section></div>
}
