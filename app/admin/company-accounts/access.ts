import 'server-only';
import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {createAdminClient} from '@/src/lib/supabase/admin';
export const path='/admin/company-accounts';
const name='__Secure-dp-accountant';
const options={httpOnly:true,secure:true,sameSite:'strict' as const,path};
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export function derive(password:string,salt:string){
 return new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,{N:131072,r:8,p:1,maxmem:192*1024*1024},(err,key)=>err?reject(err):resolve(key)));
}
export async function session(){
 const token=(await cookies()).get(name)?.value;
 if(!token)return null;
 const admin=createAdminClient();
 const {data}=await admin.from('dp_accountant_access').select('id').eq('username','accountant').eq('session_hash',digest(token)).gt('expires_at',new Date().toISOString()).maybeSingle();
 return data?{admin,access:{user_id:data.id,is_active:true}}:null;
}
export async function login(form:FormData){
 'use server';
 const failed=path+'?failed=1';
 const password=String(form.get('password')??'');
 if(form.get('username')!=='accountant'||password.length<12||password.length>128)redirect(failed);
 const db=createAdminClient();
 const {data:h}=await db.rpc('dp_accountant_attempt');
 if(!h||typeof h!=='string')redirect(failed);
 const [salt,expected]=h.split(':');
 if(!timingSafeEqual(await derive(password,salt),Buffer.from(expected,'hex')))redirect(failed);
 const token=randomBytes(32).toString('hex');
 const {data}=await db.from('dp_accountant_access').update({session_hash:digest(token),expires_at:new Date(Date.now()+43200000).toISOString(),failures:0}).eq('username','accountant').eq('password_hash',h).select('id').maybeSingle();
 if(!data)redirect(failed);
 (await cookies()).set(name,token,{...options,maxAge:43200});
 redirect(path);
}
export async function logout(){
 'use server';
 const jar=await cookies(),token=jar.get(name)?.value;
 if(token)await createAdminClient().from('dp_accountant_access').update({session_hash:null,expires_at:null}).eq('session_hash',digest(token));
 jar.set(name,'',{...options,maxAge:0});
 redirect(path);
}