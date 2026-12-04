import {cairoDate,checkedDate,partnersForMember,report} from './lib/data';
import {DailyReport} from './components/report';
import {PartnerDashboard} from './components/partner-dashboard';
import {createClient} from '@/src/lib/supabase/server';
import {redirect} from 'next/navigation';

async function logout(){
  'use server';
  await (await createClient()).auth.signOut();
  redirect('/admin/delivery-partner/login');
}
export default async function DeliveryPartnerPage({searchParams}:{searchParams:Promise<{partner?:string;date?:string}>}){
  const params=await searchParams,partners=await partnersForMember();
  if (!partners.length) redirect('/admin/unauthorized');
  const today=cairoDate(),partnerId=params.partner??partners[0].id,date=checkedDate(params.date??today);
  const data=await report(partnerId,date,'partner');
  const partner=partners.find(p=>p.id===partnerId);
  if (!partner) redirect('/admin/unauthorized');
  return <>
    <PartnerDashboard key={partnerId+':'+date} data={data} partners={partners} partner={partner} date={date} today={today} logout={logout}/>
    <div className="hidden print:block"><DailyReport data={data} partner={partner.name} date={date}/></div>
  </>;
}
