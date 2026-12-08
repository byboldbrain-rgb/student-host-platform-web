'use server';
import {revalidatePath} from 'next/cache';
import {staffContext,BASE} from '../data';
import {cairoDate,uuid} from '@/app/admin/delivery-partner/lib/data';
const get=(f:FormData,k:string)=>String(f.get(k)??'').trim();
const amount=(x:string)=>{if(!/^\d{1,10}(\.\d{1,2})?$/.test(x))throw Error('راجع المبالغ');return x;};
export async function saveZoneTrip(f:FormData){
 const {staff,db,user}=await staffContext();
 if(staff.role!=='zone_operations_controller')throw Error('غير مصرح');
 if(get(f,'date')!==cairoDate())throw Error('تغير يوم الحساب؛ حدّث الصفحة');
 const ids=f.getAll('order').map(String),amounts=f.getAll('amount').map(String);
 if(!ids.length||ids.length>30||ids.length!==amounts.length||new Set(ids).size!==ids.length)throw Error('راجع الطلبات');
 const {error}=await db.rpc('dp_zone_record_trip',{p_actor:user.id,p_id:uuid(get(f,'request')),p_partner:uuid(get(f,'partner')),p_date:get(f,'date'),p_name:get(f,'name'),p_phone:get(f,'phone'),p_bus:amount(get(f,'bus')),p_delivery:amount(get(f,'delivery')),p_advance:amount(get(f,'advance')),p_invoices:ids.map((id,i)=>({order_id:uuid(id),amount:amount(amounts[i])}))});
 if(error){const msg=error.message;throw Error(msg.includes('order_already_accounted')||error.code==='23505'?'أحد الطلبات مسجل بالفعل؛ حدّث الصفحة.':msg.includes('Day closed')?'الحساب اليومي مغلق.':msg.includes('rider_name_mismatch')?'رقم المندوب مرتبط باسم مختلف؛ راجع الإدارة.':'تعذر الحفظ؛ راجع الحسابات والصلاحيات.');}
 for(const p of [BASE+'/zone','/admin/now/delivery-partners','/admin/now/finance/delivery-partners','/admin/delivery-partner'])revalidatePath(p);
}
