'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDownToLine, ArrowUpRight, Bike, Building2, Bus, CalendarDays, ChevronDown, CircleCheck, Clock3, LayoutDashboard, Receipt, RefreshCw, Search, ShieldCheck, Users, Wallet } from 'lucide-react';
import type { Amounts, Partner, Report } from '../lib/data';
import styles from './partner-dashboard.module.css';

const cents = (value: number) => Math.round(Number(value) * 100);
const sum = (value: Amounts) => (cents(value.restaurant) + cents(value.bus_fee) + cents(value.delivery_fee) - cents(value.rider_advance??0)) / 100;
const money = (value: number) => Number(value).toLocaleString('en-EG', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const count = (value: number) => value.toLocaleString('ar-EG');
const dateLabel = (value: string) => new Intl.DateTimeFormat('ar-EG', {dateStyle:'long',timeZone:'UTC'}).format(new Date(value + 'T12:00:00Z'));
const timeLabel = (value: string) => new Intl.DateTimeFormat('ar-EG', {hour:'numeric',minute:'2-digit',timeZone:'Africa/Cairo'}).format(new Date(value));
const matches = (haystack: string, needle: string) => haystack.toLocaleLowerCase().includes(needle.trim().toLocaleLowerCase());

function Money({value, small = false}:{value:number;small?:boolean}) {
  return <span className={small ? styles.moneySmall : styles.money} dir="ltr">{money(value)} <span>EGP</span></span>;
}

function PartnerLogo({partner, compact=false}:{partner:Partner;compact?:boolean}) {
  const [failed,setFailed]=useState(false);
  const logo=partner.logo_url;
  return <span className={compact?styles.avatarSmall:styles.avatar}>
    {logo&&!failed?(
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logo} alt={'شعار '+partner.name} referrerPolicy="no-referrer" onError={()=>setFailed(true)} width={compact?33:40} height={compact?33:40}/>
    ):compact?partner.name.slice(0,1):<Building2 size={20}/>}
  </span>;
}

function NowBrandLogo() {
  const [failed,setFailed]=useState(false);
  return <span className={styles.brandMark}>
    {failed?'N':(
      // eslint-disable-next-line @next/next/no-img-element
      <img src="https://thordzscvetvuqofbbei.supabase.co/storage/v1/object/public/Restaurants/799251574_122115097341334030_4349953856305248492_n%20(2).jpg" alt="Navienty Now" width={48} height={48} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>
    )}
  </span>;
}

