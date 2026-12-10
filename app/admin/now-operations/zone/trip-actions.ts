'use server';
import {revalidatePath} from 'next/cache';
import {staffContext,BASE} from '../data';
export async function tripAction(action:string,trip:string,data:Record<string,unknown>){
 const {db,user,staff}=await staffContext();
 if(!['zone_operations_controller','zone_delivery_rider'].includes(staff.role))return {ok:false,message:'غير مصرح'};
 if(['zone_form','account_editor'].includes(action))return {ok:false,message:'تم فصل التشغيل عن الحسابات؛ حدّث الصفحة لاستخدام النموذج الجديد.'};
 const {error}=action==='pending_invoices'?await db.schema('now').rpc('save_unassigned_invoice_drafts',{p_actor:user.id,p_data:data.invoices}):action==='complete_pickup'?await db.schema('now').rpc('trip_complete_pickup',{p_actor:user.id,p_trip:trip,p_data:data}):['manage_move','manage_return','manage_replace'].includes(action)?await db.schema('now').rpc('trip_manage',{p_actor:user.id,p_source:trip,p_action:action.slice(7),p_data:data}):action==='split'?await db.schema('now').rpc('trip_split',{p_actor:user.id,p_source:trip,p_new:data.new_trip,p_order:data.order_id,p_physical:data.physical_confirmed===true}):action==='draft'?await db.schema('now').rpc('trip_save_draft',{p_actor:user.id,p_trip:trip,p_data:data}):await db.schema('now').rpc('trip_operation',{p_actor:user.id,p_action:action,p_trip:trip,p_data:data});
 if(error&&['complete_pickup','handoff','receive','deliver'].includes(action)&&['order_not_ready','trip_not_collecting','trip_not_handed','trip_not_received'].includes(error.message)&&staff.service_area_id){
  const now=db.schema('now');
  let scoped=now.from('operations_trips').select('id,state').eq('id',trip).eq('service_area_id',staff.service_area_id);
  if(staff.role==='zone_delivery_rider')scoped=scoped.eq('local_rider_id',user.id);
  const {data:current,error:scopeError}=await scoped.maybeSingle();
  if(!scopeError&&current){
   if(current.state==='completed'){
    revalidatePath(BASE+'/zone');revalidatePath(BASE+'/rider');
    return {ok:true,message:'الرحلة مكتملة بالفعل ولا تحتاج إلى إعادة التسليم'};
   }
   if(error.message==='order_not_ready'){
    const links=await now.from('operations_trip_orders').select('order_id').eq('trip_id',current.id);
    const ids=(links.data??[]).map(x=>x.order_id).filter(id=>action!=='deliver'||id===data.order_id);
    if(!links.error&&ids.length){
     const [orders,fleet]=await Promise.all([
      now.from('orders').select('id,order_code,status,payment_status').eq('service_area_id',staff.service_area_id).in('id',ids),
      db.from('fleet_order_ops').select('order_id,stage').in('order_id',ids)
     ]);
     if(!orders.error&&!fleet.error){
      const active=new Set((fleet.data??[]).filter(x=>x.stage!=='new').map(x=>x.order_id));
      const reasons=(orders.data??[]).flatMap(o=>{
       if(action==='receive'&&o.status==='cancelled')return [];
       const reason=o.status==='delivered'?'تم توصيله بالفعل':o.status==='cancelled'?'ملغي':o.payment_status!=='paid'?'الدفع غير مؤكد':active.has(o.id)?'مرتبط بتشغيل Fleet آخر':!(action==='deliver'?o.status==='out_for_delivery':['preparing','out_for_delivery'].includes(o.status))?'حالة الطلب لا تسمح بالإجراء':null;
       return reason?[o.order_code+': '+reason]:[];
      });
      if(reasons.length)return {ok:false,message:reasons.join('؛ ')+' — حدّث الصفحة أو راجع الإدارة قبل متابعة الرحلة'};
     }
    }
   }
  }
 }
 if(error){const errors:Record<string,string>={account_not_ready:'عيّن المندوب أولًا من قسم التشغيل',order_already_accounted:'الفاتورة مسجلة مسبقًا؛ افتح حساب الرحلة أو راجع الإدارة',no_local_rider:'لا يوجد مندوب منطقة نشط. أضف حساب مندوب المنطقة من إدارة الفريق أولًا',trip_not_collecting:'الرحلة ليست في مرحلة الاستلام',invalid_invoices:'راجع الفواتير المسجلة',confirm_invoice_transfer:'أكد أن الفاتورة لم يدفعها المندوب القديم قبل النقل',draft_invoice_on_return:'للأوردر فاتورة مسجلة؛ راجع قيمتها في الحساب قبل الإرجاع',draft_costs_on_empty_trip:'الرحلة بها فواتير يدوية أو مصروفات؛ راجع الإدارة قبل تفريغها',too_many_invoices:'الحد الأقصى 30 فاتورة في الرحلة',duplicate_invoice:'لا يمكن تكرار فاتورة الأوردر',invalid_draft:'راجع بيانات الفواتير والمسودة',invalid_amount:'راجع المبالغ المدخلة',draft_not_available:'الحساب لم يعد متاحًا كمسودة؛ حدّث الصفحة',confirm_no_cost:'أكد عدم وجود تكاليف مستحقة للمندوب القديم',confirm_replacement:'أكد التنسيق مع المندوب وعدم وجود مستحقات',order_already_picked_up:'لا يمكن إرجاع أوردر تم استلامه أو تسجيله جاري التوصيل',account_requires_review:'الرحلة لها حساب مسجل؛ راجع الإدارة',day_closed:'حساب اليوم مغلق',account_changed:'الحساب تغير من جهاز آخر؛ حدّث الصفحة',order_already_assigned:'أحد الطلبات تم توزيعه بالفعل',order_not_ready:'أحد الطلبات غير جاهز أو غير مدفوع',invalid_rider:'راجع اسم ورقم المندوب',invalid_driver:'راجع رقم سائق الميكروباص',invalid_local_rider:'اختر مندوب المنطقة الصحيح',confirm_physical_handoff:'أكد تسليم الأوردر فعليًا',missing_invoice:'أدخل قيمة كل الفواتير',manual_reference_required:'اكتب اسم المطعم ومرجع الفاتورة',order_not_in_trip:'تم نقل الأوردر بالفعل؛ حدّث الصفحة',trip_not_open:'الرحلة لم تعد مفتوحة',too_many_orders:'الحد الأقصى 30 أوردرًا في الرحلة'};
 return {ok:false,message:errors[error.message]??(error.code==='23505'?'الأوردر أو الفاتورة أو المندوب مرتبط برحلة بالفعل':'تعذر الإجراء. راجع البيانات وحدّث الصفحة.')};}
 for(const path of [BASE+'/zone',BASE+'/rider','/admin/now/orders','/admin/now/delivery-partners','/admin/now/finance/delivery-partners','/admin/delivery-partner'])revalidatePath(path);
 return {ok:true,message:action==='pending_invoices'?'تم حفظ الفواتير دون إنشاء رحلة':action==='draft'?'تم حفظ الحساب مؤقتًا':action==='post_invoice'?'تم تسجيل الفواتير في دفتر الشركة':'تم الحفظ'};
}
