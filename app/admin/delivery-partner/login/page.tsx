import {redirect} from 'next/navigation';
import {createClient} from '@/src/lib/supabase/server';
async function login(f:FormData){
 'use server';
 const email=String(f.get('email')??'').trim(),password=String(f.get('password')??'');
 const {error}=await (await createClient()).auth.signInWithPassword({email,password});
 if(error)redirect('/admin/delivery-partner/login?error=1');
 redirect('/admin/delivery-partner');
}
export default async function Page({searchParams}:{searchParams:Promise<{error?:string}>}){
 const {error}=await searchParams;
 return <main dir="rtl" className="mx-auto mt-16 max-w-md space-y-5 rounded-2xl border bg-white p-8"><h1 className="text-2xl font-bold">NAVIENTY · Delivery Partner</h1><p>تسجيل الدخول لمسؤولي شركات التوصيل</p><form action={login} className="space-y-3"><label className="block">البريد الإلكتروني<input name="email" type="email" autoComplete="username" required className="block w-full rounded-lg border p-3"/></label><label className="block">كلمة المرور<input name="password" type="password" autoComplete="current-password" required className="block w-full rounded-lg border p-3"/></label>{error&&<p role="alert">تعذر تسجيل الدخول.</p>}<button className="w-full rounded-xl bg-slate-950 p-3 text-white">دخول</button></form></main>;
}
