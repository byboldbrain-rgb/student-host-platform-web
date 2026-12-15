import 'server-only';
import {loadProductItems} from './product-items-data';
import { redirect } from 'next/navigation';
import { createClient } from '@/src/lib/supabase/server';
import { createAdminClient } from '@/src/lib/supabase/admin';

export const BASE='/admin/now-operations';
export type Role='order_management_agent'|'zone_operations_controller'|'zone_delivery_rider';
export type Staff={user_id:string;role:Role;service_area_id:string|null;additional_service_area_ids:string[];display_name:string;is_active:boolean};
export async function identity(){
 const {data:{user}}=await (await createClient()).auth.getUser();
 if(!user) redirect(BASE+'/login');
 return user;
}
export async function staffContext(){
 const user=await identity();
 const db=createAdminClient();
 const {data,error}=await db.schema('now').from('operations_staff').select('user_id,role,service_area_id,additional_service_area_ids,display_name,is_active').eq('user_id',user.id).eq('is_active',true).is('archived_at',null).maybeSingle();
 if(error||!data) redirect('/admin/unauthorized');
 const staff=data as Staff;
 if((!['order_management_agent','zone_operations_controller','zone_delivery_rider'].includes(staff.role))||(staff.role!=='order_management_agent'&&!staff.service_area_id)) redirect('/admin/unauthorized');
 return {user,db,staff};
}
export async function requireSupervisor(){
 const user=await identity();const db=createAdminClient();
 const {data}=await db.from('admin_users').select('id').eq('id',user.id).eq('role','super_admin').eq('is_active',true).maybeSingle();
 if(!data)redirect('/admin/unauthorized');
 return {user,db};
}
export const agentStages=['new','customer_confirmed','payment_verified'];
export const zoneStages=['restaurant_confirmed','accepted','dispatch_requested','rider_assigned','picked_up','microbus_departed','local_rider_notified','zone_received','out_for_delivery','delivered'];
export type Work={order_id:string;stage:string;agent_id:string|null;agent_note:string|null;controller_id:string|null;prep_eta:string|null;batch_code:string|null;pickup_name:string|null;pickup_phone:string|null;driver_phone:string|null;vehicle_number:string|null;departed_at:string|null;local_rider_phone:string|null;updated_at:string};
export type Issue={id:string;order_id:string;category:string;description:string;status:string};
export type Order={id:string;order_code:string;status:string;payment_status:string;customer_name:string;customer_phone:string;store_id:string;store_name_ar_snapshot:string;service_area_id:string;area_name_ar_snapshot:string;address:string;landmark:string|null;notes:string|null;total_amount:number;created_at:string;order_group_id:string|null};
export async function loadWorkspace(role:Role,search:string){
 const {staff,db}=await staffContext();
 if(staff.role!==role)redirect(BASE);
 const now=db.schema('now');
 const isZone=role==='zone_operations_controller';
 let query=now.from('orders').select('id,order_code,status,payment_status,customer_name,customer_phone,store_id,store_name_ar_snapshot,service_area_id,area_name_ar_snapshot,address,landmark,notes,total_amount,created_at,order_group_id').order('created_at',{ascending:false});
 if(isZone)query=query.eq('service_area_id',staff.service_area_id!);
 if(search)query=query.eq('order_code',search);
 else query=query.or('status.not.in.(delivered,cancelled),created_at.gte.'+new Date(Date.now()-7*86400000).toISOString());
 const result=await query.limit(200);if(result.error)throw new Error(result.error.message);
 const rows=(result.data??[]) as Order[];
 // Always include active agent orders, even if the recent history reaches its display limit.
 if(!isZone&&!search){
  const seen=new Set(rows.map(o=>o.id));
  for(let offset=0;;offset+=200){
   const active=await now.from('orders').select('id,order_code,status,payment_status,customer_name,customer_phone,store_id,store_name_ar_snapshot,service_area_id,area_name_ar_snapshot,address,landmark,notes,total_amount,created_at,order_group_id').not('status','in','(delivered,cancelled)').order('created_at',{ascending:false}).order('id').range(offset,offset+199);
   if(active.error)throw new Error(active.error.message);
   for(const o of (active.data??[]) as Order[])if(!seen.has(o.id)){rows.push(o);seen.add(o.id);}
   if((active.data??[]).length<200)break;
  }
 }
 const ids=rows.map(o=>o.id);
 const [wr,ir,ar,sr,fr]=await Promise.all([
 ids.length?now.from('operations_work').select('order_id,stage,agent_id,agent_note,controller_id,prep_eta,batch_code,pickup_name,pickup_phone,driver_phone,vehicle_number,departed_at,local_rider_phone,updated_at').in('order_id',ids):Promise.resolve({data:[],error:null}),
 ids.length?now.from('operations_issues').select('id,order_id,category,description,status').in('order_id',ids).eq('status','open'):Promise.resolve({data:[],error:null}),
 isZone?now.from('service_areas').select('name_ar').eq('id',staff.service_area_id!).maybeSingle():Promise.resolve({data:null,error:null}),
 ids.length?now.from('stores').select('id,phone,whatsapp_number').in('id',[...new Set(rows.map(o=>o.store_id))]):Promise.resolve({data:[],error:null}),
 ids.length?db.from('fleet_order_ops').select('order_id,stage').in('order_id',ids):Promise.resolve({data:[],error:null})
 ]);
 if(wr.error||ir.error||ar.error||sr.error||fr.error)throw new Error('تعذر تحميل البيانات التشغيلية');
 const work=new Map((wr.data as Work[]).map(w=>[w.order_id,w]));
 const issues=(ir.data as Issue[]);
 const fleetActive=new Set((fr.data??[]).filter(f=>f.stage!=='new').map(f=>f.order_id));
 const waiting=isZone?rows.filter(o=>!['delivered','cancelled'].includes(o.status)&&(o.status==='preparing'||o.status==='out_for_delivery'||zoneStages.includes(work.get(o.id)?.stage??'new'))&&(!zoneStages.includes(work.get(o.id)?.stage??'new')||o.payment_status!=='paid'||fleetActive.has(o.id))):[];
 const waitingIds=new Set(waiting.map(o=>o.id));
 const holds=waiting.map(o=>({id:o.id,order_code:o.order_code,store:o.store_name_ar_snapshot,reason:fleetActive.has(o.id)?'الطلب يُدار عبر Fleet':o.payment_status!=='paid'?'بانتظار التحقق من الدفع':'بانتظار استكمال التحويل'}));
 const filtered=rows.filter(o=>!isZone||(zoneStages.includes(work.get(o.id)?.stage??'new')&&!waitingIds.has(o.id)));
 const allowedIds=filtered.map(o=>o.id);
 const items=await loadProductItems(db,allowedIds);
 const invoiceResult=isZone&&allowedIds.length?await db.from('dp_invoices').select('order_id').in('order_id',allowedIds):{data:[],error:null};
 if(invoiceResult.error)throw new Error('تعذر تحميل حالة الحسابات');
 const accounted=new Set((invoiceResult.data??[]).map(i=>i.order_id));
 return {staff,rows:filtered,work,issues,holds,fleetActive,accounted,area:ar.data?.name_ar??'جميع المناطق',stores:sr.data??[],items};
}

export function staffZoneIds(staff:Staff):string[]{return staff.service_area_id?[...new Set([staff.service_area_id,...(staff.role==='zone_operations_controller'?(staff.additional_service_area_ids??[]):[])])]:[];}
export type StaffZone={id:string;name_ar:string;is_active:boolean};
export async function controllerZones(){const {staff,db}=await staffContext();if(staff.role!=='zone_operations_controller')redirect(BASE);const ids=staffZoneIds(staff);const r=await db.schema('now').from('service_areas').select('id,name_ar,is_active').in('id',ids).order('sort_order');if(r.error)throw Error('تعذر تحميل المناطق');return {staff,db,zones:(r.data??[]) as StaffZone[]};}
