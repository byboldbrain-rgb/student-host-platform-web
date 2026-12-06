'use server';
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/src/lib/supabase/admin';
import { employee,partnersForEmployee,uuid,checkedDate } from '@/app/admin/delivery-partner/lib/data';
function field(f:FormData,k:string){return String(f.get(k)??'').trim();}
function amount(v:string){if(!/^\d{1,10}(\.\d{1,2})?$/.test(v))throw Error('أدخل مبلغاً صحيحاً');return v;}
export async function recordTrip(f:FormData){
 const actor=await employee(); const partner=uuid(field(f,'partner'));const date=checkedDate(field(f,'date'));
 if(!(await partnersForEmployee()).some(p=>p.id===partner))throw Error('غير مصرح');
 const ids=f.getAll('order').map(String),values=f.getAll('amount').map(String);
 if(ids.length!==values.length||!ids.length||ids.length>30||new Set(ids).size!==ids.length)throw Error('راجع الطلبات');
 const invoices=ids.map((id,i)=>({order_id:uuid(id),amount:amount(values[i])}));
 const phone=field(f,'phone'),name=field(f,'name');
 if(!/^01[0-9]{9}$/.test(phone)||!name||name.length>100)throw Error('راجع بيانات المندوب');
 const {error}=await createAdminClient().rpc('dp_record_trip',{p_id:uuid(field(f,'request')),p_partner:partner,p_date:date,p_name:name,p_phone:phone,p_bus:amount(field(f,'bus')),p_delivery:amount(field(f,'delivery')),p_invoices:invoices,p_actor:actor.user_id});
 if(error)throw Error('لم يتم التسجيل. راجع تكرار الطلب أو إغلاق اليوم.');
 revalidatePath('/admin/now/finance/delivery-partners');revalidatePath('/admin/now/delivery-partners');revalidatePath('/admin/delivery-partner');
}

async function settlementContext(f:FormData){
 const actor=await employee();if(actor.platform_role!=='super_admin')throw Error('اعتماد الإدارة مطلوب');
 const partner=uuid(field(f,'partner')),date=checkedDate(field(f,'date'));
 if(!(await partnersForEmployee()).some(p=>p.id===partner))throw Error('غير مصرح');
 return {actor,partner,date};
}
function refresh(){revalidatePath('/admin/now/finance/delivery-partners');revalidatePath('/admin/now/delivery-partners');revalidatePath('/admin/delivery-partner');}
export async function closePartnerDay(f:FormData){
 const {actor,partner,date}=await settlementContext(f);
 if(field(f,'reviewed')!=='yes')throw Error('يجب مطابقة الحسابات أولاً');
 const {error}=await createAdminClient().rpc('dp_close_day',{p_partner:partner,p_date:date,p_actor:actor.user_id});
 if(error)throw Error('تعذر إغلاق اليوم');refresh();
}
export async function recordPartnerPayment(f:FormData){
 const {actor,partner,date}=await settlementContext(f);
 const reference=field(f,'reference');if(!reference||reference.length>160)throw Error('مرجع السداد مطلوب');
 const {error}=await createAdminClient().rpc('dp_record_payment',{p_partner:partner,p_date:date,p_amount:amount(field(f,'payment')),p_reference:reference,p_actor:actor.user_id});
 if(error)throw Error('تعذر تسجيل السداد: راجع الرصيد والمرجع وحالة التقفيل');refresh();
}

export async function editPartnerTrip(f:FormData){
 const actor=await employee(),partner=uuid(field(f,'partner')),date=checkedDate(field(f,'date'));
 if(!(await partnersForEmployee()).some(p=>p.id===partner))throw Error('غير مصرح');
 const revision=field(f,'revision'),name=field(f,'name'),phone=field(f,'phone'),reason=field(f,'reason');
 if(!/^\d+$/.test(revision)||!Number.isSafeInteger(Number(revision))||!name||name.length>100||!/^01[0-9]{9}$/.test(phone)||!reason||reason.length>300)throw Error('راجع البيانات');
 const ids=f.getAll('invoice').map(String),values=f.getAll('amount').map(String);
 if(ids.length!==values.length||!ids.length||ids.length>30||new Set(ids).size!==ids.length)throw Error('راجع الفواتير');
 const invoices=ids.map((id,i)=>({id:uuid(id),amount:amount(values[i])}));
 const {error}=await createAdminClient().rpc('dp_edit_trip',{p_trip:uuid(field(f,'trip')),p_partner:partner,p_date:date,p_revision:Number(revision),p_name:name,p_phone:phone,p_bus:amount(field(f,'bus')),p_delivery:amount(field(f,'delivery')),p_invoices:invoices,p_reason:reason,p_actor:actor.user_id});
 if(error)throw Error('تعذر التعديل: راجع البيانات أو حالة اليوم');
 refresh();
}
