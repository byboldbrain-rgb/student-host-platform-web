'use server';
import {redirect} from 'next/navigation';
import {createClient} from '@/src/lib/supabase/server';
import {validZoneEndpoint} from '@/src/lib/notifications/zone-push';
import {staffContext,BASE} from '../data';
export type ProfileResult={ok:boolean;message:string};
export async function changeOwnPassword(_previous:ProfileResult,form:FormData):Promise<ProfileResult>{
 const {user,staff,db}=await staffContext();
 if(!['zone_operations_controller','zone_delivery_rider'].includes(staff.role)||!user.email)return {ok:false,message:'لا يمكن تغيير كلمة المرور من هذا الحساب.'};
 const current=String(form.get('current')??''),next=String(form.get('next')??''),confirmation=String(form.get('confirmation')??'');
 if(!current||new TextEncoder().encode(current).length>1024)return {ok:false,message:'أدخل كلمة المرور الحالية.'};
 if(next.length<12||new TextEncoder().encode(next).length>72)return {ok:false,message:'كلمة المرور الجديدة يجب أن تكون 12 حرفًا على الأقل وبحد أقصى 72 بايت.'};
 if(next!==confirmation)return {ok:false,message:'كلمتا المرور الجديدتان غير متطابقتين.'};
 if(current===next)return {ok:false,message:'اختر كلمة مرور مختلفة عن الحالية.'};
 const client=await createClient();
 const {data,error}=await client.auth.signInWithPassword({email:user.email,password:current});
 if(error||data.user?.id!==user.id)return {ok:false,message:'كلمة المرور الحالية غير صحيحة أو تعذر التحقق منها.'};
 const {error:updateError}=await client.auth.updateUser({password:next});
 if(updateError)return {ok:false,message:'تعذر تغيير كلمة المرور. راجع شروط كلمة المرور وحاول مرة أخرى.'};
 const endpoint=String(form.get('push_endpoint')??'');
 if(validZoneEndpoint(endpoint))await db.schema('now').from('zone_push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',endpoint);
 await client.auth.signOut({scope:'local'});
 redirect(BASE+'/login');
}
export async function logoutOwnAccount(_previous:ProfileResult,_form:FormData):Promise<ProfileResult>{
 const {user,db}=await staffContext();
 const endpoint=String(_form.get('push_endpoint')??'');
 if(validZoneEndpoint(endpoint))await db.schema('now').from('zone_push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',endpoint);
 const client=await createClient();
 const {error}=await client.auth.signOut({scope:'local'});
 if(error)return {ok:false,message:'تعذر تسجيل الخروج. حاول مرة أخرى.'};
 redirect(BASE+'/login');
}
