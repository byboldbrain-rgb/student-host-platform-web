import {requireFinanceAdmin} from '../lib/finance-data';
import {derive} from '@/app/admin/company-accounts/access';
import {randomBytes} from 'node:crypto';
import {redirect} from 'next/navigation';
const url='/admin/now/finance/accountant-access';
async function owner(){
 const ctx=await requireFinanceAdmin();
 if(!ctx.access.is_active||ctx.access.platform_role!=='super_admin')redirect('/admin/unauthorized');
 return ctx;
}
export default async function Page({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {admin}=await owner();
 const {data,error}=await admin.from('dp_accountant_access').select('changed_by').eq('username','accountant').single();
 if(error||!data)throw Error('تعذر تحميل الحساب');
 async function update(form:FormData){
  'use server';
  const {access,admin:db}=await owner();
  const pass=String(form.get('password')??'');
  const disable=form.get('operation')==='disable';
  if(!disable&&(pass.trim().length<12||pass.length>128||pass!==form.get('confirm')))redirect(url+'?status=invalid');
  const salt=randomBytes(16).toString('hex');
  const password_hash=disable?null:salt+':'+(await derive(pass,salt)).toString('hex');
  const result=await db.from('dp_accountant_access').update({password_hash,changed_by:access.user_id,changed_at:new Date().toISOString(),session_hash:null,expires_at:null,failures:0}).eq('username','accountant').select('id').single();
  if(result.error)redirect(url+'?status=error');
  redirect(url+'?status='+(disable?'disabled':'saved'));
 }
 const {status}=await searchParams;
 return <main dir="rtl" className="mx-auto max-w-md rounded-2xl bg-white p-6 shadow-sm">
 <h1 className="text-xl font-bold">دخول محاسب شركات التوصيل</h1>
 <p className="my-4">اسم المستخدم <bdi>accountant</bdi></p>
 <p>المحاسب يقدر يراجع الحسابات ويسجّل المقدمات فقط. تغيير كلمة السر ينهي الجلسة الحالية.</p>
 {status&&<p role="status" className="my-3 font-bold">{status==='saved'?'تم تفعيل الدخول بكلمة السر الجديدة':status==='disabled'?'تم إيقاف الحساب':status==='invalid'?'تأكد من تطابق الكلمتين وطول كلمة السر':'تعذر الحفظ'}</p>}
 <form action={update} className="my-4 grid gap-3">
 <input type="hidden" name="username" value="accountant"/>
 <label>كلمة سر جديدة (١٢ حرفًا على الأقل)<input className="w-full rounded-lg border p-3" type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
 <label>تأكيد كلمة السر<input className="w-full rounded-lg border p-3" type="password" autoComplete="new-password" name="confirm" required/></label>
 <button className="rounded-lg bg-green-800 p-3 text-white">حفظ وتفعيل الحساب</button></form>
 <a className="text-green-800 underline" href="/admin/company-accounts">صفحة دخول المحاسب</a>
 {data.changed_by&&<form action={update} className="mt-6"><button name="operation" value="disable" className="text-red-800">إيقاف دخول المحاسب</button></form>}
 </main>
}