import Link from 'next/link';
import {randomUUID} from 'node:crypto';
import {cairoDate,checkedDate,employee,partnersForEmployee,report,recentOrders,partnerRiders,editableTrips} from '@/app/admin/delivery-partner/lib/data';
import {DateFilter,DailyReport} from '@/app/admin/delivery-partner/components/report';
import {ReportTools} from '@/app/admin/delivery-partner/components/report-tools';
import {TripForm} from './trip-form';
import {EditTrips} from './edit-trips';
import {closePartnerDay,recordPartnerPayment} from './actions';
export default async function Page({searchParams}:{searchParams:Promise<{partner?:string;date?:string}>}){
 const params=await searchParams,partners=await partnersForEmployee(),access=await employee();
 const request=randomUUID();
 if(!partners.length)return <div dir="rtl" className="space-y-3 rounded-xl border bg-white p-6"><p>لم يتم إعداد شركة توصيل بعد.</p>{access.platform_role==='super_admin'&&<Link href="/admin/now/delivery-partners/setup" className="inline-block rounded-lg bg-blue-700 px-4 py-2 text-white">إعداد شركات التوصيل والصلاحيات</Link>}</div>;
 const partner=params.partner??partners[0].id,date=checkedDate(params.date??cairoDate());
 const data=await report(partner,date,'employee');
 const [orders,riders,edits]=await Promise.all([recentOrders(),partnerRiders(partner),data.closed_at?Promise.resolve([]):editableTrips(partner,date)]);
 return <main dir="rtl" className="space-y-5"><h1 className="text-2xl font-bold">حسابات شركات التوصيل</h1>{access.platform_role==='super_admin'&&<Link href="/admin/now/delivery-partners/setup" className="inline-block rounded-lg border px-4 py-2 print:hidden">إعداد الشركات والصلاحيات</Link>}<DateFilter partners={partners} partner={partner} date={date}/>{!data.closed_at&&<div className="print:hidden"><TripForm key={request} partner={partner} date={date} request={request} orders={orders} riders={riders}/></div>}{access.platform_role==='super_admin'&&<section className="space-y-3 rounded-xl border bg-white p-4 print:hidden"><h2 className="font-bold">اعتماد وسداد الشركة</h2>{!data.closed_at&&data.trips.length>0?<form action={closePartnerDay} className="space-y-3"><input type="hidden" name="partner" value={partner}/><input type="hidden" name="date" value={date}/><label className="flex gap-2"><input type="checkbox" required name="reviewed" value="yes"/>راجعت جميع الرحلات والفواتير وطابقت الحسابات مع الشركة</label><button className="rounded-lg bg-slate-900 px-4 py-2 text-white">إغلاق اليوم نهائياً</button></form>:data.closed_at?<form action={recordPartnerPayment} className="space-y-3"><input type="hidden" name="partner" value={partner}/><input type="hidden" name="date" value={date}/><label className="block">المبلغ المدفوع (ج)<input required type="number" step=".01" min=".01" name="payment" className="block rounded-lg border p-2"/></label><label className="block">مرجع التحويل أو إيصال السداد<input required name="reference" maxLength={160} className="block rounded-lg border p-2"/></label><button className="rounded-lg bg-slate-900 px-4 py-2 text-white">تسجيل السداد</button></form>:<p>لا توجد رحلات للتقفيل.</p>}</section>}{!data.closed_at&&<EditTrips key={partner+':'+date} trips={edits} partner={partner} date={date}/>}<ReportTools/><DailyReport data={data} date={date} partner={partners.find(p=>p.id===partner)!.name}/></main>;
}
