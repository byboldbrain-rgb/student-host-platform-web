'use server';
import {revalidatePath} from 'next/cache';
import {staffContext,BASE} from '../data';
export async function tripAction(action:string,trip:string,data:Record<string,unknown>){
 const {db,user,staff}=await staffContext();
 if(!['zone_operations_controller','zone_delivery_rider'].includes(staff.role))return {ok:false,message:'غير مصرح'};
 const {error}=['manage_move','manage_return','manage_replace'].includes(action)?await db.schema('now').rpc('trip_manage',{p_actor:user.id,p_source:trip,p_action:action.slice(7),p_data:data}):action==='split'?await db.schema('now').rpc('trip_split',{p_actor:user.id,p_source:trip,p_new:data.new_trip,p_order:data.order_id,p_physical:data.physical_confirmed===true}):action==='draft'?await db.schema('now').rpc('trip_save_draft',{p_actor:user.id,p_trip:trip,p_data:data}):await db.schema('now').rpc('trip_operation',{p_actor:user.id,p_action:action,p_trip:trip,p_data:data});
 if(error){const errors:Record<string,string>={confirm_no_cost:'أكد عدم وجود تكاليف مستحقة للمندوب القديم',confirm_replacement:'أكد التنسيق مع المندوب وعدم وجود مستحقات',order_already_picked_up:'لا يمكن إرجاع أوردر تم استلامه',account_requires_review:'الرحلة لها حساب مسجل؛ راجع الإدارة',day_closed:'حساب اليوم مغلق',account_changed:'الحساب تغير من جهاز آخر؛ حدّث الصفحة',order_already_assigned:'أحد الطلبات تم توزيعه بالفعل',order_not_ready:'أحد الطلبات غير جاهز أو غير مدفوع',invalid_rider:'راجع اسم ورقم المندوب',invalid_driver:'راجع رقم سائق الميكروباص',invalid_local_rider:'اختر مندوب المنطقة الصحيح',confirm_physical_handoff:'أكد تسليم الأوردر فعليًا',missing_invoice:'أدخل قيمة كل الفواتير',manual_reference_required:'اكتب اسم المطعم ومرجع الفاتورة',order_not_in_trip:'تم نقل الأوردر بالفعل؛ حدّث الصفحة',trip_not_open:'الرحلة لم تعد مفتوحة',too_many_orders:'الحد الأقصى 30 أوردرًا في الرحلة'};
 return {ok:false,message:errors[error.message]??(error.code==='23505'?'الأوردر أو الفاتورة أو المندوب مرتبط برحلة بالفعل':'تعذر الإجراء. راجع البيانات وحدّث الصفحة.')};}
 for(const path of [BASE+'/zone',BASE+'/rider','/admin/now/orders','/admin/now/delivery-partners','/admin/now/finance/delivery-partners','/admin/delivery-partner'])revalidatePath(path);
 return {ok:true,message:'تم الحفظ'};
}
