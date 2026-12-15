'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { BASE, staffContext, requireSupervisor } from './data';
const val=(f:FormData,k:string)=>String(f.get(k)??'').trim();
export async function apply(f:FormData){
 const {staff,db,user}=await staffContext();
 if(staff.role==='zone_delivery_rider')redirect(BASE+'/rider');
 const path=BASE+(staff.role==='order_management_agent'?'/agent':'/zone');
 const data=Object.fromEntries(['bank_reference','actual_received','prep_minutes','batch_code','pickup_name','pickup_phone','driver_phone','vehicle_number','local_rider_phone','description','category','issue_id'].map(k=>[k,val(f,k)]));
 const action=val(f,'action');
 const {error}=action==='cancel_intake'
  ? await db.schema('now').rpc('operations_cancel_intake',{p_actor:user.id,p_order:val(f,'order_id'),p_expected_status:val(f,'current_status'),p_reason:val(f,'cancellation_reason')})
  : action==='confirm_intake'
  ? await db.schema('now').rpc('operations_confirm_intake_with_notes',{p_actor:user.id,p_order:val(f,'order_id'),p_expected_status:val(f,'current_status'),p_prep_minutes:data.prep_minutes?Number(data.prep_minutes):null,p_bank_reference:data.bank_reference||null,p_agent_note:val(f,'agent_note')||null})
  : await db.schema('now').rpc('operations_apply',{p_actor:user.id,p_order:val(f,'order_id'),p_action:action,p_data:data});
 if(!error){revalidatePath('/admin/now/orders');revalidatePath('/admin/now/orders/'+val(f,'order_id'));revalidatePath(BASE+'/agent');revalidatePath(BASE+'/zone');}
 revalidatePath(path);
 redirect(path+'?'+(error?'error='+encodeURIComponent(error.message.slice(0,200)):'success=1'));
}
export async function resolveRiderIssue(f:FormData){
 const {staff,db,user}=await staffContext();
 if(staff.role!=='order_management_agent')redirect(BASE);
 const path=BASE+'/agent';
 const {error}=await db.schema('now').rpc('resolve_rider_issue_as_agent',{p_actor:user.id,p_issue:val(f,'issue_id'),p_order:val(f,'order_id'),p_resolution:val(f,'description')});
 if(!error){revalidatePath(path);revalidatePath(BASE+'/zone');revalidatePath(BASE+'/rider');}
 redirect(path+'?stage=issues&'+(error?'error='+encodeURIComponent(error.message.slice(0,150)):'success=1'));
}
const teamPath=BASE+'/team';
const fail=(code:string):never=>redirect(teamPath+'?error='+encodeURIComponent(code));
function done(code:string):never{revalidatePath(teamPath);redirect(teamPath+'?success='+code);}
const uuid=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const emailValid=(s:string)=>s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const passwordValid=(s:string)=>s.length>=12&&s.length<=72&&new TextEncoder().encode(s).length<=72;
type DB=Awaited<ReturnType<typeof requireSupervisor>>['db'];
async function fields(db:DB,f:FormData){
 const display_name=val(f,'display_name'),role=val(f,'role'),area=val(f,'service_area_id');
 if(!display_name||display_name.length>100||!['order_management_agent','zone_operations_controller','zone_delivery_rider'].includes(role))fail('invalid');
 if(role!=='order_management_agent'){
  if(!uuid(area))fail('zone_required');
  const {data,error}=await db.schema('now').from('service_areas').select('id').eq('id',area).eq('is_active',true).maybeSingle();
  if(error||!data)fail('zone_required');
 }
 const additional_service_area_ids=role==='zone_operations_controller'?[...new Set(f.getAll('additional_service_area_ids').map(String))].filter(x=>x!==area):[];
 if(additional_service_area_ids.length>100||additional_service_area_ids.some(x=>!uuid(x)))fail('zone_required');
 if(additional_service_area_ids.length){const r=await db.schema('now').from('service_areas').select('id').in('id',additional_service_area_ids);if(r.error||r.data?.length!==additional_service_area_ids.length)fail('zone_required');}
 return {display_name,role,service_area_id:role==='order_management_agent'?null:area,additional_service_area_ids};
}
async function target(db:DB,f:FormData){
 const uid=val(f,'user_id');if(!uuid(uid))fail('not_found');
 const {data:staff,error}=await db.schema('now').from('operations_staff').select('user_id,role,service_area_id,is_active,archived_at,updated_at').eq('user_id',uid).maybeSingle();
 if(error||!staff)fail('not_found');
 const [admin,fleet]=await Promise.all([db.from('admin_users').select('id').eq('id',uid).maybeSingle(),db.from('fleet_staff_accounts').select('user_id').eq('user_id',uid).maybeSingle()]);
 if(admin.error||fleet.error||admin.data||fleet.data)fail('not_dedicated');
 return {uid,staff:staff!};
}
export async function createEmployee(f:FormData){
 const {db}=await requireSupervisor();
 const values=await fields(db,f);
 const email=val(f,'email').toLowerCase(),password=String(f.get('password')??'');
 if(!emailValid(email))fail('email');
 if(!passwordValid(password))fail('password');
 const {data,error}=await db.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{navienty_operations_staff:true},user_metadata:{full_name:values.display_name}});
 if(error||!data.user)fail(error?.code==='email_exists'||error?.code==='user_already_exists'?'email_exists':'auth_create');
 const uid=data.user!.id;
 const membership=await db.schema('now').from('operations_staff').insert({user_id:uid,...values,is_active:val(f,'is_active')!=='false'});
 if(membership.error){
  const check=await db.schema('now').from('operations_staff').select('user_id').eq('user_id',uid).maybeSingle();
  if(!check.error&&!check.data){
   const cleanup=await db.auth.admin.deleteUser(uid);
   if(cleanup.error)fail('cleanup_required');
  }else if(check.error)fail('cleanup_required');
  else done('created');
  fail('assignment');
 }
 done('created');
}
export async function updateEmployee(f:FormData){
 const {db}=await requireSupervisor();const {uid,staff}=await target(db,f);
 if(staff.archived_at)fail('archived');
 const values=await fields(db,f);
 const {data,error}=await db.schema('now').from('operations_staff').update({...values,is_active:val(f,'is_active')==='true',updated_at:new Date().toISOString()}).eq('user_id',uid).eq('updated_at',staff.updated_at).is('archived_at',null).select('user_id').maybeSingle();
 if(error)fail(error.message.includes('operations_staff_has_open_work')?'open_work':'assignment');
 if(!data)fail('stale');
 done('updated');
}
export async function updateEmployeeCredentials(f:FormData){
 const {db}=await requireSupervisor();const {uid,staff}=await target(db,f);
 if(staff.archived_at)fail('archived');
 const email=val(f,'email').toLowerCase(),password=String(f.get('password')??'');
 if(!emailValid(email))fail('email');
 if(password&&!passwordValid(password))fail('password');
 const current=await db.auth.admin.getUserById(uid);
 if(current.error||!current.data.user)fail('not_found');
 const emailChanged=current.data.user?.email?.toLowerCase()!==email;
 if(!emailChanged&&!password)done('updated');
 const {error}=await db.auth.admin.updateUserById(uid,{...(emailChanged?{email,email_confirm:true}:{}),...(password?{password}:{})});
 if(error)fail(error.code==='email_exists'||error.code==='user_already_exists'?'email_exists':'auth_update');
 done('credentials');
}
export async function archiveEmployee(f:FormData){
 const {db}=await requireSupervisor();const {uid,staff}=await target(db,f);
 if(val(f,'confirm')!=='yes')fail('confirm');
 if(staff.archived_at)done('archived');
 const time=new Date().toISOString();
 const {data,error}=await db.schema('now').from('operations_staff').update({archived_at:time,is_active:false,updated_at:time}).eq('user_id',uid).eq('updated_at',staff.updated_at).is('archived_at',null).select('user_id').maybeSingle();
 if(error)fail(error.message.includes('operations_staff_has_open_work')?'open_work':'assignment');
 if(!data)fail('stale');
 done('archived');
}
export async function restoreEmployee(f:FormData){
 const {db}=await requireSupervisor();const {uid,staff}=await target(db,f);
 if(!staff.archived_at)fail('invalid');
 const {data,error}=await db.schema('now').from('operations_staff').update({archived_at:null,is_active:false,updated_at:new Date().toISOString()}).eq('user_id',uid).eq('updated_at',staff.updated_at).select('user_id').maybeSingle();
 if(error||!data)fail('assignment');done('restored');
}
