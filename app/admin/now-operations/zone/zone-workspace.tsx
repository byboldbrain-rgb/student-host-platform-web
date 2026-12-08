import Link from 'next/link';
import {Activity,AlertCircle,ArrowLeft,Bike,Bus,Check,ChevronDown,CircleCheck,Clock3,History,MapPin,MessageCircle,Package,Phone,RefreshCw,Search,Store,Truck,UserRound,Inbox,Route} from 'lucide-react';
import {BASE,loadWorkspace,zoneStages} from '../data';
import {apply} from '../actions';
import OperationsAutoRefresh from '../auto-refresh';
import CompactOrderRow from './compact-order-row';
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
 const {staff,rows,work,issues,area,items,holds,fleetActive,accounted}=await loadWorkspace('zone_operations_controller',search);
 const pending=rows.filter(o=>!['cancelled','delivered'].includes(o.status)&&zoneStages.includes(work.get(o.id)?.stage??'new'));
 const stageOf=(id:string)=>work.get(id)?.stage??'new';
 const count=(keys:string[])=>pending.filter(o=>keys.includes(stageOf(o.id))).length;
 const history=rows.filter(o=>['cancelled','delivered'].includes(o.status));
 const groups=[{key:'new',label:'جديدة',keys:['restaurant_confirmed']},{key:'pickup',label:'استلام من أسيوط',keys:['accepted','dispatch_requested','rider_assigned','picked_up']},{key:'bus',label:'الميكروباص',keys:['microbus_departed','local_rider_notified']},{key:'local',label:'داخل المنطقة',keys:['zone_received','out_for_delivery']}];
 const selected=groups.find(g=>g.key===params.stage);
 const issueIds=new Set(issues.map(i=>i.order_id));
 const shown=(search?rows:params.stage==='history'?history:params.stage==='holds'?[]:params.stage==='issues'?rows.filter(o=>issueIds.has(o.id)):pending.filter(o=>!params.stage||(selected?selected.keys.includes(stageOf(o.id)):stageOf(o.id)===params.stage))).slice().sort((a,b)=>params.stage==='history'?Date.parse(b.created_at)-Date.parse(a.created_at):Number(stageOf(b.id)==='restaurant_confirmed')-Number(stageOf(a.id)==='restaurant_confirmed')||Date.parse(a.created_at)-Date.parse(b.created_at));
 const issueCount=issues.filter(i=>rows.some(o=>o.id===i.order_id)).length;
 const filters=(stage?:string)=>path+(stage?'?stage='+encodeURIComponent(stage):'');
 return <main dir="rtl" className={styles.root+' '+zone.root}><OperationsAutoRefresh/><div className={zone.screen}>
 <header className={styles.heading}><div className={styles.identity}>
 {/* eslint-disable-next-line @next/next/no-img-element */}
 <img src={brandLogo} alt="Navienty Now" width={46} height={46} className={styles.logo} referrerPolicy="no-referrer"/>
 <div><h1>عمليات التوصيل · {area}</h1><p>Navienty Now · Zone Operations Controller</p></div></div>
 <div className={styles.actions}><span className={zone.staff}><UserRound size={16}/>{staff.display_name}</span><AdminLogoutButton/></div></header>
 <nav className={zone.mainNav}><Link href={path} aria-current="page"><Truck size={17}/> الطلبات</Link><Link href={path+'?stage=accounts'}>حسابات المناديب</Link><Link href={path+'?stage=accounts&mode=new'} className={zone.newInvoice}>+ فاتورة جديدة</Link></nav>
 <section className={zone.queue+' '+styles.panel}>
 <div className={zone.toolbar}><div><h2>الطلبات <span className={zone.total}>{pending.length} نشط</span></h2><p className={styles.hint}>الأقدم أولًا، والطلبات الجديدة في المقدمة</p></div>
 <form method="get" action={path} className={zone.searchForm}><input name="q" aria-label="رقم الأوردر" placeholder="بحث برقم الأوردر" defaultValue={search} className={styles.input}/><button className={styles.secondary} type="submit" aria-label="بحث"><Search size={17}/></button></form><Link href={params.stage?filters(params.stage):path} className={styles.secondary}><RefreshCw size={15}/> تحديث</Link></div>
 <nav className={zone.filters} aria-label="تصفية الطلبات"><Link href={path} aria-current={!params.stage&&!search?'page':undefined}>الكل <b>{pending.length}</b></Link>{groups.map(g=><Link key={g.key} href={filters(g.key)} aria-current={params.stage===g.key&&!search?'page':undefined}>{g.label} <b>{count(g.keys)}</b></Link>)}<Link href={filters('holds')} aria-current={params.stage==='holds'&&!search?'page':undefined}>قيد المراجعة <b>{holds.length}</b></Link><Link href={filters('issues')} aria-current={params.stage==='issues'&&!search?'page':undefined}>مشكلات <b>{issueCount}</b></Link><Link href={filters('history')} aria-current={params.stage==='history'&&!search?'page':undefined}>السجل</Link></nav></section>
 {params.error&&<p role="alert" className={styles.message} data-success="false">{params.error}</p>}{params.success&&<p role="status" className={styles.message} data-success="true">تم تسجيل الإجراء بنجاح</p>}
 {holds.length>0&&(params.stage==='holds'||search)&&<section className={zone.holds}><div className={styles.head}><div><h2>طلبات قيد المراجعة · {holds.length}</h2><p>لا يمكن بدء التوصيل قبل استكمال شروط التحويل.</p></div></div>{holds.map(h=><div className={zone.holdRow} key={h.id}><div><strong>{h.store}</strong><small dir="ltr">{h.order_code}</small></div><span>{h.reason}</span></div>)}</section>}
 <div className={zone.listHead}><span>الطلب / المطعم</span><span>الحالة الحالية</span><span>التجهيز المتوقع</span><span>الإجراء التالي</span></div>
 <div className={zone.orders}>{shown.map(o=>{
 const w=work.get(o.id),stage=stageOf(o.id),step=stages[stage],closed=['cancelled','delivered'].includes(o.status);
 const owned=!w?.controller_id||w.controller_id===staff.user_id;
 const allowed=!!step?.action&&!closed&&owned&&!fleetActive.has(o.id)&&o.payment_status==='paid'&&zoneStages.includes(stage);
 const products=items.filter(i=>i.order_id===o.id);
 const msg='Navienty Now #'+o.order_code+'\n'+o.store_name_ar_snapshot+'\n'+products.map(i=>i.quantity+' × '+i.product_name_ar_snapshot+(i.variant_name_ar_snapshot?' - '+i.variant_name_ar_snapshot:'')).join('\n');
 const compatible=stage==='accepted'?pending.filter(x=>x.id!==o.id&&x.store_id===o.store_id&&stageOf(x.id)==='accepted'&&w?.prep_eta&&work.get(x.id)?.prep_eta&&Math.abs(Date.parse(w.prep_eta)-Date.parse(work.get(x.id)!.prep_eta!))<=5*60000):[];
 const orderIssues=issues.filter(i=>i.order_id===o.id);
 const requiresFields=['dispatch_requested','picked_up','microbus_departed'].includes(stage);
 const detailPanel=<div className={zone.expandedDetails}>{!accounted.has(o.id)&&['picked_up','microbus_departed','local_rider_notified','zone_received','out_for_delivery','delivered'].includes(stage)&&o.payment_status==='paid'&&<Link href={path+'?stage=accounts&order='+encodeURIComponent(o.id)} className={styles.secondary}>حساب رحلة المندوب</Link>} <div className={zone.detailsGrid}><div><span><UserRound size={15}/> العميل</span><strong>{o.customer_name}</strong><a href={'tel:'+o.customer_phone} dir="ltr">{o.customer_phone}</a></div><div><span><MapPin size={15}/> عنوان التسليم</span><strong>{o.address}</strong>{o.landmark&&<small>{o.landmark}</small>}</div><div><span><Clock3 size={15}/> التجهيز المتوقع</span><strong>{time(w?.prep_eta)}</strong><small>وقت الطلب: {dateTime(o.created_at)}</small></div><div><span><Package size={15}/> تفاصيل الطلب</span><strong>{products.length} صنف</strong>{w?.batch_code&&<small>تجميع: {w.batch_code}</small>}</div></div>
 {o.notes&&<div className={zone.note}>ملاحظات العميل: {o.notes}</div>}
 <details className={styles.trip}><summary><Package size={17}/><div><strong>المنتجات المطلوبة</strong><small>{products.length} صنف</small></div><ChevronDown size={17}/></summary>{products.map((i,n)=><div key={n} className={zone.item}><strong>{i.quantity} × {i.product_name_ar_snapshot} {i.variant_name_ar_snapshot}</strong>{i.configuration_snapshot&&Object.keys(i.configuration_snapshot).length>0?<pre>{JSON.stringify(i.configuration_snapshot,null,2)}</pre>:null}</div>)}</details>
 {(w?.pickup_phone||w?.driver_phone||w?.local_rider_phone)&&<section className={zone.contacts}><h3>بيانات رحلة التوصيل</h3>{w.pickup_phone&&<div><span><Truck size={16}/> مندوب الاستلام · {w.pickup_name}</span><a dir="ltr" href={'tel:'+w.pickup_phone}>{w.pickup_phone}</a></div>}{w.driver_phone&&<div><span><Bus size={16}/> السائق · سيارة {w.vehicle_number} · {time(w.departed_at)}</span><a dir="ltr" href={'tel:'+w.driver_phone}>{w.driver_phone}</a></div>}{w.local_rider_phone&&<div><span><Bike size={16}/> مندوب المنطقة</span><a dir="ltr" href={'tel:'+w.local_rider_phone}>{w.local_rider_phone}</a></div>}<div className={zone.contactActions}><Contact phone={w.pickup_phone} message={msg+'\nالمنطقة: '+area} label="واتساب مندوب الاستلام"/><Contact phone={w.driver_phone} message={'متابعة الأوردر #'+o.order_code} label="واتساب السائق"/><Contact phone={w.local_rider_phone} message={'#'+o.order_code+'\nميكروباص: '+(w.vehicle_number??'')+'\nرقم السائق: '+(w.driver_phone??'')+'\n'+o.address} label="واتساب مندوب المنطقة"/></div></section>}
 {compatible.length>0&&<div className={zone.note}><strong>اقتراح تجميع:</strong> {compatible.map(x=>x.order_code).join('، ')} — نفس المطعم ووقت تجهيز متقارب؛ تحقق من خط السير.</div>}
 {!owned&&<p className={styles.hint}>الطلب مرتبط بموظف آخر.</p>}{fleetActive.has(o.id)&&<p className={zone.note}>الطلب مرتبط بمسار Fleet؛ لا يمكن تنفيذ مراحل موازية.</p>}
 {orderIssues.map(i=><section key={i.id} className={zone.issue}><strong><AlertCircle size={16}/> {i.category==='logistics'?'مشكلة لوجستية':i.category}</strong><p>{i.description}</p>{i.category==='logistics'&&<form action={apply} className={zone.form}><input type="hidden" name="order_id" value={o.id}/><input type="hidden" name="action" value="resolve_issue"/><input type="hidden" name="issue_id" value={i.id}/><label className={styles.label}>الحل<input name="description" required minLength={5} className={styles.input}/></label><button className={styles.secondary}>إغلاق المشكلة</button></form>}</section>)}
 <details className={styles.trip}><summary><AlertCircle size={17}/><div><strong>تسجيل مشكلة لوجستية</strong><small>أضف وصفًا للمشكلة لمتابعتها</small></div><ChevronDown size={17}/></summary><form action={apply} className={zone.form}><input type="hidden" name="order_id" value={o.id}/><input type="hidden" name="action" value="open_issue"/><input type="hidden" name="category" value="logistics"/><label className={styles.label}>وصف المشكلة<textarea name="description" required minLength={5} maxLength={1000} className={styles.input}/></label><button className={styles.secondary}>تسجيل المشكلة</button></form></details>
</div>;
 const actionPanel=allowed?<div> <section className={zone.next}><div className={styles.stepHeading}><span className={styles.stepNo}><ArrowLeft size={16}/></span><div><strong>الخطوة التالية</strong><p className={styles.hint}>{step.hint??step.button}</p></div></div><form action={apply} className={zone.form}><input type="hidden" name="order_id" value={o.id}/><input type="hidden" name="action" value={step.action}/>
 {stage==='accepted'&&<label className={styles.label}>رقم التجميع (اختياري)<input name="batch_code" className={styles.input} placeholder="رقم مشترك بعد التنسيق"/></label>}
 {stage==='dispatch_requested'&&<div className={styles.fields}><label className={styles.label}>اسم مندوب الاستلام<input name="pickup_name" required className={styles.input}/></label><label className={styles.label}>رقم المندوب<input name="pickup_phone" type="tel" dir="ltr" required className={styles.input}/></label></div>}
 {stage==='picked_up'&&<><div className={styles.fields}><label className={styles.label}>رقم سائق الميكروباص<input name="driver_phone" type="tel" dir="ltr" required className={styles.input}/></label><label className={styles.label}>رقم السيارة<input name="vehicle_number" required className={styles.input}/></label></div><p className={styles.hint}>يُسجل وقت التحرك عند الحفظ.</p></>}
 {stage==='microbus_departed'&&<><p className={styles.hint}>أرسل بيانات السائق والسيارة لمندوب المنطقة عبر واتساب أو مكالمة ثم أكد الإرسال.</p><label className={styles.label}>رقم مندوب المنطقة<input name="local_rider_phone" type="tel" required dir="ltr" className={styles.input}/></label></>}
 <button type="submit" className={styles.primary+' '+zone.fullButton}>{step.button}<ArrowLeft size={16}/></button></form></section>
</div>:null;
 const directAction=allowed&&!requiresFields?<form action={apply} className={zone.directForm}><input type="hidden" name="order_id" value={o.id}/><input type="hidden" name="action" value={step.action}/><button type="submit" className={styles.primary+' '+zone.actionButton}>{step.button}</button></form>:null;
 const contactNumber=stage==='rider_assigned'||stage==='dispatch_requested'?w?.pickup_phone:stage==='microbus_departed'||stage==='picked_up'?w?.driver_phone:stage==='local_rider_notified'||stage==='zone_received'||stage==='out_for_delivery'?w?.local_rider_phone:null;
 return <CompactOrderRow key={o.id+':'+stage} order={<><strong>{o.store_name_ar_snapshot}</strong><small dir="ltr" className={zone.code}>{o.order_code}</small><small>{o.customer_name}{orderIssues.length>0?' · '+orderIssues.length+' مشكلة':''}</small>{accounted.has(o.id)?<small style={{color:'#237c45'}}>✓ الحساب مسجل</small>:['picked_up','microbus_departed','local_rider_notified','zone_received','out_for_delivery','delivered'].includes(stage)&&o.payment_status==='paid'&&!fleetActive.has(o.id)&&owned&&w?.pickup_phone?<Link href={path+'?stage=accounts&order='+encodeURIComponent(o.id)} className={zone.textAction}>+ تسجيل الحساب</Link>:null}</>} state={<><span className={zone.stageBadge} data-closed={closed}>{o.status==='cancelled'?'ملغي':o.status==='delivered'?'تم التسليم':step?.label??stage}</span>{contactNumber&&<a href={'tel:'+contactNumber} className={zone.call} aria-label="اتصال بالمندوب أو السائق"><Phone size={14}/><span dir="ltr">{contactNumber}</span></a>}</>} eta={<><strong>{time(w?.prep_eta)}</strong><small>{dateTime(o.created_at)}</small></>} directAction={directAction} actionLabel={allowed&&requiresFields?step.button:undefined} actionPanel={actionPanel} details={detailPanel} extraAction={allowed&&stage==='accepted'} blocked={!closed&&!allowed?(!owned?'مع موظف آخر':fleetActive.has(o.id)?'مسار Fleet':'غير متاح'):undefined}/>;
 })}</div>
 {!shown.length&&!(holds.length>0&&(params.stage==='holds'||search))&&<section className={styles.panel}><div className={styles.empty}><Inbox size={28}/><strong>{search?'لم يتم العثور على طلب مطابق':'لا توجد طلبات في هذه القائمة'}</strong><span>{holds.length?'راجع تبويب قيد المراجعة.':'ستظهر الطلبات المحولة إلى منطقتك هنا.'}</span></div></section>}
 <footer className={styles.footer}><span>Navienty Now · Zone Operations</span><span>تحديث كل 15 ثانية عند عدم إدخال البيانات · بتوقيت القاهرة · حتى 200 نتيجة</span></footer></div></main>
}
