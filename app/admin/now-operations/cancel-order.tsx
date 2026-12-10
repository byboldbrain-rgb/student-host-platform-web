'use client';
import {useState} from 'react';
import {useFormStatus} from 'react-dom';
import {apply} from './actions';
import c from './agent/agent-workspace.module.css';
function Submit(){const {pending}=useFormStatus();return <button type="submit" className={c.primary+' '+c.cancel+' w-full'} disabled={pending}>{pending?'جاري الإلغاء...':'تأكيد إلغاء الطلب'}</button>}
export default function CancelOrder({id,status,paid}:{id:string;status:string;paid:boolean}){
 const [open,setOpen]=useState(false);
 return open?<form action={apply} className="space-y-2"><input type="hidden" name="order_id" value={id}/><input type="hidden" name="current_status" value={status}/><input type="hidden" name="action" value="cancel_intake"/><p className="text-sm font-semibold text-red-800">{paid?'سيتم إلغاء الطلب فورًا وتسجيل مراجعة مالية للاسترداد. المبلغ لا يُرد تلقائيًا.':'هل أنت متأكد من إلغاء الطلب؟ لو بدأ التجهيز أو التوصيل، أبلغ المطعم ومسؤول المنطقة فورًا.'}</p><label className="block text-sm">سبب الإلغاء<textarea name="cancellation_reason" required minLength={3} maxLength={500} rows={2} className="w-full" placeholder="اكتب سبب الإلغاء"/></label><Submit/><button type="button" className={c.secondary+' w-full'} onClick={()=>setOpen(false)}>رجوع</button></form>:<button type="button" className={c.primary+' '+c.cancel+' w-full'} onClick={()=>setOpen(true)}>إلغاء الطلب</button>;
}
