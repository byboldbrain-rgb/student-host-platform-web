import {randomUUID} from 'node:crypto';
import {cairoDate,checkedDate,partnersForEmployee,report,recentOrders,partnerRiders} from '@/app/admin/delivery-partner/lib/data';
import {DateFilter,DailyReport} from '@/app/admin/delivery-partner/components/report';
import {ReportTools} from '@/app/admin/delivery-partner/components/report-tools';
import {TripForm} from './trip-form';
export default async function Page({searchParams}:{searchParams:Promise<{partner?:string;date?:string}>}){
 const params=await searchParams,partners=await partnersForEmployee();
 if(!partners.length)return <div dir="rtl" className="rounded-xl border bg-white p-6">لم يتم إعداد شركة توصيل بعد.</div>;
 const partner=params.partner??partners[0].id,date=checkedDate(params.date??cairoDate());
 const data=await report(partner,date,'employee');
 const [orders,riders]=await Promise.all([recentOrders(),partnerRiders(partner)]);
 return <main dir="rtl" className="space-y-5"><h1 className="text-2xl font-bold">حسابات شركات التوصيل</h1><DateFilter partners={partners} partner={partner} date={date}/>{!data.closed_at&&<div className="print:hidden"><TripForm key={partner+date} partner={partner} date={date} request={randomUUID()} orders={orders} riders={riders}/></div>}<ReportTools/><DailyReport data={data} date={date} partner={partners.find(p=>p.id===partner)!.name}/></main>;
}
