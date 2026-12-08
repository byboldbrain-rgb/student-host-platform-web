'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { BASE, staffContext, requireSupervisor } from './data';
const val=(f:FormData,k:string)=>String(f.get(k)??'').trim();
export async function apply(f:FormData){
 const {staff,db,user}=await staffContext();
 const path=BASE+(staff.role==='order_management_agent'?'/agent':'/zone');
 const data=Object.fromEntries(['bank_reference','actual_received','prep_minutes','batch_code','pickup_name','pickup_phone','driver_phone','vehicle_number','local_rider_phone','description','category','issue_id'].map(k=>[k,val(f,k)]));
 const {error}=await db.schema('now').rpc('operations_apply',{p_actor:user.id,p_order:val(f,'order_id'),p_action:val(f,'action'),p_data:data});
 revalidatePath(path);
 redirect(path+'?'+(error?'error='+encodeURIComponent(error.message.slice(0,200)):'success=1'));
}
export async function assign(f:FormData){
 const {db}=await requireSupervisor();
 const uid=val(f,'user_id'),name=val(f,'display_name'),role=val(f,'role'),area=val(f,'service_area_id');
 if(!name||!['order_management_agent','zone_operations_controller'].includes(role))redirect(BASE+'/team?error=invalid');
 const {data:{user},error:authError}=await db.auth.admin.getUserById(uid);
 if(authError||!user)redirect(BASE+'/team?error=user');
 const {data:existingAdmin}=await db.from('admin_users').select('id').eq('id',uid).maybeSingle();
 const {data:existingFleet}=await db.from('fleet_staff_accounts').select('user_id').eq('user_id',uid).maybeSingle();
 if(existingAdmin||existingFleet)redirect(BASE+'/team?error=use_dedicated_account');
 const {error}=await db.schema('now').from('operations_staff').upsert({user_id:uid,display_name:name,role,service_area_id:role==='zone_operations_controller'?area:null,is_active:val(f,'is_active')==='true',updated_at:new Date().toISOString()});
 revalidatePath(BASE+'/team');redirect(BASE+'/team?'+(error?'error=assignment':'success=1'));
}
