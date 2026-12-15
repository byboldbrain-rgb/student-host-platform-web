import Link from 'next/link';
import {redirect} from 'next/navigation';
import ZoneWorkspace from './zone-workspace';
import Accounts from './accounts';
import TripDesk from './trip-desk';
import {loadTrips} from './trip-data';
import {controllerZones,BASE} from '../data';
export default async function Page({searchParams}:{searchParams:Promise<{zone?:string;q?:string;error?:string;success?:string;stage?:string;order?:string;mode?:string;trip?:string;saved?:string;rider?:string;legacy?:string}>}){
 const params=await searchParams;
 const {staff,db,zones}=await controllerZones();
 const zone=params.zone??staff.service_area_id!;
 const path=BASE+'/zone';
 if(zone==='all'){
  const counts=await Promise.all(zones.map(async z=>{const now=db.schema('now');const [orders,trips,accounts]=await Promise.all([now.from('orders').select('id',{count:'exact',head:true}).eq('service_area_id',z.id).eq('payment_status','paid').in('status',['preparing','out_for_delivery']),now.from('operations_trips').select('id',{count:'exact',head:true}).eq('service_area_id',z.id).in('state',['waiting','collecting','handoff','received']),now.from('operations_trips').select('id',{count:'exact',head:true}).eq('service_area_id',z.id).eq('account_saved',false).neq('state','cancelled')]);if(orders.error||trips.error||accounts.error)throw Error('تعذر تحميل ملخص المناطق');return {...z,orders:orders.count??0,trips:trips.count??0,accounts:accounts.count??0};}));
  return <main dir="rtl" className="min-h-screen bg-slate-50 p-4 text-slate-900"><div className="mx-auto max-w-3xl space-y-4"><header className="rounded-2xl bg-green-100 p-4"><h1 className="text-lg font-black">Navienty Now — جميع المناطق</h1><p className="text-sm">{staff.display_name} · اختر منطقة لإدارة طلباتها وحساباتها</p></header>{counts.map(z=><Link key={z.id} href={path+'?zone='+z.id} className="block rounded-2xl border bg-white p-4"><div className="flex justify-between"><h2 className="font-bold">{z.name_ar}</h2><span className="text-xs">{z.is_active?'نشطة':'غير نشطة — تجهيز'}</span></div><div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm"><div><b>{z.orders}</b><p>طلبات مدفوعة نشطة</p></div><div><b>{z.trips}</b><p>رحلات مفتوحة</p></div><div><b>{z.accounts}</b><p>حسابات غير محفوظة</p></div></div><p className="mt-3 text-sm font-bold text-green-800">فتح المنطقة ←</p></Link>)}</div></main>;
 }
 if(!zones.some(z=>z.id===zone))redirect('/admin/unauthorized');
 // Historical workflows remain scoped to the primary area. The multi-zone desk handles current work.
 if(zone===staff.service_area_id){if(params.stage==='accounts')return <Accounts selected={params.order} mode={params.mode} tripId={params.trip} saved={params.saved} rider={params.rider}/>;if(params.legacy==='1'||params.stage||params.q)return <ZoneWorkspace params={params}/>;}
 return <TripDesk key={zone} {...await loadTrips(false,zone)} zones={zones}/>;
}
