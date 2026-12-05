import PartnerLoginForm from './login-form';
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
 return <PartnerLoginForm login={login} error={Boolean(error)}/>;
}
