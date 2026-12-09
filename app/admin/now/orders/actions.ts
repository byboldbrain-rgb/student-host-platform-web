'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/src/lib/supabase/admin';

import {
  AdminOrderNotFoundError,
  getAdminOrderWithClient,
  requireNowAdmin,
} from '../lib/admin-data';
import type { AdminOrderDetail, OrderStatus } from '../lib/types';
import {
  canCancelOrder,
  getNextOrderAction,
  getOrderStatusLabel,
  type OrderActionState,
  type GroupIntakeQuote,
} from './order-domain';

function value(formData: FormData, key: string) {
  const raw = formData.get(key);
  return typeof raw === 'string' ? raw.trim() : '';
}

function errorState(message: string): OrderActionState {
  return { outcome: 'error', message };
}

function rpcErrorMessage(error: { message?: string; details?: string }) {
  const messages:Record<string,string>={group_quote_changed:'تغيّرت حالة أو قيمة أحد طلبات المجموعة. أعد مراجعة الدفع قبل التأكيد.',group_received_amount_mismatch:'المبلغ المستلم لا يطابق المستحق؛ راجع الدفع.',group_payment_review_required:'المجموعة تحتاج مراجعة مالية (دفعة أو استرجاع أو حالة غير متوافقة).',group_tip_review_required:'المجموعة بها إكرامية؛ تحتاج مراجعة مالية قبل التأكيد.',group_totals_require_review:'إجماليات المجموعة غير متطابقة؛ راجع الحسابات.',group_excluded_fees_ack_required:'أكد استبعاد رسوم الطلب الملغى أولًا.',submitted_payment_proof_required:'إثبات الدفع المطلوب غير موجود أو لا يطابق قيمة الطلب.',group_payment_requires_existing_review:'راجع مبلغ المجموعة أولًا.'};
  if(error.message&&messages[error.message])return messages[error.message];
  return [error.message, error.details].filter(Boolean).join(' — ')
    || 'تعذر تحديث حالة الطلب. حاول مرة أخرى.';
}

export async function transitionOrderAction(
  _previousState: OrderActionState,
  formData: FormData,
): Promise<OrderActionState> {
  const orderId = value(formData, 'order_id');
  const mode = value(formData, 'mode');
  const presentedStatus = value(formData, 'current_status') as OrderStatus;
  const cancellationReason = value(formData, 'cancellation_reason');

  if (!orderId) {
    return errorState('تعذر تحديد الطلب المطلوب. حدّث الصفحة وحاول مرة أخرى.');
  }

  const { supabase, access } = await requireNowAdmin();

  if (!access.permissions.manage_orders) {
    return errorState('ليس لديك صلاحية لتغيير حالة الطلبات.');
  }

  let currentOrder: AdminOrderDetail;
  try {
    currentOrder = await getAdminOrderWithClient(supabase, orderId);
  } catch (error) {
    return errorState(
      error instanceof AdminOrderNotFoundError
        ? 'لم يعد هذا الطلب متاحًا.'
        : 'تعذر قراءة أحدث حالة للطلب. حاول مرة أخرى.',
    );
  }

  if (presentedStatus !== currentOrder.status) {
    revalidatePath('/admin/now/orders');
    revalidatePath(`/admin/now/orders/${orderId}`);
    return errorState(
      `تغيّرت حالة الطلب إلى «${getOrderStatusLabel(currentOrder.status)}». راجع الحالة الحالية قبل تنفيذ خطوة جديدة.`,
    );
  }

  if (mode === 'confirm_intake' || mode === 'review_intake') {
    if (access.platform_role !== 'super_admin') return errorState('ليس لديك صلاحية الإقرار بالدفع من هذه الواجهة.');
    const db=createAdminClient().schema('now');
    if(mode==='review_intake'){
      const {data,error}=await db.rpc('operations_group_intake_quote',{p_actor:access.user_id,p_order:orderId});
      if(error)return errorState(rpcErrorMessage(error));
      if(data)return {outcome:'idle',message:'',review:data as GroupIntakeQuote};
    }
    const fingerprint=value(formData,'group_fingerprint');
    const received=value(formData,'actual_received');
    if(fingerprint&&!/^\d{1,10}(\.\d{1,2})?$/.test(received))return errorState('أدخل المبلغ المستلم فعليًا.');
    const { error } = await db.rpc('operations_confirm_intake_reviewed', {
      p_actor: access.user_id, p_order: orderId, p_expected_status: presentedStatus,
      p_fingerprint: fingerprint||null,p_received:fingerprint?Number(received):null,p_excluded_ack:value(formData,'excluded_ack')==='yes',
    });
    if (error) return errorState(rpcErrorMessage(error));
    revalidatePath('/admin/now'); revalidatePath('/admin/now/orders');
    revalidatePath('/admin/now/orders/[id]','page');
    revalidatePath('/admin/now-operations/agent'); revalidatePath('/admin/now-operations/zone');
    return { outcome: 'success', message: `تم تأكيد الطلب ${currentOrder.order_code} وتسجيل الدفع وقبول المطعم وتحويله للمنطقة.` };
  }

  let newStatus: OrderStatus;
  let note: string;
  let reason: string | null = null;

  if (mode === 'cancel') {
    if (!canCancelOrder(currentOrder.status)) {
      return errorState('لا يمكن إلغاء طلب تم توصيله أو إلغاؤه بالفعل.');
    }

    if (cancellationReason.length < 3) {
      return errorState('اكتب سببًا واضحًا لإلغاء الطلب (٣ أحرف على الأقل).');
    }

    newStatus = 'cancelled';
    note = 'تم إلغاء الطلب بواسطة فريق تشغيل Navienty Now.';
    reason = cancellationReason;
  } else if (mode === 'next') {
    const nextAction = getNextOrderAction(currentOrder.status);

    if (!nextAction) {
      return errorState('لا توجد خطوة تشغيلية تالية متاحة لهذا الطلب.');
    }

    newStatus = nextAction.toStatus;
    note = nextAction.auditNote;
  } else {
    return errorState('الإجراء المطلوب غير صحيح.');
  }

  const { error } = await supabase
    .schema('now')
    .rpc('transition_order_status', {
      p_order_id: orderId,
      p_new_status: newStatus,
      p_note: note,
      p_cancellation_reason: reason,
    });

  if (error) {
    return errorState(rpcErrorMessage(error));
  }

  revalidatePath('/admin/now');
  revalidatePath('/admin/now/orders');
  revalidatePath(`/admin/now/orders/${orderId}`);

  return {
    outcome: 'success',
    message: mode === 'cancel'
      ? `تم إلغاء الطلب ${currentOrder.order_code} وتسجيل السبب.`
      : `تم تحديث الطلب ${currentOrder.order_code} إلى «${getOrderStatusLabel(newStatus)}».`,
  };
}
