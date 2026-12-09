'use client';
import {useState,useRef,useEffect} from 'react';
import type {ReactNode} from 'react';
import {Save} from 'lucide-react';
import {TripFormHeading,RiderFields,InvoiceFields,InvoiceSection,TransportFields,AdvanceField,TripTotals,type InvoiceRowValue} from '@/app/admin/now/finance/delivery-partners/trip-form-ui';
import type {Trip,Invoice,Order} from './trip-data';
import s from '@/app/admin/now/finance/delivery-partners/staff-dashboard.module.css';
export type KnownRider={id:string;partner_id:string;name:string;phone:string};
type Props={trip?:Trip;live?:Trip;knownRiders:KnownRider[];available:Order[];openTrips:Trip[];onOpenTrip:(trip:Trip)=>void;partners:{id:string;name:string}[];initialIds?:string[];headingActions?:ReactNode;onDirty:(dirty:boolean)=>void;pending:boolean;run:(action:string,id:string,data:Record<string,unknown>)=>Promise<void>};
type Row=InvoiceRowValue&{key:number;existing?:Invoice;bound?:boolean};
const cents=(v:string)=>Math.round((Number(v)||0)*100);
const blank=(key:number,kind='linked'):Row=>({key,kind,order:'',amount:'',search:'',manualStore:'',receiptRef:''});
export default function TripAccountEditor({trip:t,live,knownRiders,available,openTrips,onOpenTrip,partners,initialIds=[],headingActions,onDirty,pending,run}:Props){
 const early=!t||['waiting','collecting'].includes(t.state),waiting=!t||t.state==='waiting',closed=!!t?.account?.closed;
 const [partner,setPartner]=useState(t?.partner_id??partners[0]?.id??'');
 const [name,setName]=useState(t?.pickup_name??''),[phone,setPhone]=useState(t?.pickup_phone??'');
 const [rows,setRows]=useState<Row[]>(()=>{const items=t?(t.account?.invoices??t.account_draft?.invoices??t.orders.map(o=>({order_id:o.id,amount:''} as Invoice))):initialIds.map(id=>({order_id:id,amount:available.find(o=>o.id===id)?.pending_invoice??''} as Invoice));return items.length?items.map((l,i)=>({key:i,kind:l.order_id?'linked':'manual',order:l.order_id??'',amount:l.amount,search:'',manualStore:l.manual_store??'',receiptRef:l.receipt_ref??'',existing:l,bound:!!t&&!!l.order_id})): [blank(0)]});
 const next=useRef(rows.length);
 const [bus,setBus]=useState(String(t?.account?.bus_fee??t?.account_draft?.bus??'')),[delivery,setDelivery]=useState(String(t?.account?.delivery_fee??t?.account_draft?.delivery??'')),[advance,setAdvance]=useState(String(t?.account?.rider_advance??t?.account_draft?.advance??0));
 const [validation,setValidation]=useState('');
 const initial=useRef(JSON.stringify({name,phone,rows,bus,delivery,advance,partner}));
 const dirty=initial.current!==JSON.stringify({name,phone,rows,bus,delivery,advance,partner});
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false)},[dirty,onDirty]);
 const changed=!!t&&(!live||live.state!==t.state||live.draft_revision!==t.draft_revision||live.account?.revision!==t.account?.revision||!!live.account?.closed!==closed);
 const riders=knownRiders.filter(r=>r.partner_id===partner);
 const allOrders=[...(t?.orders??[]),...(early?available:[])];
 // Existing open-trip orders are navigation choices, never new invoice lines.
 const existingTrips=new Map(openTrips.filter(x=>x.id!==t?.id&&['waiting','collecting'].includes(x.state)&&!x.account_saved).flatMap(x=>x.orders.filter(o=>['confirmed','preparing','out_for_delivery'].includes(o.status)).map(o=>[o.id,x] as const)));
 const pickerOrders=[...allOrders.map(o=>o.status==='out_for_delivery'&&!t?.orders.some(x=>x.id===o.id)?{...o,store_name_ar_snapshot:o.store_name_ar_snapshot+' — جاري التوصيل / بدون رحلة'}:o),...(early?Array.from(existingTrips.entries()).flatMap(([id,trip])=>{const order=trip.orders.find(o=>o.id===id);return order?[{...order,store_name_ar_snapshot:order.store_name_ar_snapshot+' — '+(trip.pickup_name?'رحلة '+trip.pickup_name:'بانتظار مندوب')}]:[]}):[])];
 const restaurant=rows.reduce((n,r)=>n+cents(r.amount),0),gross=restaurant+cents(bus)+cents(delivery),net=gross-cents(advance);
 const update=(key:number,p:Partial<InvoiceRowValue>)=>{if(p.order&&existingTrips.has(p.order)){onOpenTrip(existingTrips.get(p.order)!);return;}setRows(old=>old.map(r=>r.key===key?{...r,...p,...(p.order!==undefined&&p.order!==r.order?{amount:available.find(o=>o.id===p.order)?.pending_invoice??''}:{})}:r));};
 const add=(kind:string)=>{const key=next.current++;setRows(old=>[...old,blank(key,kind)])};
 const save=async(final:boolean)=>{setValidation('');if(changed||closed||pending)return;
 if(waiting&&(name.trim()||phone.trim())&&(name.trim().length<2||!/^01[0-9]{9}$/.test(phone.trim()))){setValidation('اكتب اسم المندوب ورقم هاتفه معًا، أو اتركهما فارغين.');return;}
 const valid=(v:string)=>v===''||/^\d{1,10}(\.\d{1,2})?$/.test(v);
 if([bus,delivery,advance,...rows.map(r=>r.amount)].some(v=>!valid(v))){setValidation('راجع المبالغ المدخلة.');return;}
 if(!partner||rows.some(r=>r.kind==='linked'&&!r.order)||!rows.some(r=>r.kind==='linked')){setValidation('اختر شركة التوصيل وأوردرًا واحدًا على الأقل.');return;}
 const selected=rows.filter(r=>r.kind==='linked').map(r=>r.order);
 if(new Set(selected).size!==selected.length||selected.some(id=>!allOrders.some(o=>o.id===id))){setValidation('راجع الطلبات؛ قد يكون أحدها مسندًا بالفعل.');return;}
 if(rows.some(r=>r.kind==='manual'&&!r.existing?.id&&(!r.manualStore.trim()||!r.receiptRef?.trim()))){setValidation('أدخل اسم المطعم ومرجع الفاتورة اليدوية.');return;}
 if(final&&(rows.some(r=>r.amount==='')||[bus,delivery,advance].some(v=>v==='')||net<0)){setValidation('استكمل جميع المبالغ قبل اعتماد الحساب.');return;}
 const invoices=rows.map(r=>({...(r.existing?.id?{id:r.existing.id}:{}),...(r.kind==='linked'?{order_id:r.order}:{manual_store:r.manualStore,receipt_ref:r.receiptRef}),amount:r.amount}));
 await run(early?'zone_form':final?'account':'account_editor',t?.id??crypto.randomUUID(),{new:!t,partner_id:partner,invoices,bus,delivery,advance,revision:t?.account?.revision??null,draft_revision:t?.draft_revision??0,...(waiting?{pickup_name:name.trim(),pickup_phone:phone.trim()}:{})});
 };
 return <div className={s.root}><section className={s.panel}><TripFormHeading title={t?.pickup_name?'حساب '+t.pickup_name:'تسجيل رحلة جديدة'} actions={headingActions}/><form className={s.form} noValidate onSubmit={e=>{e.preventDefault();void save(!early)}}><fieldset className={s.form} disabled={pending||closed||changed}>
 {!t&&partners.length>1&&<label className={s.label}>شركة التوصيل<select className={s.input} value={partner} onChange={e=>{setPartner(e.target.value);setName('');setPhone('')}}>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
 <RiderFields riders={riders} name={name} phone={phone} setName={setName} setPhone={v=>setPhone(v.replace(/\D/g,'').slice(0,11))} locked={!waiting} required={false}/>
 <InvoiceSection count={rows.length} canAdd={early&&rows.length<30} canManual={rows.length<30} onAdd={()=>add('linked')} onManual={()=>add('manual')}>
 {rows.map((r,i)=><InvoiceFields key={r.key} id={'zone-'+r.key} index={i} row={r} orders={pickerOrders.filter(o=>o.id===r.order||!rows.some(x=>x.order===o.id))} locked={!!r.bound||!!r.existing?.id||(!early&&r.kind==='linked')} manualLocked={!!r.existing?.id&&!r.order} reference required={false} onChange={p=>update(r.key,p)} onRemove={!r.bound&&!r.existing?.id&&rows.length>1?()=>setRows(x=>x.filter(y=>y.key!==r.key)):undefined}/>)}
 </InvoiceSection>
 <TransportFields bus={bus} delivery={delivery} setBus={setBus} setDelivery={setDelivery} required={false}/>
 <AdvanceField advance={advance} setAdvance={setAdvance} total={gross} required={false}/>
 </fieldset>
 <TripTotals restaurant={restaurant} bus={bus} delivery={delivery} advance={advance}/>
 {early&&<p className={s.hint}>يُحفظ الحساب كمسودة حتى اكتمال الاستلام؛ لا يؤثر على توصيل الطلبات.</p>}{changed&&<p className={s.message} data-success={false}>تغيرت الرحلة أثناء التسجيل. أعد فتح الحساب لمراجعة البيانات قبل الحفظ.</p>}
 {validation&&<p className={s.message} data-success={false} role="alert">{validation}</p>}
 <button type="submit" className={s.primary} disabled={pending||closed||changed}><Save size={18}/>{pending?'جارٍ تسجيل الرحلة…':'حفظ الرحلة'}</button>
 {!early&&!t?.account_saved&&<button type="button" className={s.secondary} disabled={pending||closed||changed} onClick={()=>void save(false)}>حفظ مؤقت وإكمال لاحقًا</button>}
 </form></section></div>
}
