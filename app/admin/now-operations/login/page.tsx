import OperationsLoginForm from './login-form';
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
 return <OperationsLoginForm action={login} error={Boolean(error)}/>;
}
