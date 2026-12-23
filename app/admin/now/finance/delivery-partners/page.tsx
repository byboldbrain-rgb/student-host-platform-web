import {createAdminClient} from '@/src/lib/supabase/admin';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import Link from 'next/link';
import {randomUUID} from 'node:crypto';
import {Wallet, Receipt, Bus, Bike, Users, Settings2, Plus, ShieldCheck, CalendarDays, Building2, CircleCheck, Clock3} from 'lucide-react';
import {cairoDate,checkedDate,employee,partnersForEmployee,report,recentOrders,partnerRiders,editableTrips} from '@/app/admin/delivery-partner/lib/data';
import {DailyReport} from '@/app/admin/delivery-partner/components/report';
import {TripForm} from './trip-form';
import {EditTrips} from './edit-trips';
import {StaffReport,StaffReportTools,Money} from './staff-report';
import {closePartnerDay,recordPartnerPayment} from './actions';
import styles from './staff-dashboard.module.css';
const cents=(v:number)=>Math.round(Number(v)*100);
const brandLogo='https://thordzscvetvuqofbbei.supabase.co/storage/v1/object/public/Restaurants/799251574_122115097341334030_4349953856305248492_n%20(2).jpg';

export default async function Page({searchParams}:{searchParams:Promise<{partner?:string;date?:string;credit?:string}>}){
 const params=await searchParams,partners=await partnersForEmployee(),access=await employee();
 const isAdmin=access.platform_role==='super_admin';
 const setup=<Link href="/admin/now/delivery-partners/setup" className={styles.secondary}><Settings2 size={16}/> إعداد الشركات والصلاحيات</Link>;
 if(!partners.length)return <div dir="rtl" className={styles.root}><section className={styles.panel}><div className={styles.empty}><Building2 size={28}/><strong>لم يتم إعداد شركة توصيل بعد.</strong>{isAdmin&&setup}</div></section></div>;
 const partner=params.partner??partners[0].id,today=cairoDate(),date=checkedDate(params.date??today);
 const data=await report(partner,date,'employee');
 const company=partners.find(p=>p.id===partner)!;
 const request=randomUUID();
 const [orders,riders,edits]=data.closed_at?[[],[],[]]:await Promise.all([recentOrders(),partnerRiders(partner),editableTrips(partner,date)]);
 const total=(cents(data.restaurant)+cents(data.bus_fee)+cents(data.delivery_fee))/100;
 const advance=Number(data.rider_advance??0),net=(cents(total)-cents(advance))/100;
 const balance=(cents(net)-cents(data.paid))/100;
 const {data:account,error}=await createAdminClient().rpc('dp_company_account',{p_partner:company.id});
 if(error||!account)throw Error('تعذر تحميل حساب الشركة');
 const limit=Math.max(0,Math.min(balance,Number(account.balance)));
 const creditId=randomUUID();
 async function saveAdvance(form:FormData){
   'use server';
   const actor=await employee();
   if(actor.platform_role!=='super_admin'||!(await partnersForEmployee()).some(p=>p.id===partner))throw Error('غير مصرح');
   const amount=String(form.get('amount')??''),reference=String(form.get('reference')??'').trim();
   const url='/admin/now/delivery-partners?partner='+partner+'&date='+date+'&credit=';
   if(!/^\d{1,10}(\.\d{1,2})?$/.test(amount)||Number(amount)<=0||!reference||reference.length>160||date>cairoDate())redirect(url+'invalid#company-credit');
   const result=await createAdminClient().from('dp_company_advances').insert({id:creditId,partner_id:partner,business_date:date,amount,reference,created_by:actor.user_id});
   if(result.error)redirect(url+(result.error.code==='23505'?'duplicate':'failed')+'#company-credit');
   revalidatePath('/admin/now/delivery-partners');
   redirect(url+'saved#company-credit');
 }
 const costs=[{name:'فواتير المطاعم',value:Number(data.restaurant),icon:Receipt,color:'#299850'},{name:'الميكروباصات',value:Number(data.bus_fee),icon:Bus,color:'#8dcc6f'},{name:'أجور التوصيل',value:Number(data.delivery_fee),icon:Bike,color:'#17613c'}];
 return <div dir="rtl" className={styles.root}>
 <div className={styles.screen+' '+styles.root}>
 <header className={styles.heading}><div className={styles.identity}>
 {/* eslint-disable-next-line @next/next/no-img-element */}
 <img src={brandLogo} alt="Navienty Now" width={46} height={46} className={styles.logo} referrerPolicy="no-referrer"/>
 <div><h1>حسابات شركات التوصيل</h1><p>Navienty Now · تسجيل الرحلات ومراجعة الحسابات اليومية</p></div></div><div className={styles.actions}>{isAdmin&&setup}{!data.closed_at&&<a href="#new-trip" className={styles.primary}><Plus size={17}/> رحلة جديدة</a>}</div></header>
 <form method="get" className={styles.filters}>
 {partners.length>1?<label>شركة التوصيل<select name="partner" className={styles.input} defaultValue={partner}>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>:<><input type="hidden" name="partner" value={partner}/><div className={styles.partner}>{company.logo_url?(
 // eslint-disable-next-line @next/next/no-img-element
 <img src={company.logo_url} alt="" width={33} height={33} referrerPolicy="no-referrer"/>
 ):<span className={styles.iconBox}><Building2 size={17}/></span>}<div><span className={styles.hint}>شركة التوصيل</span><br/><strong>{company.name}</strong></div></div></>}
 <label>تاريخ الحساب<input type="date" name="date" className={styles.input} defaultValue={date} required/></label><button className={styles.primary} type="submit"><CalendarDays size={15}/> عرض الحسابات</button><a className={styles.textButton} href={'?partner='+encodeURIComponent(partner)+'&date='+today}>اليوم</a><span className={styles.filterNote}>بتوقيت القاهرة</span></form>
 <nav className={styles.nav} aria-label="أقسام حسابات شركات التوصيل">{!data.closed_at&&<a href="#new-trip">تسجيل رحلة</a>}{!data.closed_at&&<a href="#edit-trips">تعديل الحسابات</a>}<a href="#staff-riders">حسابات المناديب</a><a href="#staff-trips">الرحلات والفواتير</a><a href="#staff-settlement">التسوية اليومية</a></nav>
 <div className={styles.heroGrid}><section className={styles.hero}><div className={styles.heroTop}><span className={styles.iconBox}><Wallet size={21}/></span><span className={styles.status}>{data.closed_at?<CircleCheck size={15}/>:<Clock3 size={15}/>} {data.closed_at?'تقرير مغلق':'كشف مبدئي'}</span></div><span className={styles.heroLabel}>صافي مستحقات اليوم</span><Money value={net}/><span className={styles.hint}>{company.name} · {date}</span></section>
 <section className={styles.panel+' '+styles.costs}><div className={styles.head}><div><h2>توزيع المصروفات</h2><p>المبالغ المسجلة فعلياً</p></div><Receipt size={20}/></div><div className={styles.track}>{total>0&&costs.map(c=><span key={c.name} style={{background:c.color,width:(c.value/total*100)+'%'}}/>)}</div>{costs.map(c=><div className={styles.costRow} key={c.name}><span><c.icon size={17} color={c.color}/>{c.name}</span><Money value={c.value}/></div>)}</section></div>
 <div className={styles.metrics}>{[{label:'المناديب المسجلون اليوم',value:data.riders.length,icon:Users},{label:'إجمالي الرحلات',value:data.trips.length,icon:Bike}].map(m=><div className={styles.metric} key={m.label}><div className={styles.head}><span className={styles.hint}>{m.label}</span><span className={styles.iconBox}><m.icon size={18}/></span></div><strong>{m.value}</strong></div>)}</div>
 <div className={styles.workGrid}>
 {!data.closed_at?<TripForm key={request} partner={partner} date={date} request={request} orders={orders} riders={riders}/>:<section className={styles.panel}><div className={styles.empty}><CircleCheck size={28}/><strong>تم إغلاق حسابات هذا اليوم</strong><span>لا يمكن تسجيل رحلات إضافية في يوم مغلق.</span></div></section>}
 <aside className={styles.aside}><section id="company-credit" className={styles.panel}>
 <h2>حساب {company.name} التراكمي</h2>
 <p className={styles.hint}>كل الأيام المسجلة بما فيها الأيام المفتوحة، بغض النظر عن التاريخ المختار</p>
 <div className={styles.costRow}><span>المستحق بعد خصم عهد المناديب</span><Money value={account.due}/></div>
 <div className={styles.costRow}><span>السداد اليومي</span><Money value={account.paid}/></div>
 <div className={styles.costRow}><span>إجمالي المقدمات</span><Money value={account.advances}/></div>
 <div className={styles.previewTotal}><span>{account.balance>0?'علينا للشركة':account.balance<0?'لنا عند الشركة':'الحساب متوازن'}</span><Money value={Math.abs(account.balance)}/></div>
 {isAdmin&&params.credit&&<p role="status">{params.credit==='saved'?'تم تسجيل المقدم':params.credit==='duplicate'?'المقدم أو المرجع مسجل بالفعل لهذا اليوم':'تعذر التسجيل، راجع المبلغ والمرجع والتاريخ'}</p>}
 {isAdmin&&date<=today&&<details><summary className={styles.secondary}>تسجيل مقدم للشركة</summary>
 <form action={saveAdvance} className={styles.form}>
 <p>دفعة إلى {company.name} بتاريخ {date} تخصم من الحساب التراكمي. لا تسجلها مرة أخرى كسداد يومي أو عهدة مندوب.</p>
 <label className={styles.label}>المبلغ بالجنيه<input name="amount" required type="number" min=".01" max="9999999999.99" step=".01" className={styles.input}/></label>
 <label className={styles.label}>مرجع التحويل أو الإيصال<input required name="reference" maxLength={160} className={styles.input}/></label>
 <button type="submit" className={styles.primary}>تأكيد المقدم</button></form></details>}
 {account.history&&<details><summary>سجل المقدمات ({account.history.length})</summary>
 {account.history.map((h:{id:string;date:string;reference:string;amount:number})=><div key={h.id} className={styles.costRow}><span style={{overflowWrap:'anywhere'}}>{h.date}<br/>{h.reference}</span><Money value={h.amount}/></div>)}</details>}
 </section><section id="staff-settlement" className={styles.panel}><div className={styles.head}><div className={styles.identity}><span className={styles.iconBox}><Wallet size={18}/></span><div><h2>التسوية اليومية</h2><p>{data.closed_at?'تم اعتماد التقرير':'بانتظار الاعتماد'}</p></div></div></div><div className={styles.costRow}><span>إجمالي المصروفات</span><Money value={total}/></div><div className={styles.costRow}><span>استلمه المناديب</span><Money value={advance}/></div><div className={styles.costRow}><span>صافي المستحقات</span><Money value={net}/></div><div className={styles.costRow}><span>المدفوع</span><Money value={Number(data.paid)}/></div><div className={styles.previewTotal}><span>متبقي اليوم قبل مقدمات الشركة</span><Money value={balance}/></div>
 {isAdmin&&(!data.closed_at&&data.trips.length>0?<form action={closePartnerDay} className={styles.form}><input type="hidden" name="partner" value={partner}/><input type="hidden" name="date" value={date}/><label className={styles.check}><input type="checkbox" required name="reviewed" value="yes"/>راجعت جميع الرحلات والفواتير وطابقت الحسابات مع الشركة.</label><button className={styles.danger} type="submit"><ShieldCheck size={16}/> إغلاق اليوم نهائياً</button></form>:data.closed_at&&limit>0?<form action={recordPartnerPayment} className={styles.form}><input type="hidden" name="partner" value={partner}/><input type="hidden" name="date" value={date}/><label className={styles.label}>السداد بحد أقصى {limit} ج<input required type="number" step=".01" min=".01" max={limit} name="payment" className={styles.input}/></label><label className={styles.label}>مرجع التحويل أو إيصال السداد<input required name="reference" maxLength={160} className={styles.input}/></label><button className={styles.primary} type="submit">تسجيل السداد</button></form>:<p className={styles.hint}>{data.closed_at?'لا يوجد سداد إضافي مطلوب لهذا اليوم بعد مراجعة حساب الشركة.':'لا توجد رحلات للتقفيل.'}</p>)}
 {!isAdmin&&<p className={styles.hint}>اعتماد التقرير وتسجيل السداد من صلاحيات الإدارة فقط.</p>}</section>
 <section className={styles.panel}><div className={styles.head}><div><h2>التقرير اليومي</h2><p>تحديث الحسابات أو طباعة التقرير الكامل.</p></div></div><StaffReportTools/></section></aside></div>
 {!data.closed_at&&<EditTrips key={partner+':'+date} trips={edits} partner={partner} date={date} orders={orders}/>}
 <StaffReport key={partner+':'+date} data={data}/>
 <footer className={styles.footer}><span>Navienty Now · Delivery Operations</span><span>جميع المبالغ بالجنيه المصري</span></footer></div>
 <div className={styles.printOnly}><DailyReport data={data} date={date} partner={company.name}/></div>
 </div>;
}
