import Link from 'next/link';
import AdminLogoutButton from '@/app/admin/components/AdminLogoutButton';
import {randomUUID} from 'node:crypto';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {cairoDate,checkedDate} from '@/app/admin/delivery-partner/lib/data';
import {requireFinanceAdmin} from '../lib/finance-data';
import c from '@/app/admin/now-operations/zone/trip-desk.module.css';
import {Wallet,ReceiptText,History,RefreshCw,Plus,CalendarDays} from 'lucide-react';
const panel='min-w-0 rounded-[14px] border border-[#dce6dd] bg-[#eaf1eb]';
const field='min-w-0 w-full rounded-lg border border-[#cddfce] bg-white px-3 py-2 text-base focus:outline-green-700';
const money=(value:number)=><b className="whitespace-nowrap tabular-nums"><bdi dir="ltr">{Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</bdi> ج</b>;
function row(label:string,value:number){return <div className={c.orderLine}><span>{label}</span>{money(value)}</div>}

export default async function Page({searchParams}:{searchParams:Promise<{partner?:string;date?:string;credit?:string;view?:string}>}){
 const {access,admin}=await requireFinanceAdmin();
 if(!access.is_active)redirect('/admin/unauthorized');
 const params=await searchParams,today=cairoDate(),date=checkedDate(params.date??today);
 const listing=await admin.from('dp_partners').select('id,name').order('name');
 if(listing.error)throw Error('تعذر تحميل الشركات');
 const partners=listing.data as {id:string;name:string}[];
 const company=partners.find(p=>p.id===params.partner)??partners[0];
 if(!company)return <p>لا توجد شركات</p>;
 const partner=company.id;
 const {data:account,error}=await admin.rpc('dp_finance_day',{p_partner:partner,p_date:date});
 if(error||!account)throw Error('تعذر تحميل الحساب');
 const net=Math.round((account.cost+account.bus+account.fees-account.rider)*100)/100;
  const creditId=randomUUID();
 async function saveAdvance(form:FormData){
   'use server';
   const {access:actor,admin:db}=await requireFinanceAdmin();
   if(!actor.is_active)redirect('/admin/unauthorized');
   const amount=String(form.get('amount')??''),reference=String(form.get('reference')??'').trim();
   const url='/admin/now/finance/company-accounts?partner='+partner+'&date='+date+'&view=advance&credit=';
   if(!/^\d{1,10}(\.\d{1,2})?$/.test(amount)||Number(amount)<=0||!reference||reference.length>160||date>cairoDate())redirect(url+'invalid#company-credit');
   const result=await db.from('dp_company_advances').insert({id:creditId,partner_id:partner,business_date:date,amount,reference,created_by:actor.user_id});
   if(result.error)redirect(url+(result.error.code==='23505'?'duplicate':'failed')+'#company-credit');
   revalidatePath('/admin/now/finance/company-accounts');
   redirect(url+'saved#company-credit');
 }

 const tabs=[
   {id:'balance',label:'الرصيد',icon:Wallet},
   {id:'day',label:'حركة اليوم',icon:ReceiptText},
   {id:'advance',label:'تسجيل مقدم',icon:Plus},
   {id:'history',label:'السجل',icon:History},
 ];
 const view=tabs.find(t=>t.id===params.view)?.id??'balance';
 const base='/admin/now/finance/company-accounts?partner='+partner+'&date='+date;
 const url=base+'&view='+view;
 const mobileHide=(visible:boolean)=>visible?'':' max-[821px]:hidden';
 const history:{id:string;date:string;reference:string;amount:number}[]=account.history??[];
 const success=params.credit==='saved';
 const controls=(<form key={url} className="flex min-w-0 flex-wrap items-center gap-2">
 <input type="hidden" name="view" value={view}/><input type="hidden" name="partner" value={partner}/>
 <label className="flex items-center gap-2 text-sm"><CalendarDays size={17}/><input aria-label="يوم التشغيل" className={field} type="date" name="date" required max={today} defaultValue={date}/></label>
 <button className={c.secondary}>عرض</button>
 {date!==today&&<a className={c.secondary} href={url.replace(date,today)}>اليوم</a>}
 <a aria-label="تحديث الحساب" href={url} className={c.icon}><RefreshCw size={17}/></a>
 </form>);
 return <main dir="rtl" className={c.root} data-zone="true">
 <header className={c.header}>
 <div><strong>Navienty <span>Now</span></strong><small>حسابات شركات التوصيل · {company.name}</small></div>
 <div className={c.headerActions}>{controls}<a className={c.secondary} href="/admin/now/finance">المالية</a><AdminLogoutButton/></div>
 </header>
 <header className={c.mobileHeader}>
 {/* eslint-disable-next-line @next/next/no-img-element */}
 <img src="/api/operations/zone-logo?v=20261211" alt="Navienty Now" width={160} height={64}/>
 </header>
 <div className="hidden max-[821px]:grid gap-2 pb-3">
 <div className="flex items-center justify-between gap-2"><h1 className="text-sm font-bold">حسابات الشركات · {company.name}</h1><a href="/admin/now/finance" className={c.secondary}>المالية</a></div>
 {(view==='day'||view==='advance')&&controls}
 </div>
 <nav aria-label="شركات التوصيل" className="mb-3 flex flex-wrap gap-2 max-[821px]:flex-nowrap max-[821px]:overflow-x-auto rounded-xl border border-[#dce6dd] bg-white p-2">
 {partners.map(p=><a key={p.id} aria-current={partner===p.id?'page':undefined} href={url.replace(partner,p.id)} className={'shrink-0 rounded-lg px-4 py-2 text-sm font-bold '+(partner===p.id?'bg-green-200 text-green-950':'bg-slate-100 text-slate-700 hover:bg-green-50')}>{p.name}</a>)}</nav>
 <div key={base} className="grid items-start gap-3 xl:grid-cols-3">
 <section className={panel+mobileHide(view==='balance')}><div className={c.panelHead}><h2><Wallet size={18}/>رصيد الشركة</h2><span>كل الأيام</span></div>
 <div className="grid gap-2 p-2.5">
 <div className="rounded-xl bg-[#185d38] p-4 text-white"><div className="text-sm font-bold">{account.balance>0?'علينا للشركة':account.balance<0?'لنا عند الشركة':'الحساب متوازن'}</div>
 <div className="mt-2 text-2xl">{money(Math.abs(account.balance))}</div></div>
 <div className={c.card}><strong>تفاصيل الرصيد</strong>
 {row('المستحق بعد خصم عهد المناديب',account.due)}
 {row('إجمالي السداد',account.paid)}
 {row('إجمالي المقدمات',account.advances)}
 <small>يشمل الأيام المفتوحة ولا يتغير باختيار تاريخ آخر</small></div>
 <Link href={base+'&view=advance#company-credit'} className={c.primary}><Plus size={18}/>تسجيل مقدم</Link></div></section>
 <section className={panel+mobileHide(view==='day')}><div className={c.panelHead}><h2><ReceiptText size={18}/>حركة اليوم</h2><span>{date}</span></div>
 <div className="grid gap-2 p-2.5">
 <div className={c.card}><div className={c.cardTitle}><strong>المبيعات</strong><span className="rounded-lg bg-green-100 px-2 py-1 text-xs font-bold">{account.orders} طلب مسلّم</span></div>
 <div className="text-2xl text-[#237c45]">{money(account.sales)}</div>
 <small>طلبات رحلات اليوم المسلّمة شاملة التوصيل. لا تُضاف للمستحقات</small></div>
 <div className={c.card}><strong>تكاليف التشغيل</strong>
 {row('الفواتير',account.cost)}
 {account.manual>0&&<small>منها {account.manual} فاتورة يدوية محسوبة في التكلفة فقط</small>}
 {row('الميكروباصات',account.bus)}{row('أجور التوصيل',account.fees)}{row('يُخصم ما استلمه المناديب',account.rider)}
 <div className="flex flex-wrap justify-between rounded-lg bg-green-50 p-3 text-sm font-bold text-green-900">صافي التكلفة {money(net)}</div></div>
 <div className={c.card}>{row('مقدمات اليوم',account.day_credit)}{row('سداد اليوم',account.day_paid)}</div></div></section>
 <section id="company-credit" className={panel+' scroll-mt-40'+mobileHide(view==='advance'||view==='history')}><div className={c.panelHead}><h2><Wallet size={18}/>المقدمات</h2><span className={mobileHide(view==='advance')}>{date}</span>{view==='history'&&<span className="min-[821px]:hidden">كل الأيام</span>}</div>
 <div className="grid gap-2 p-2.5">
 <div className={mobileHide(view==='advance')}>
 {params.credit&&<p role="status" className={'mb-2 rounded-lg p-3 text-sm '+(success?'bg-green-100 text-green-950':'bg-amber-100 text-amber-950')}>{success?'تم تسجيل المقدم وتحديث الرصيد':params.credit==='duplicate'?'المقدم أو المرجع مسجل بالفعل لهذا اليوم':'تعذر التسجيل، راجع المبلغ والمرجع والتاريخ'}</p>}
 {date<=today&&<form action={saveAdvance} className={c.card}>
 <label className="grid gap-1 text-sm font-bold">المبلغ بالجنيه<input className={field} type="number" inputMode="decimal" name="amount" required min=".01" max="9999999999.99" step=".01" placeholder="0.00"/></label>
 <label className="grid gap-1 text-sm font-bold">مرجع التحويل أو الإيصال<input className={field} name="reference" required maxLength={160} placeholder="رقم العملية"/></label>
 <small>يُخصم من الرصيد التراكمي. لا تسجّله كسداد أو عهدة مندوب مرة تانية</small>
 <button className={c.primary}>تأكيد المقدم لشركة {company.name}</button></form>}
 </div>
 <div className={mobileHide(view==='history')}><div className={c.card}><h2 className="flex items-center gap-2 font-bold"><History size={17}/>سجل المقدمات ({history.length})</h2>
 {!history.length&&<small>لم تُسجّل مقدمات لهذه الشركة بعد</small>}
 <div className="min-[821px]:max-h-80 min-[821px]:overflow-y-auto">{history.map(h=><div key={h.id} className={c.orderLine}><div><bdi>{h.date}</bdi><small className="break-all">{h.reference}</small></div>{money(h.amount)}</div>)}</div></div>
 </div></div></section></div>
 <nav aria-label="أقسام حساب الشركة" className="fixed inset-x-0 bottom-0 z-50 hidden max-[821px]:grid grid-cols-4 gap-1 border-t border-[#dce6dd] bg-white px-2 pt-2 shadow-[0_-4px_18px_rgba(24,52,39,0.06)]" style={{paddingBottom:'calc(8px + env(safe-area-inset-bottom, 0px))'}}>
 {tabs.map(({id,label,icon:Icon})=><Link key={id} href={base+'&view='+id} replace scroll={true} aria-current={view===id?'page':undefined} className={'flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-bold '+(view===id?'bg-green-100 text-green-900':'text-[#536c5b] hover:bg-green-50')}>
 <Icon size={20} aria-hidden="true"/>{label}</Link>)}
 </nav></main>
}