export function PartnerDashboard({data, partners, partner, date, today, logout}:{data:Report;partners:Partner[];partner:Partner;date:string;today:string;logout:()=>Promise<void>}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query,setQuery] = useState('');
  const [tripQuery,setTripQuery] = useState('');
  const [riderFilter,setRiderFilter] = useState('');
  const total = sum(data);
  const advance=Number(data.rider_advance??0),gross=(cents(total)+cents(advance))/100;
  const balance = (cents(total)-cents(data.paid))/100;
  const paid = Number(data.paid);
  const paidPercent = total>0 ? Math.min(100,Math.max(0,paid/total*100)) : 0;
  const costs = [
    {label:'فواتير المطاعم', amount:Number(data.restaurant), icon:Receipt, color:'green'},
    {label:'الميكروباصات', amount:Number(data.bus_fee), icon:Bus, color:'lime'},
    {label:'أجور التوصيل', amount:Number(data.delivery_fee), icon:Bike, color:'forest'},
  ];
  const riders = data.riders.filter(r=>matches(r.name+' '+r.phone,query));
  const trips = data.trips.filter(t=>(!riderFilter||t.rider_id===riderFilter)&&matches(t.name+' '+t.invoices.map(i=>i.code+' '+i.store).join(' '),tripQuery));
  const jumpToTrips = (id:string) => {setRiderFilter(id);setTripQuery('');document.getElementById('partner-trips')?.scrollIntoView({behavior:'smooth',block:'start'});};
  return <div dir="rtl" className={styles.shell+' print:hidden'}>
    <aside className={styles.sidebar}>
      <div className={styles.brand}><NowBrandLogo/><div><strong dir="ltr">Navienty <span>Now</span></strong><small dir="ltr">PARTNER PORTAL</small></div></div>
      <div className={styles.workspace}><PartnerLogo key={partner.id+(partner.logo_url??"")} partner={partner}/><div><small>مساحة العمل</small><strong>{partner.name}</strong></div></div>
      <nav aria-label="أقسام لوحة الشريك" className={styles.nav}>
        <small>الحسابات المالية</small>
        <a className={styles.active} href="#partner-overview"><LayoutDashboard size={18}/> نظرة عامة</a>
        <a href="#partner-riders"><Users size={18}/> حسابات المناديب</a>
        <a href="#partner-trips"><Receipt size={18}/> الرحلات والفواتير</a>
        <a href="#partner-settlement"><Wallet size={18}/> التسوية اليومية</a>
      </nav>
      <div className={styles.sidebarBottom}><div className={styles.secure}><ShieldCheck size={19}/><div><strong>حساب شركة التوصيل</strong><small>عرض الحسابات المالية الخاصة بك</small></div></div><form action={logout}><button className={styles.logout} type="submit">تسجيل الخروج <ArrowUpRight size={16}/></button></form></div>
    </aside>
    <main className={styles.main}>
      <header className={styles.topbar}><div className={styles.breadcrumb}><span>بوابة الشركاء</span><span>/</span><strong>الحسابات المالية</strong></div><div className={styles.topAccount}><span className={styles.statusDot}/><span>{partner.name}</span><PartnerLogo key={partner.id+(partner.logo_url??"")} partner={partner} compact/></div></header>
      <div className={styles.content} id="partner-overview">
        <div className={styles.heading}><div><h1>الحسابات المالية</h1><p>تابع مصروفات الرحلات ومستحقات شركتك في مكان واحد.</p></div><div className={styles.actions}><button className={styles.secondaryButton} onClick={()=>startTransition(()=>router.refresh())} disabled={pending}><RefreshCw size={16} className={pending?styles.spin:undefined}/>{pending?'جارٍ التحديث':'تحديث'}</button><button className={styles.primaryButton} onClick={()=>window.print()}><ArrowDownToLine size={17}/> تصدير التقرير PDF</button></div></div>
        <form method="get" className={styles.filters}>
          {partners.length>1?<label><span>شركة التوصيل</span><div className={styles.field}><Building2 size={17}/><select name="partner" defaultValue={partner.id}>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><ChevronDown size={15}/></div></label>:<input type="hidden" name="partner" value={partner.id}/>}
          <label><span>تاريخ الحساب</span><div className={styles.field}><CalendarDays size={17}/><input name="date" type="date" required defaultValue={date}/></div></label>
          <button type="submit" className={styles.primaryButton}>عرض الحسابات</button><a className={styles.textButton} href={'?partner='+encodeURIComponent(partner.id)+'&date='+today}>اليوم</a>
          <span className={styles.filterNote}>بتوقيت القاهرة</span>
        </form>
        <div className={styles.heroGrid}>
          <section className={styles.hero} aria-label="إجمالي المستحقات">
            <div className={styles.heroTop}><span className={styles.heroIcon}><Wallet size={22}/></span><span className={styles.heroStatus}>{data.closed_at?<CircleCheck size={15}/>:<Clock3 size={15}/>} {data.closed_at?'تقرير مغلق':'كشف مبدئي'}</span></div>
            <p>إجمالي مستحقات اليوم</p><Money value={total}/><small>{dateLabel(date)} · {partner.name}</small>
          </section>
          <section className={styles.costCard}><div className={styles.sectionHead}><div><h2>توزيع المصروفات</h2><p>تفاصيل تكاليف اليوم حسب النوع</p></div><Receipt size={21}/></div>
            <div className={styles.costTrack} aria-label="نسب المصروفات">{gross>0&&costs.map(c=><span key={c.color} data-tone={c.color} style={{width:Math.max(0,c.amount/gross*100)+'%'}}/>)}</div>
            {costs.map(c=><div className={styles.costRow} key={c.color}><span className={styles.costDot} data-tone={c.color}/><span>{c.label}</span><Money value={c.amount} small/><small>{total>0?Math.round(c.amount/total*100):0}%</small></div>)}
          </section>
        </div>
        <div className={styles.kpiGrid}>{[{label:'المناديب المسجلون اليوم',value:data.riders.length,icon:Users,caption:'مندوب لديه معاملة'},{label:'إجمالي الرحلات',value:data.trips.length,icon:Bike,caption:'رحلة مسجلة'}].map(k=><div className={styles.kpi} key={k.label}><div><span>{k.label}</span><span className={styles.kpiIcon}><k.icon size={19}/></span></div><strong>{count(k.value)}</strong><small>{k.caption}</small></div>)}</div>
        <section id="partner-riders" className={styles.panel}><div className={styles.panelHead}><div><h2>حسابات المناديب <span className={styles.count}>{count(data.riders.length)}</span></h2><p>كشف حساب كل مندوب وتفاصيل مصروفاته.</p></div><label className={styles.search}><Search size={17}/><input aria-label="بحث عن مندوب" placeholder="ابحث بالاسم أو الهاتف" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
          {riders.length>0?<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>المندوب</th><th>الرحلات</th><th>المطاعم</th><th>الميكروباصات</th><th>التوصيل</th><th>استلمه المندوب</th><th>صافي المستحق</th><th>التفاصيل</th></tr></thead><tbody>{riders.map(r=><tr key={r.rider_id}><td><div className={styles.person}><span className={styles.avatarSmall}>{r.name.slice(0,1)}</span><div><strong>{r.name}</strong><small dir="ltr">{r.phone}</small></div></div></td><td>{count(r.trips)}</td><td><Money value={r.restaurant} small/></td><td><Money value={r.bus_fee} small/></td><td><Money value={r.delivery_fee} small/></td><td><Money value={r.rider_advance??0} small/></td><td><strong><Money value={sum(r)} small/></strong></td><td><button className={styles.textButton} onClick={()=>jumpToTrips(r.rider_id)}>عرض <ArrowUpRight size={14}/></button></td></tr>)}</tbody><tfoot><tr><th colSpan={2}>إجمالي اليوم لجميع المناديب</th><td><Money value={data.restaurant} small/></td><td><Money value={data.bus_fee} small/></td><td><Money value={data.delivery_fee} small/></td><td><Money value={advance} small/></td><td><Money value={total} small/></td><td/></tr></tfoot></table></div>:<div className={styles.empty}><span><Users size={25}/></span><strong>{query?'لا توجد نتائج مطابقة':'لا توجد حسابات مناديب لهذا اليوم'}</strong><p>{query?'جرب البحث باسم أو رقم مختلف.':'هتظهر هنا حسابات المناديب بمجرد تسجيل الرحلات بواسطة Navienty.'}</p></div>}
        </section>
        <section id="partner-trips" className={styles.panel}><div className={styles.panelHead}><div><h2>الرحلات والفواتير <span className={styles.count}>{count(data.trips.length)}</span></h2><p>راجع تفاصيل كل رحلة والمبالغ المسجلة عليها.</p></div><div className={styles.tripFilters}><label className={styles.search}><Search size={17}/><input aria-label="بحث عن رحلة" placeholder="رقم الطلب أو المطعم" value={tripQuery} onChange={e=>setTripQuery(e.target.value)}/></label><select aria-label="تصفية حسب المندوب" className={styles.riderSelect} value={riderFilter} onChange={e=>setRiderFilter(e.target.value)}><option value="">كل المناديب</option>{data.riders.map(r=><option key={r.rider_id} value={r.rider_id}>{r.name}</option>)}</select></div></div>
          {trips.length? <div className={styles.tripList}>{trips.map(t=><details key={t.id} className={styles.trip}><summary><span className={styles.kpiIcon}><Bike size={20}/></span><div className={styles.tripTitle}><strong>{t.name}</strong><small>{timeLabel(t.created_at)} · {count(t.invoices.length)} فاتورة</small></div><Money value={sum(t)} small/><ChevronDown className={styles.chevron} size={17}/></summary><div className={styles.tripBody}>{t.invoices.map((i,index)=><div key={i.code+'-'+index} className={styles.invoice}><div><strong>{i.store}</strong><small dir={i.manual?"rtl":"ltr"}>{i.manual?"فاتورة يدوية · "+i.code.slice(7,15):i.code}</small></div><Money value={i.amount} small/></div>)}<div className={styles.invoice}><span>الميكروباص</span><Money value={t.bus_fee} small/></div><div className={styles.invoice}><span>التوصيل</span><Money value={t.delivery_fee} small/></div><div className={styles.invoice}><span>استلمه المندوب (خصم)</span><Money value={t.rider_advance??0} small/></div></div></details>)}</div>:<div className={styles.empty}><span><Receipt size={25}/></span><strong>{tripQuery||riderFilter?'لا توجد رحلات مطابقة':'لا توجد رحلات مسجلة'}</strong><p>ستظهر تفاصيل الفواتير والمصروفات هنا عند توفرها.</p></div>}
        </section>
        <section id="partner-settlement" className={styles.panel}><div className={styles.panelHead}><div><h2>التسوية اليومية</h2><p>إجمالي المستحقات، المدفوعات والرصيد لهذا التاريخ فقط.</p></div><span className={styles.settlementStatus}>{data.closed_at?<CircleCheck size={17}/>:<Clock3 size={17}/>} {data.closed_at?'مغلق':'غير معتمد بعد'}</span></div><div className={styles.settlementGrid}><div><small>صافي المستحقات</small><Money value={total}/></div><div><small>إجمالي المدفوعات</small><Money value={paid}/></div><div><small>الرصيد المتبقي</small><Money value={balance}/></div></div><p className={styles.progressLabel}>إجمالي المصروفات: <Money value={gross} small/> · استلمه المناديب: <Money value={advance} small/></p><div className={styles.progress}><span style={{width:paidPercent+'%'}}/></div><p className={styles.progressLabel}>{total>0?Math.round(paidPercent)+'% من حساب اليوم تم سداده':'لا توجد مبالغ مستحقة مسجلة لهذا التاريخ.'}</p></section>
        <footer className={styles.footer}>Navienty Now · Partner Portal <span>المبالغ بالجنيه المصري · الحسابات حسب التاريخ المحدد</span></footer>
      </div>
    </main>
  </div>;
}
