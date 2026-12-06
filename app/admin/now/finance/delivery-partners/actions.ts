'use server';
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/src/lib/supabase/admin';
import { employee,partnersForEmployee,uuid,checkedDate } from '@/app/admin/delivery-partner/lib/data';
function field(f:FormData,k:string){return String(f.get(k)??'').trim();}
function amount(v:string){if(!/^\d{1,10}(\.\d{1,2})?$/.test(v))throw Error('أدخل مبلغاً صحيحاً');return v;}
export async function recordTrip(f:FormData){
 const actor=await employee(); const partner=uuid(field(f,'partner'));const date=checkedDate(field(f,'date'));
 if(!(await partnersForEmployee()).some(p=>p.id===partner))throw Error('غير مصرح');
 const ids=f.getAll('order').map(String),values=f.getAll('amount').map(String),kinds=f.getAll('invoice_kind').map(String),stores=f.getAll('manual_store').map(v=>String(v).trim());
 const linked=ids.filter(Boolean);
 if(ids.length!==values.length||!ids.length||ids.length>30||new Set(linked).size!==linked.length||kinds.length!==ids.length||stores.length!==ids.length)throw Error('راجع الطلبات والفواتير');
 const invoices=ids.map((id,i)=>{
   const value=amount(values[i]);
   if(kinds[i]==='manual'&&!id&&stores[i]&&stores[i].length<=120)return {manual_store:stores[i],amount:value};
   if(kinds[i]==='linked'&&id&&!stores[i])return {order_id:uuid(id),amount:value};
   throw Error('راجع نوع الفاتورة واسم المطعم');
 });
 const phone=field(f,'phone'),name=field(f,'name');
 if(!/^01[0-9]{9}$/.test(phone)||!name||name.length>100)throw Error('راجع بيانات المندوب');
 const {error}=await createAdminClient().rpc('dp_record_trip_v2',{p_id:uuid(field(f,'request')),p_partner:partner,p_date:date,p_name:name,p_phone:phone,p_bus:amount(field(f,'bus')),p_delivery:amount(field(f,'delivery')),p_invoices:invoices,p_actor:actor.user_id,p_advance:amount(field(f,'advance')||'0')});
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
 const orders=f.getAll('new_order').map(String),stores=f.getAll('new_store').map(v=>String(v).trim()),amounts=f.getAll('new_amount').map(String);
 if(orders.length!==stores.length||orders.length!==amounts.length||orders.length+ids.length>30||new Set(orders.filter(Boolean)).size!==orders.filter(Boolean).length)throw Error('راجع الفواتير الجديدة');
 const additions=orders.map((order,i)=>{
   const value=amount(amounts[i]);
   if(order&&!stores[i])return {order_id:uuid(order),amount:value};
   if(!order&&stores[i]&&stores[i].length<=120)return {manual_store:stores[i],amount:value};
   throw Error('راجع مصدر الفاتورة الجديدة');
 });
 const {error}=await createAdminClient().rpc('dp_edit_trip_v2',{p_trip:uuid(field(f,'trip')),p_partner:partner,p_date:date,p_revision:Number(revision),p_name:name,p_phone:phone,p_bus:amount(field(f,'bus')),p_delivery:amount(field(f,'delivery')),p_invoices:invoices,p_reason:reason,p_actor:actor.user_id,p_advance:amount(field(f,'advance')),p_new_invoices:additions});
 if(error)throw Error('تعذر التعديل: راجع البيانات أو حالة اليوم');
 refresh();
}
