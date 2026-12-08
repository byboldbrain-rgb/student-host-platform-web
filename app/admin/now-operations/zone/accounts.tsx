import Link from 'next/link';
import {randomUUID} from 'node:crypto';
import {Wallet,Plus,Receipt,ArrowRight,Truck,UserRound} from 'lucide-react';
import {zoneAccounts} from './account-data';
import AccountForm from './account-form';
import styles from '@/app/admin/now/finance/delivery-partners/staff-dashboard.module.css';
import zone from './zone-dashboard.module.css';
import AdminLogoutButton from '@/app/admin/components/AdminLogoutButton';
const path='/admin/now-operations/zone';
export default async function Accounts({selected,mode,tripId,saved,rider}:{selected?:string;mode?:string;tripId?:string;saved?:string;rider?:string}){
 const {staff,today,area,partners,riders,candidates,list}=await zoneAccounts();
 const gross=(t:typeof list[number])=>t.invoices.reduce((a,i)=>a+Math.round(Number(i.amount)*100),0)+Math.round(Number(t.bus_fee)*100)+Math.round(Number(t.delivery_fee)*100);
 const net=(t:typeof list[number])=>gross(t)-Math.round(Number(t.rider_advance??0)*100);
 const money=(x:number)=>(x/100).toFixed(2)+' ج';
 const trip=list.find(t=>t.id===tripId&&!t.closed),showForm=mode==='new'||!!selected||!!trip;
 const grouped=[...new Map(list.map(t=>[t.rider_id,t.rider])).entries()];
 const visible=rider?list.filter(t=>t.rider_id===rider):list;
 return <main dir="rtl" className={styles.root+' '+zone.root}><div className={zone.screen}>
 <header className={styles.heading}><div className={styles.identity}><span className={styles.iconBox}><Wallet size={22}/></span><div><h1>عمليات {area}</h1><p>Navienty Now · {staff.display_name} · {today}</p></div></div><AdminLogoutButton/></header>
 <nav className={zone.mainNav}><Link href={path}><Truck size={17}/> الطلبات</Link><Link href={path+'?stage=accounts'} aria-current="page"><Wallet size={17}/> حسابات المناديب</Link><Link href={path+'?stage=accounts&mode=new'} className={zone.newInvoice}><Plus size={17}/> فاتورة جديدة</Link></nav>
 {saved&&<p role="status" className={styles.message} data-success="true">تم حفظ الحساب في دفتر شركة التوصيل.</p>}
 {tripId&&!trip&&<p role="alert" className={styles.message} data-success="false">الرحلة غير متاحة للتعديل أو الحساب مغلق.</p>}
 <div className={zone.accountSummary}><div><small>الرحلات اليوم</small><strong>{list.length}</strong></div><div><small>الفواتير</small><strong>{list.reduce((a,t)=>a+t.invoices.length,0)}</strong></div><div><small>صافي المستحق قبل التسوية</small><strong>{money(list.reduce((a,t)=>a+net(t),0))}</strong></div></div>
 {showForm&&<section className={styles.panel}><div className={styles.head}><div><h2>{trip?'إضافة فاتورة إلى رحلة موجودة':'تسجيل فاتورة / رحلة جديدة'}</h2><p>يمكن تسجيل فاتورة يدوية حتى بدون أوردر على السيستم</p></div><Link href={path+'?stage=accounts'} className={styles.secondary}>إلغاء / رجوع</Link></div><AccountForm key={trip?.id??selected??'new'} candidates={candidates} partners={partners} riders={riders} selected={selected} request={randomUUID()} date={today} trip={trip}/></section>}
 <section className={styles.panel}><div className={styles.head}><div><h2>حسابات اليوم</h2><p>اضغط على الرحلة لعرض الفواتير أو أضف إليها مباشرة</p></div><Link href={path+'?stage=accounts&mode=new'} className={styles.primary}><Plus size={16}/> فاتورة جديدة</Link></div>
 <nav className={zone.filters}><Link href={path+'?stage=accounts'} aria-current={!rider?'page':undefined}>كل المناديب</Link>{grouped.map(([id,r])=><Link key={id} href={path+'?stage=accounts&rider='+id} aria-current={rider===id?'page':undefined}>{r.name} · {money(list.filter(t=>t.rider_id===id).reduce((a,t)=>a+net(t),0))}</Link>)}</nav>
 <div className={zone.ledgerList}><div className={zone.ledgerHead}><span>المندوب / الرحلة</span><span>الفواتير</span><span>الصافي</span><span>الإجراء</span></div>{visible.map(t=><article key={t.id} className={zone.ledgerRow}><div className={zone.ledgerGrid}><div><strong>{t.rider.name}</strong><small>{t.partner} · {new Date(t.created_at).toLocaleTimeString('ar-EG',{timeZone:'Africa/Cairo'})}</small></div><div><strong>{t.invoices.length} فاتورة</strong><small>إجمالي {money(t.invoices.reduce((s,i)=>s+Math.round(Number(i.amount)*100),0))}</small></div><div><strong>{money(net(t))}</strong><small>{t.closed?'مغلق':'قبل التسوية'}</small></div><div>{!t.closed?<Link href={path+'?stage=accounts&trip='+t.id} className={styles.primary}><Plus size={15}/> إضافة فاتورة</Link>:<span className={styles.status}>مغلق</span>}</div></div><details className={zone.ledgerDetails}><summary>عرض الفواتير وتفاصيل المصروفات</summary>{t.invoices.map(i=><div key={i.id} className={styles.tripLine}><span>{i.order.store_name_ar_snapshot} · {i.order.order_code}</span><b>{money(Math.round(Number(i.amount)*100))}</b></div>)}<div className={styles.tripLine}>الميكروباص <b>{money(Math.round(Number(t.bus_fee)*100))}</b></div><div className={styles.tripLine}>أجرة المندوب <b>{money(Math.round(Number(t.delivery_fee)*100))}</b></div><div className={styles.tripLine}>استلمه المندوب <b>{money(Math.round(Number(t.rider_advance??0)*100))}</b></div></details></article>)}</div>
 {!visible.length&&<div className={styles.empty}><Receipt size={25}/><strong>لا توجد رحلات في القائمة</strong><Link href={path+'?stage=accounts&mode=new'} className={styles.primary}>تسجيل أول فاتورة</Link></div>}</section>
 <footer className={styles.footer}>الرحلات القديمة المختلطة أو غير محددة المنطقة والتسوية النهائية من الإدارة.</footer></div></main>;
}
