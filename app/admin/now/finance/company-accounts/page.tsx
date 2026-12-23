import {randomUUID} from 'node:crypto';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {cairoDate,checkedDate} from '@/app/admin/delivery-partner/lib/data';
import {requireFinanceAdmin} from '../lib/finance-data';
import {Money} from '../delivery-partners/staff-report';
import styles from '../delivery-partners/staff-dashboard.module.css';

export default async function Page({searchParams}:{searchParams:Promise<{partner?:string;date?:string;credit?:string}>}){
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
   const url='/admin/now/finance/company-accounts?partner='+partner+'&date='+date+'&credit=';
   if(!/^\d{1,10}(\.\d{1,2})?$/.test(amount)||Number(amount)<=0||!reference||reference.length>160||date>cairoDate())redirect(url+'invalid#company-credit');
   const result=await db.from('dp_company_advances').insert({id:creditId,partner_id:partner,business_date:date,amount,reference,created_by:actor.user_id});
   if(result.error)redirect(url+(result.error.code==='23505'?'duplicate':'failed')+'#company-credit');
   revalidatePath('/admin/now/finance/company-accounts');
   redirect(url+'saved#company-credit');
 }

 return <main dir="rtl" className={styles.root}>
 <div className="mx-auto max-w-5xl space-y-5">
 <h1 className="text-2xl font-bold">حسابات شركات التوصيل</h1>
 <form className="flex flex-wrap items-end gap-3">
 <label className={styles.label}>الشركة<select className={styles.input} name="partner" defaultValue={partner}>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label className={styles.label}>يوم التشغيل<input type="date" name="date" required max={today} defaultValue={date} className={styles.input}/></label>
 <button className={styles.primary}>عرض الحساب</button></form>
 <div key={partner+date} className="grid items-start gap-5 md:grid-cols-2">
 <section className={styles.panel}><h2>{company.name} · {date}</h2>
 <div className={styles.previewTotal}><span>مبيعات {account.orders} طلب مسلّم</span><Money value={account.sales}/></div>
 <p className={styles.hint}>إجمالي الطلبات المسلّمة المرتبطة برحلات اليوم شامل التوصيل. المبيعات لا تُضاف لمستحقات الشركة.</p>
 {account.manual>0&&<p>فواتير يدوية ضمن التكلفة فقط ({account.manual})</p>}
 <div className={styles.costRow}><span>الفواتير</span><Money value={account.cost}/></div>
 <div className={styles.costRow}><span>الميكروباصات</span><Money value={account.bus}/></div>
 <div className={styles.costRow}><span>أجور التوصيل</span><Money value={account.fees}/></div>
 <div className={styles.costRow}><span>يُخصم ما استلمه المناديب</span><Money value={account.rider}/></div>
 <div className={styles.costRow}><strong>صافي تكلفة اليوم</strong><Money value={net}/></div>
 <div className={styles.costRow}><span>مقدمات اليوم</span><Money value={account.day_credit}/></div>
 <div className={styles.costRow}><span>سداد اليوم</span><Money value={account.day_paid}/></div>
 </section>
 <section id="company-credit" className={styles.panel}>
 <h2>حساب {company.name} التراكمي</h2>
 <p className={styles.hint}>كل الأيام المسجلة بما فيها الأيام المفتوحة، بغض النظر عن التاريخ المختار</p>
 <div className={styles.costRow}><span>المستحق بعد خصم عهد المناديب</span><Money value={account.due}/></div>
 <div className={styles.costRow}><span>السداد اليومي</span><Money value={account.paid}/></div>
 <div className={styles.costRow}><span>إجمالي المقدمات</span><Money value={account.advances}/></div>
 <div className={styles.previewTotal}><span>{account.balance>0?'علينا للشركة':account.balance<0?'لنا عند الشركة':'الحساب متوازن'}</span><Money value={Math.abs(account.balance)}/></div>
 {params.credit&&<p role="status">{params.credit==='saved'?'تم تسجيل المقدم':params.credit==='duplicate'?'المقدم أو المرجع مسجل بالفعل لهذا اليوم':'تعذر التسجيل، راجع المبلغ والمرجع والتاريخ'}</p>}
 {date<=today&&<details><summary className={styles.secondary}>تسجيل مقدم للشركة</summary>
 <form action={saveAdvance} className={styles.form}>
 <p>دفعة إلى {company.name} بتاريخ {date} تخصم من الحساب التراكمي. لا تسجلها مرة أخرى كسداد يومي أو عهدة مندوب.</p>
 <label className={styles.label}>المبلغ بالجنيه<input name="amount" required type="number" min=".01" max="9999999999.99" step=".01" className={styles.input}/></label>
 <label className={styles.label}>مرجع التحويل أو الإيصال<input required name="reference" maxLength={160} className={styles.input}/></label>
 <button type="submit" className={styles.primary}>تأكيد المقدم</button></form></details>}
 {account.history&&<details><summary>سجل المقدمات ({account.history.length})</summary>
 {account.history.map((h:{id:string;date:string;reference:string;amount:number})=><div key={h.id} className={styles.costRow}><span style={{overflowWrap:'anywhere'}}>{h.date}<br/>{h.reference}</span><Money value={h.amount}/></div>)}</details>}
 </section></div></div></main>
}