'use client';

import { useActionState, useEffect, useId, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import {
  ArrowLeft,
  Ban,
  LoaderCircle,
  MessageCircle,
  X,
} from 'lucide-react';

import type { OrderStatus, PaymentStatus } from '../lib/types';
import { transitionOrderAction } from './actions';
import {
  canCancelOrder,
  getNextOrderAction,
  type OrderActionState,
} from './order-domain';
import { phoneDigits } from './order-helpers';

const initialActionState: OrderActionState = {
  outcome: 'idle',
  message: '',
};

function NextSubmitButton({
  label,
  pendingLabel,
  variant,
}: {
  label: string;
  pendingLabel: string;
  variant: 'compact' | 'detail';
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      aria-busy={pending}
      disabled={pending}
      className={[
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-[0_6px_16px_rgba(37,99,235,0.16)] transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200 disabled:cursor-wait disabled:opacity-65',
        variant === 'detail' ? 'w-full text-sm' : 'min-w-[8.25rem]',
      ].join(' ')}
    >
      {pending ? (
        <LoaderCircle aria-hidden="true" className="animate-spin" size={15} />
      ) : (
        <ArrowLeft aria-hidden="true" size={14} />
      )}
      {pending ? pendingLabel : label}
    </button>
  );
}

function CancelSubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      aria-busy={pending}
      disabled={pending}
      className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-200 disabled:cursor-wait disabled:opacity-65"
    >
      {pending ? <LoaderCircle aria-hidden="true" className="animate-spin" size={16} /> : null}
      {pending ? 'جاري الإلغاء…' : 'تأكيد الإلغاء'}
    </button>
  );
}

function HiddenOrderFields({
  orderId,
  status,
  mode,
}: {
  orderId: string;
  status: OrderStatus;
  mode: 'next' | 'cancel' | 'confirm_intake' | 'review_intake';
}) {
  return (
    <>
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="current_status" value={status} />
    </>
  );
}

