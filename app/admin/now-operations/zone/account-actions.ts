'use server';
import {revalidatePath} from 'next/cache';
import {staffContext,BASE} from '../data';
import {cairoDate,uuid} from '@/app/admin/delivery-partner/lib/data';
const get=(f:FormData,k:string)=>String(f.get(k)??'').trim();
const amount=(x:string)=>{if(!/^\d{1,10}(\.\d{1,2})?$/.test(x))throw Error('راجع المبالغ');return x;};
export async function saveZoneTrip(f:FormData):Promise<{ok:boolean;message:string}>{
 try{
 const {staff,db,user}=await staffContext();
 if(staff.role!=='zone_operations_controller')return {ok:false,message:'غير مصرح'};
 if(get(f,'date')!==cairoDate())return {ok:false,message:'تغير يوم الحساب؛ حدّث الصفحة'};
 const ids=f.getAll('order').map(String),amounts=f.getAll('amount').map(String),stores=f.getAll('store').map(String),refs=f.getAll('receipt').map(String);
 if(!ids.length||ids.length>30||[amounts,stores,refs].some(x=>x.length!==ids.length)||new Set(ids.filter(Boolean)).size!==ids.filter(Boolean).length)return {ok:false,message:'راجع الفواتير'};
 const trip=get(f,'trip'),rev=get(f,'revision');
 const {error}=await db.rpc('dp_zone_save_account',{p_actor:user.id,p_request:uuid(get(f,'request')),p_partner:uuid(get(f,'partner')),p_date:get(f,'date'),p_name:get(f,'name'),p_phone:get(f,'phone'),p_bus:amount(get(f,'bus')),p_delivery:amount(get(f,'delivery')),p_advance:amount(get(f,'advance')),p_invoices:ids.map((id,i)=>id?{order_id:uuid(id),amount:amount(amounts[i])}:{manual_store:stores[i].trim(),receipt_ref:refs[i].trim(),amount:amount(amounts[i])}),p_trip:trip?uuid(trip):null,p_revision:trip?Number(rev):null,p_reason:trip?get(f,'reason'):null});
 if(error){const m=error.message;return {ok:false,message:m.includes('order_already_accounted')||error.code==='23505'?'الفاتورة أو الطلب مسجل بالفعل. راجع الحسابات.':m.includes('Day closed')?'حساب اليوم مغلق.':m.includes('rider_name_mismatch')?'اسم المندوب لا يطابق الرقم المسجل.':m.includes('trip_changed')?'تم تعديل الرحلة؛ أعد فتحها.':m.includes('rider_mismatch')?'المندوب لا يطابق مندوب الطلب.':m.includes('manual_receipt_reference_required')?'رقم الفاتورة واسم المطعم مطلوبان.':'تعذر الحفظ؛ راجع البيانات والصلاحيات.'};}
 for(const p of [BASE+'/zone','/admin/now/delivery-partners','/admin/now/finance/delivery-partners','/admin/delivery-partner'])revalidatePath(p);
 return {ok:true,message:'تم تسجيل الحساب بنجاح'};
 }catch{return {ok:false,message:'راجع البيانات أو أعد تسجيل الدخول.'};}
}

export async function saveConfirmedInvoice(id:string,value:string):Promise<{ok:boolean;message:string}>{
 try{const {staff,db,user}=await staffContext();if(staff.role!=='zone_operations_controller')return {ok:false,message:'غير مصرح'};const {error}=await db.schema('now').rpc('record_confirmed_invoice',{p_actor:user.id,p_order:uuid(id),p_amount:amount(value.trim())});if(error)return {ok:false,message:error.message==='order_already_accounted'||error.code==='23505'?'الفاتورة مسجلة بالفعل؛ حدّث الصفحة':error.message==='legacy_account_required'?'سجل الحساب مع المندوب من النموذج القديم':'تعذر حفظ الفاتورة؛ راجع حالة الطلب'};for(const p of [BASE+'/zone','/admin/now/delivery-partners'])revalidatePath(p);return {ok:true,message:'تم حفظ الفاتورة كمسودة'};}catch{return {ok:false,message:'راجع قيمة الفاتورة'};}
}
