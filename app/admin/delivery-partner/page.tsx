import {cairoDate,checkedDate,partnersForMember,report} from './lib/data';
import {DailyReport,DateFilter} from './components/report';
import {ReportTools} from './components/report-tools';
import {createClient} from '@/src/lib/supabase/server';
import {redirect} from 'next/navigation';
async function logout(){'use server';await (await createClient()).auth.signOut();redirect('/admin/delivery-partner/login');}
export default async function DeliveryPartnerPage({searchParams}:{searchParams:Promise<{partner?:string;date?:string}>}){
 const params=await searchParams,partners=await partnersForMember();
 const partner=params.partner??partners[0].id,date=checkedDate(params.date??cairoDate());
 const data=await report(partner,date,'partner');
 return <main dir="rtl" className="mx-auto min-h-screen max-w-6xl space-y-5 bg-slate-50 p-4 md:p-8"><div className="flex items-center justify-between print:hidden"><h1 className="text-2xl font-bold">Delivery Partner</h1><form action={logout}><button className="rounded-lg border px-4 py-2">تسجيل الخروج</button></form></div><DateFilter partners={partners} partner={partner} date={date}/><ReportTools/><DailyReport data={data} partner={partners.find(p=>p.id===partner)!.name} date={date}/></main>;
}
