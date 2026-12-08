import { redirect } from 'next/navigation';
import { createClient } from '@/src/lib/supabase/server';
import { BASE } from '../data';
import { createAdminClient } from '@/src/lib/supabase/admin';
async function login(f:FormData){'use server';
 const client=await createClient();
 const {data,error}=await client.auth.signInWithPassword({email:String(f.get('email')??'').trim(),password:String(f.get('password')??'')});
 if(error||!data.user)redirect(BASE+'/login?error=1');
 const db=createAdminClient();
 const [staff,admin]=await Promise.all([db.schema('now').from('operations_staff').select('user_id').eq('user_id',data.user.id).eq('is_active',true).is('archived_at',null).maybeSingle(),db.from('admin_users').select('id').eq('id',data.user.id).eq('role','super_admin').eq('is_active',true).maybeSingle()]);
 if(staff.error||admin.error||(!staff.data&&!admin.data)){await client.auth.signOut({scope:'local'});redirect(BASE+'/login?error=1');}
 redirect(BASE);
}
export default async function Page({searchParams}:{searchParams:Promise<{error?:string}>}){
 const {error}=await searchParams;
 return <main dir="rtl" className="mx-auto mt-16 max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-sm space-y-5"><p className="text-xs font-bold tracking-widest text-blue-700">NAVIENTY NOW · OPERATIONS</p><h1 className="text-2xl font-bold">دخول فريق التشغيل</h1><form action={login} className="space-y-4"><label className="block text-sm">البريد الإلكتروني<input name="email" type="email" required autoComplete="username" className="mt-1 w-full rounded-xl border p-3"/></label><label className="block text-sm">كلمة المرور<input name="password" type="password" required autoComplete="current-password" className="mt-1 w-full rounded-xl border p-3"/></label>{error&&<p role="alert" className="text-red-700">تعذر تسجيل الدخول</p>}<button className="w-full rounded-xl bg-blue-700 p-3 text-white">تسجيل الدخول</button></form></main>;
}
