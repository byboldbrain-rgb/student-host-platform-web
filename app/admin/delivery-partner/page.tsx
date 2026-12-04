import {cairoDate,checkedDate,partnersForMember,report} from './lib/data';
import {DailyReport,DateFilter} from './components/report';
import {ReportTools} from './components/report-tools';
export default async function DeliveryPartnerPage({searchParams}:{searchParams:Promise<{partner?:string;date?:string}>}){
 const params=await searchParams,partners=await partnersForMember();
 const partner=params.partner??partners[0].id,date=checkedDate(params.date??cairoDate());
 const data=await report(partner,date,'partner');
 return <main dir="rtl" className="mx-auto min-h-screen max-w-6xl space-y-5 bg-slate-50 p-4 md:p-8"><h1 className="text-2xl font-bold">Delivery Partner</h1><DateFilter partners={partners} partner={partner} date={date}/><ReportTools/><DailyReport data={data} partner={partners.find(p=>p.id===partner)!.name} date={date}/></main>;
}