export default function QuickOrderActions({
  orderId,
  orderCode,
  status,
  customerPhone,
  paymentStatus,
  canConfirmIntake = false,
  variant = 'compact',
}: {
  orderId: string;
  orderCode: string;
  status: OrderStatus;
  customerPhone?: string;
  paymentStatus?: PaymentStatus;
  canConfirmIntake?: boolean;
  variant?: 'compact' | 'detail';
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancellationReasonRef = useRef<HTMLTextAreaElement>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  const instanceId = useId();
  const [nextState, nextAction] = useActionState(
    transitionOrderAction,
    initialActionState,
  );
  const [cancelState, cancelAction] = useActionState(
    transitionOrderAction,
    initialActionState,
  );
  const operation = getNextOrderAction(status);
  const intake = canConfirmIntake && (
    (['awaiting_whatsapp_send','waiting_confirmation','confirmed'].includes(status) && ['pending','awaiting_payment','paid'].includes(paymentStatus??''))
    || (status==='preparing' && ['pending','awaiting_payment'].includes(paymentStatus??''))
  );
  const canCancel = canCancelOrder(status);
  const contactNumber = customerPhone ? phoneDigits(customerPhone) : '';
  const feedback = cancelState.outcome === 'success' ? cancelState : nextState;
  const titleId = `${instanceId}-cancel-title`;
  const helpId = `${instanceId}-cancel-help`;
  const reasonId = `${instanceId}-cancel-reason`;

  useEffect(() => {
    if (cancelState.outcome === 'success' && dialogRef.current?.open) {
      dialogRef.current.close();
    }
  }, [cancelState.outcome]);

  useEffect(() => {
    if (nextState.outcome === 'success' || cancelState.outcome === 'success') {
      window.requestAnimationFrame(() => feedbackRef.current?.focus());
    }
  }, [nextState, cancelState]);

  function openCancellationDialog() {
    dialogRef.current?.showModal();

    if (window.matchMedia('(min-width: 768px)').matches) {
      window.requestAnimationFrame(() => cancellationReasonRef.current?.focus());
    }
  }

  if (!operation && !canCancel && feedback.outcome === 'idle') {
    return null;
  }

  return (
    <div className={variant === 'detail' ? 'space-y-3' : 'min-w-0'}>
      <div className={variant === 'detail' ? 'space-y-2' : 'flex flex-wrap items-center gap-2'}>
        {intake ? (
          <form action={nextAction} onSubmit={e=>{if(!window.confirm('هل تأكدت من استلام الدفع وقبول المطعم لهذا الطلب؟ في الطلبات المجمعة ستظهر مراجعة المبلغ قبل التسجيل.'))e.preventDefault();}}>
            <HiddenOrderFields orderId={orderId} status={status} mode="review_intake" />
            <NextSubmitButton label="تأكيد الطلب والدفع والمطعم" pendingLabel="جاري التأكيد…" variant={variant}/>
          </form>
        ) : operation ? (
          <form action={nextAction}>
            <HiddenOrderFields orderId={orderId} status={status} mode="next" />
            <NextSubmitButton
              label={operation.label}
              pendingLabel={operation.pendingLabel}
              variant={variant}
            />
          </form>
        ) : status === 'awaiting_whatsapp_send' && contactNumber ? (
          <a
            href={`https://wa.me/${contactNumber}`}
            target="_blank"
            rel="noreferrer"
            className={[
              'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-200',
              variant === 'detail' ? 'w-full text-sm' : '',
            ].join(' ')}
          >
            <MessageCircle aria-hidden="true" size={15} />
            فتح واتساب
          </a>
        ) : null}

        {canCancel ? (
          <button
            type="button"
            onClick={openCancellationDialog}
            className={[
              'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-100',
              variant === 'detail' ? 'w-full' : '',
            ].join(' ')}
          >
            <Ban aria-hidden="true" size={14} />
            إلغاء الطلب
          </button>
        ) : null}
      </div>

      {nextState.review&&intake&&<form action={nextAction} className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
        <HiddenOrderFields orderId={orderId} status={status} mode="confirm_intake"/>
        <input type="hidden" name="group_fingerprint" value={nextState.review.fingerprint}/>
        <p className="font-bold">مراجعة دفع المجموعة {nextState.review.group_code}</p>
        {nextState.review.items.map(x=><div key={x.id} className="flex justify-between gap-2 border-b border-slate-200 pb-1"><span>{x.store} · {x.status==='cancelled'?'ملغي':x.payment_status==='paid'?'مدفوع':'غير مدفوع'}</span><b>{Number(x.amount).toFixed(2)} {nextState.review!.currency}</b></div>)}
        <div>إجمالي الطلبات غير الملغاة: <b>{Number(nextState.review.active_total).toFixed(2)}</b></div>
        {Number(nextState.review.cancelled_total)>0&&<p>الطلبات الملغاة مستبعدة: {Number(nextState.review.cancelled_total).toFixed(2)} {nextState.review.currency}</p>}
        {nextState.review.collect&&Number(nextState.review.excluded_fees)>0&&<label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2"><input type="checkbox" required name="excluded_ack" value="yes"/><span>أؤكد عدم تحصيل رسوم الطلب الملغى ({Number(nextState.review.excluded_fees).toFixed(2)} {nextState.review.currency}). لو تم تحصيلها بالفعل راجع الحسابات قبل التأكيد.</span></label>}
        <p className="font-bold text-base">المبلغ المطلوب الآن: {Number(nextState.review.due).toFixed(2)} {nextState.review.currency}</p>
        {nextState.review.collect?<label className="block font-semibold">المبلغ المستلم فعليًا<input key={nextState.review.fingerprint} name="actual_received" required type="number" min="0" step=".01" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2" placeholder="أدخل المبلغ الفعلي"/></label>:<><input type="hidden" name="actual_received" value="0"/><p>دفع هذا الطلب مسجل بالفعل؛ لن يتم تسجيل دفعة جديدة.</p></>}
        <p>تسجيل الدفع لا يعني قبول جميع المطاعم؛ سيتم تحويل هذا الطلب فقط للمنطقة بعد تأكيد قبول مطعمه.</p>
        <NextSubmitButton label="تأكيد الدفع وقبول هذا المطعم" pendingLabel="جاري التأكيد…" variant={variant}/>
      </form>}
      {feedback.outcome !== 'idle' ? (
        <p
          ref={feedbackRef}
          tabIndex={-1}
          role={feedback.outcome === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={[
            'mt-2 max-w-[34rem] rounded-xl border px-3 py-2 text-xs font-semibold leading-5 outline-none focus-visible:ring-4 focus-visible:ring-blue-100',
            feedback.outcome === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900',
          ].join(' ')}
        >
          {feedback.message}
        </p>
      ) : null}

      {canCancel ? (
        <dialog
          ref={dialogRef}
          aria-labelledby={titleId}
          aria-describedby={helpId}
          className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-right text-slate-950 shadow-[0_24px_80px_rgba(15,23,42,0.28)] backdrop:bg-slate-950/50 backdrop:backdrop-blur-[2px]"
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-rose-700">إجراء لا يمكن التراجع عنه من هذه الشاشة</p>
              <h2 id={titleId} className="mt-1 text-lg font-semibold">
                إلغاء الطلب <bdi dir="ltr">{orderCode}</bdi>
              </h2>
              <p id={helpId} className="mt-2 text-xs font-medium leading-5 text-slate-600">
                سيُسجل السبب في الطلب. راجع الرقم والسبب قبل التأكيد.
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-100"
              aria-label="إغلاق نافذة إلغاء الطلب"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </div>

          <form action={cancelAction} className="p-5">
            <HiddenOrderFields orderId={orderId} status={status} mode="cancel" />

            <label htmlFor={reasonId} className="block text-xs font-semibold text-slate-800">
              سبب الإلغاء <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <textarea
              ref={cancellationReasonRef}
              id={reasonId}
              name="cancellation_reason"
              required
              minLength={3}
              aria-required="true"
              placeholder="مثال: المنتج غير متوفر أو العميل طلب الإلغاء"
              className="mt-2 min-h-28 w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm font-medium leading-6 text-slate-950 outline-none placeholder:text-slate-400 focus:border-rose-400 focus:ring-4 focus:ring-rose-100"
            />

            {cancelState.outcome === 'error' ? (
              <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold leading-5 text-rose-900">
                {cancelState.message}
              </p>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-100"
              >
                رجوع بدون إلغاء
              </button>
              <CancelSubmitButton />
            </div>
          </form>
        </dialog>
      ) : null}
    </div>
  );
}
