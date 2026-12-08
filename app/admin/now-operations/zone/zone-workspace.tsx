import Link from 'next/link';
import {Activity,AlertCircle,ArrowLeft,Bike,Bus,Check,ChevronDown,CircleCheck,Clock3,History,MapPin,MessageCircle,Package,Phone,RefreshCw,Search,Store,Truck,UserRound,Inbox,Route} from 'lucide-react';
import {BASE,loadWorkspace,zoneStages} from '../data';
import {apply} from '../actions';
import OperationsAutoRefresh from '../auto-refresh';
import AdminLogoutButton from '@/app/admin/components/AdminLogoutButton';
import styles from '@/app/admin/now/finance/delivery-partners/staff-dashboard.module.css';
import zone from './zone-dashboard.module.css';

const path=BASE+'/zone';
const brandLogo='https://thordzscvetvuqofbbei.supabase.co/storage/v1/object/public/Restaurants/799251574_122115097341334030_4349953856305248492_n%20(2).jpg';
const stages:Record<string,{label:string;action?:string;button?:string;hint?:string}> = {
 restaurant_confirmed:{label:'جاهز للتحويل',action:'accept',button:'استلام مسؤولية الطلب',hint:'استلم الطلب المؤكد من فريق إدارة الطلبات.'},
 accepted:{label:'تم الاستلام',action:'dispatch',button:'تأكيد إرسال الطلب لشركة التوصيل',hint:'نسّق مع شركة التوصيل أولًا، ثم سجل الإرسال.'},
 dispatch_requested:{label:'أُرسل لشركة التوصيل',action:'assign_rider',button:'حفظ بيانات المندوب'},
 rider_assigned:{label:'تم تعيين المندوب',action:'pickup',button:'تأكيد استلام الأوردر من المطعم'},
 picked_up:{label:'استلم من المطعم',action:'microbus',button:'تسجيل الميكروباص والتحرك'},
 microbus_departed:{label:'الميكروباص اتحرك',action:'notify_local',button:'تأكيد إرسال البيانات لمندوب المنطقة'},
 local_rider_notified:{label:'تم إخطار مندوب المنطقة',action:'receive',button:'تأكيد استلام المنطقة'},
 zone_received:{label:'استلمت المنطقة',action:'out_for_delivery',button:'بدء التوصيل للعميل'},
 out_for_delivery:{label:'في الطريق للعميل',action:'deliver',button:'تأكيد تسليم العميل'},
 delivered:{label:'تم التسليم'}
};
const phases=[
 {label:'استلام وتنسيق',icon:Store,keys:['restaurant_confirmed','accepted','dispatch_requested','rider_assigned']},
 {label:'من المطعم',icon:Package,keys:['picked_up']},
 {label:'الميكروباص',icon:Bus,keys:['microbus_departed','local_rider_notified']},
 {label:'داخل المنطقة',icon:Bike,keys:['zone_received','out_for_delivery']},
 {label:'تم التسليم',icon:CircleCheck,keys:['delivered']}
];
const time=(s:string|null|undefined)=>s?new Date(s).toLocaleTimeString('ar-EG',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit'}):'غير مسجل';
const dateTime=(s:string)=>new Date(s).toLocaleString('ar-EG',{timeZone:'Africa/Cairo',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
function wa(phone:string|null|undefined,message:string){if(!phone)return null;let digits=phone.replace(/\D/g,'');if(digits.startsWith('01')&&digits.length===11)digits='2'+digits;return /^\d{10,15}$/.test(digits)?'https://wa.me/'+digits+'?text='+encodeURIComponent(message):null;}
function Contact({phone,message,label}:{phone:string|null|undefined;message:string;label:string}){const href=wa(phone,message);return href?<a href={href} target="_blank" rel="noreferrer" className={styles.secondary}><MessageCircle size={15}/>{label}</a>:null;}
function Metric({label,value,icon:Icon}:{label:string;value:number;icon:typeof Package}){return <div className={styles.metric}><div className={styles.head}><span className={styles.hint}>{label}</span><span className={styles.iconBox}><Icon size={18}/></span></div><strong className={zone.num}>{value}</strong></div>}
export default async function ZoneWorkspace({params}:{params:{q?:string;error?:string;success?:string;stage?:string}}){
 const search=(params.q??'').trim().slice(0,80);
 const {staff,rows,work,issues,area,items,holds,fleetActive}=await loadWorkspace('zone_operations_controller',search);
 const pending=rows.filter(o=>!['cancelled','delivered'].includes(o.status)&&zoneStages.includes(work.get(o.id)?.stage??'new'));
 const stageOf=(id:string)=>work.get(id)?.stage??'new';
 const count=(keys:string[])=>pending.filter(o=>keys.includes(stageOf(o.id))).length;
 const history=rows.filter(o=>['cancelled','delivered'].includes(o.status));
 const shown=search?rows:params.stage==='history'?history:pending.filter(o=>!params.stage||stageOf(o.id)===params.stage);
 const issueCount=issues.filter(i=>rows.some(o=>o.id===i.order_id)).length;
 const filters=(stage?:string)=>path+(stage?'?stage='+encodeURIComponent(stage):'');
 return <main dir="rtl" className={styles.root+' '+zone.root}><OperationsAutoRefresh/><div className={zone.screen}>
 <header className={styles.heading}><div className={styles.identity}>
 {/* eslint-disable-next-line @next/next/no-img-element */}
 <img src={brandLogo} alt="Navienty Now" width={46} height={46} className={styles.logo} referrerPolicy="no-referrer"/>
 <div><h1>عمليات التوصيل · {area}</h1><p>Navienty Now · Zone Operations Controller</p></div></div>
 <div className={styles.actions}><span className={zone.staff}><UserRound size={16}/>{staff.display_name}</span><AdminLogoutButton/></div></header>
 <div className={styles.heroGrid}><section className={styles.hero}><div className={styles.heroTop}><span className={styles.iconBox}><Truck size={22}/></span><span className={styles.status}><Activity size={14}/> متابعة التشغيل</span></div><span className={styles.heroLabel}>الطلبات النشطة في المنطقة</span><strong className={zone.heroCount}>{pending.length}</strong><div className={zone.heroBottom}><span><MapPin size={15}/>{area}</span><span><Clock3 size={15}/> تحديث كل 15 ثانية*</span></div></section>
 <section className={styles.panel+' '+zone.flowPanel}><div className={styles.head}><div><h2>مسار التوصيل</h2><p>توزيع الطلبات النشطة حسب المرحلة</p></div><Route size={21}/></div>
 <div className={styles.track}>{pending.length>0&&phases.slice(0,4).map((p,i)=><span key={p.label} style={{background:['#299850','#8dcc6f','#17613c','#a5d8ad'][i],width:count(p.keys)/pending.length*100+'%'}}/>)}</div>
 {phases.slice(0,4).map(p=><div key={p.label} className={styles.costRow}><span><p.icon size={16}/>{p.label}</span><strong className={zone.num}>{count(p.keys)}</strong></div>)}</section></div>
 <div className={zone.metrics}><Metric label="بانتظار الاستلام" value={count(['restaurant_confirmed'])} icon={Inbox}/><Metric label="التنسيق والاستلام" value={count(['accepted','dispatch_requested','rider_assigned','picked_up'])} icon={Package}/><Metric label="في الميكروباص" value={count(['microbus_departed','local_rider_notified'])} icon={Bus}/><Metric label="داخل المنطقة" value={count(['zone_received','out_for_delivery'])} icon={Bike}/><Metric label="طلبات قيد المراجعة" value={holds.length} icon={Clock3}/><Metric label="مشكلات مفتوحة" value={issueCount} icon={AlertCircle}/></div>
 <section className={styles.panel+' '+zone.queue}><div className={styles.head}><div><h2>قائمة الطلبات</h2><p>فلتر حسب المرحلة أو ابحث برقم الأوردر</p></div><Link href={filters('history')} className={styles.secondary}><History size={16}/> السجل</Link></div>
 <form method="get" action={path} className={zone.searchForm}><label className={styles.label}><span>رقم الأوردر</span><input name="q" placeholder="NN-…" defaultValue={search} className={styles.input} dir="ltr"/></label><button className={styles.primary} type="submit"><Search size={16}/> بحث</button><Link href={params.stage?filters(params.stage):path} className={styles.secondary}><RefreshCw size={15}/> تحديث</Link></form>
 <nav className={zone.filters} aria-label="مراحل الطلبات"><Link href={path} aria-current={!params.stage&&!search?'page':undefined}>كل المهام <b>{pending.length}</b></Link>{zoneStages.filter(s=>s!=='delivered').map(s=><Link key={s} href={filters(s)} aria-current={params.stage===s&&!search?'page':undefined}>{stages[s]?.label??s} <b>{count([s])}</b></Link>)}<Link href={filters('history')} aria-current={params.stage==='history'&&!search?'page':undefined}>السجل <b>{history.length}</b></Link></nav></section>
 {params.error&&<p role="alert" className={styles.message} data-success="false">{params.error}</p>}{params.success&&<p role="status" className={styles.message} data-success="true">تم تسجيل الإجراء بنجاح</p>}
 {holds.length>0&&<section className={zone.holds}><div className={styles.head}><div><h2><AlertCircle size={18}/> طلبات قيد المراجعة · {holds.length}</h2><p>للمتابعة فقط، لحين استكمال شروط التحويل.</p></div></div>{holds.map(h=><div className={zone.holdRow} key={h.id}><div><strong>{h.store}</strong><small dir="ltr">{h.order_code}</small></div><span>{h.reason}</span></div>)}</section>}
 <div className={styles.head}><div><h2>{search?'نتائج البحث':params.stage==='history'?'سجل الطلبات':params.stage?stages[params.stage]?.label??'الطلبات':'مهام التشغيل'}</h2><p>{shown.length} طلب · عرض حتى 200 نتيجة</p></div></div>
 <div className={zone.orders}>{shown.map(o=>{
 const w=work.get(o.id),stage=stageOf(o.id),step=stages[stage],closed=['cancelled','delivered'].includes(o.status);
 const owned=!w?.controller_id||w.controller_id===staff.user_id;
 const allowed=!!step?.action&&!closed&&owned&&!fleetActive.has(o.id)&&o.payment_status==='paid'&&zoneStages.includes(stage);
 const products=items.filter(i=>i.order_id===o.id);
 const msg='Navienty Now #'+o.order_code+'\n'+o.store_name_ar_snapshot+'\n'+products.map(i=>i.quantity+' × '+i.product_name_ar_snapshot+(i.variant_name_ar_snapshot?' - '+i.variant_name_ar_snapshot:'')).join('\n');
 const compatible=stage==='accepted'?pending.filter(x=>x.id!==o.id&&x.store_id===o.store_id&&stageOf(x.id)==='accepted'&&w?.prep_eta&&work.get(x.id)?.prep_eta&&Math.abs(Date.parse(w.prep_eta)-Date.parse(work.get(x.id)!.prep_eta!))<=5*60000):[];
 const orderIssues=issues.filter(i=>i.order_id===o.id);
 const phase=o.status==='delivered'?4:phases.findIndex(p=>p.keys.includes(stage));
 return <article className={styles.panel+' '+zone.order} key={o.id}>
 <div className={styles.head}><div className={styles.identity}><span className={styles.iconBox}><Store size={20}/></span><div><h2>{o.store_name_ar_snapshot}</h2><p dir="ltr" className={zone.code}>{o.order_code}</p></div></div><div className={zone.badges}><span className={zone.stageBadge} data-closed={closed}>{o.status==='cancelled'?'ملغي':o.status==='delivered'?'تم التسليم':step?.label??stage}</span>{o.payment_status==='paid'&&<span className={styles.status}><Check size={13}/> مدفوع</span>}</div></div>
 <div className={zone.timeline} aria-label="مرحلة التوصيل">{phases.map((p,i)=><div key={p.label} data-state={o.status==='cancelled'?'future':i<phase||o.status==='delivered'?'done':i===phase?'current':'future'}><span>{i<phase||o.status==='delivered'?<Check size={15}/>:<p.icon size={15}/>}</span><small>{p.label}</small></div>)}</div>
 <div className={zone.detailsGrid}><div><span><UserRound size={15}/> العميل</span><strong>{o.customer_name}</strong><a href={'tel:'+o.customer_phone} dir="ltr">{o.customer_phone}</a></div><div><span><MapPin size={15}/> عنوان التسليم</span><strong>{o.address}</strong>{o.landmark&&<small>{o.landmark}</small>}</div><div><span><Clock3 size={15}/> التجهيز المتوقع</span><strong>{time(w?.prep_eta)}</strong><small>وقت الطلب: {dateTime(o.created_at)}</small></div><div><span><Package size={15}/> تفاصيل الطلب</span><strong>{products.length} صنف</strong>{w?.batch_code&&<small>تجميع: {w.batch_code}</small>}</div></div>
 {o.notes&&<div className={zone.note}>ملاحظات العميل: {o.notes}</div>}
 <details className={styles.trip}><summary><Package size={17}/><div><strong>المنتجات المطلوبة</strong><small>{products.length} صنف</small></div><ChevronDown size={17}/></summary>{products.map((i,n)=><div key={n} className={zone.item}><strong>{i.quantity} × {i.product_name_ar_snapshot} {i.variant_name_ar_snapshot}</strong>{i.configuration_snapshot&&Object.keys(i.configuration_snapshot).length>0?<pre>{JSON.stringify(i.configuration_snapshot,null,2)}</pre>:null}</div>)}</details>
 {(w?.pickup_phone||w?.driver_phone||w?.local_rider_phone)&&<section className={zone.contacts}><h3>بيانات رحلة التوصيل</h3>{w.pickup_phone&&<div><span><Truck size={16}/> مندوب الاستلام · {w.pickup_name}</span><a dir="ltr" href={'tel:'+w.pickup_phone}>{w.pickup_phone}</a></div>}{w.driver_phone&&<div><span><Bus size={16}/> السائق · سيارة {w.vehicle_number} · {time(w.departed_at)}</span><a dir="ltr" href={'tel:'+w.driver_phone}>{w.driver_phone}</a></div>}{w.local_rider_phone&&<div><span><Bike size={16}/> مندوب المنطقة</span><a dir="ltr" href={'tel:'+w.local_rider_phone}>{w.local_rider_phone}</a></div>}<div className={zone.contactActions}><Contact phone={w.pickup_phone} message={msg+'\nالمنطقة: '+area} label="واتساب مندوب الاستلام"/><Contact phone={w.driver_phone} message={'متابعة الأوردر #'+o.order_code} label="واتساب السائق"/><Contact phone={w.local_rider_phone} message={'#'+o.order_code+'\nميكروباص: '+(w.vehicle_number??'')+'\nرقم السائق: '+(w.driver_phone??'')+'\n'+o.address} label="واتساب مندوب المنطقة"/></div></section>}
 {compatible.length>0&&<div className={zone.note}><strong>اقتراح تجميع:</strong> {compatible.map(x=>x.order_code).join('، ')} — نفس المطعم ووقت تجهيز متقارب؛ تحقق من خط السير.</div>}
 {allowed&&<section className={zone.next}><div className={styles.stepHeading}><span className={styles.stepNo}><ArrowLeft size={16}/></span><div><strong>الخطوة التالية</strong><p className={styles.hint}>{step.hint??step.button}</p></div></div><form action={apply} className={zone.form}><input type="hidden" name="order_id" value={o.id}/><input type="hidden" name="action" value={step.action}/>
 {stage==='accepted'&&<label className={styles.label}>رقم التجميع (اختياري)<input name="batch_code" className={styles.input} placeholder="رقم مشترك بعد التنسيق"/></label>}
 {stage==='dispatch_requested'&&<div className={styles.fields}><label className={styles.label}>اسم مندوب الاستلام<input name="pickup_name" required className={styles.input}/></label><label className={styles.label}>رقم المندوب<input name="pickup_phone" type="tel" dir="ltr" required className={styles.input}/></label></div>}
 {stage==='picked_up'&&<><div className={styles.fields}><label className={styles.label}>رقم سائق الميكروباص<input name="driver_phone" type="tel" dir="ltr" required className={styles.input}/></label><label className={styles.label}>رقم السيارة<input name="vehicle_number" required className={styles.input}/></label></div><p className={styles.hint}>يُسجل وقت التحرك عند الحفظ.</p></>}
 {stage==='microbus_departed'&&<><p className={styles.hint}>أرسل بيانات السائق والسيارة لمندوب المنطقة عبر واتساب أو مكالمة ثم أكد الإرسال.</p><label className={styles.label}>رقم مندوب المنطقة<input name="local_rider_phone" type="tel" required dir="ltr" className={styles.input}/></label></>}
 <button type="submit" className={styles.primary+' '+zone.fullButton}>{step.button}<ArrowLeft size={16}/></button></form></section>}
 {!owned&&<p className={styles.hint}>الطلب مرتبط بموظف آخر.</p>}{fleetActive.has(o.id)&&<p className={zone.note}>الطلب مرتبط بمسار Fleet؛ لا يمكن تنفيذ مراحل موازية.</p>}
 {orderIssues.map(i=><section key={i.id} className={zone.issue}><strong><AlertCircle size={16}/> {i.category==='logistics'?'مشكلة لوجستية':i.category}</strong><p>{i.description}</p>{i.category==='logistics'&&<form action={apply} className={zone.form}><input type="hidden" name="order_id" value={o.id}/><input type="hidden" name="action" value="resolve_issue"/><input type="hidden" name="issue_id" value={i.id}/><label className={styles.label}>الحل<input name="description" required minLength={5} className={styles.input}/></label><button className={styles.secondary}>إغلاق المشكلة</button></form>}</section>)}
 <details className={styles.trip}><summary><AlertCircle size={17}/><div><strong>تسجيل مشكلة لوجستية</strong><small>أضف وصفًا للمشكلة لمتابعتها</small></div><ChevronDown size={17}/></summary><form action={apply} className={zone.form}><input type="hidden" name="order_id" value={o.id}/><input type="hidden" name="action" value="open_issue"/><input type="hidden" name="category" value="logistics"/><label className={styles.label}>وصف المشكلة<textarea name="description" required minLength={5} maxLength={1000} className={styles.input}/></label><button className={styles.secondary}>تسجيل المشكلة</button></form></details>
 </article>})}</div>
 {!shown.length&&<section className={styles.panel}><div className={styles.empty}><span className={zone.emptyIcon}><Inbox size={30}/></span><strong>{search?'لم يتم العثور على طلب مطابق':'لا توجد طلبات في هذه القائمة'}</strong><span>{holds.length?'راجع قسم الطلبات قيد المراجعة أعلاه.':'ستظهر الطلبات المؤكدة والمحولة إلى منطقتك هنا.'}</span>{(search||params.stage)&&<Link className={styles.secondary} href={path}>عرض كل المهام</Link>}</div></section>}
 <footer className={styles.footer}><span>Navienty Now · Zone Operations</span><span>* عند عدم إدخال البيانات · بتوقيت القاهرة</span></footer></div></main>
}
