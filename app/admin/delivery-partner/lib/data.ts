import 'server-only';
import { redirect } from 'next/navigation';
import { createAdminClient } from '@/src/lib/supabase/admin';
import { createClient } from '@/src/lib/supabase/server';
import { requireNowAdmin } from '@/app/admin/now/lib/admin-data';

export type Invoice = {code:string;store:string;amount:number;manual?:boolean};
export type Amounts = {restaurant:number;bus_fee:number;delivery_fee:number;rider_advance?:number};
export type Report = Amounts & {paid:number;closed_at:string|null;riders:Array<Amounts & {rider_id:string;name:string;phone:string;trips:number}>;trips:Array<Amounts & {id:string;rider_id:string;name:string;phone:string;created_at:string;invoices:Invoice[]}>};
export type Partner = {id:string;name:string;logo_url?:string|null};
export function cairoDate(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function checkedDate(value:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw new Error('تاريخ غير صحيح');return value;}
export function uuid(value:string){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))throw new Error('معرف غير صحيح');return value;}
export async function employee(){
 const {access}=await requireNowAdmin();
 if(!access.is_active)redirect('/admin/unauthorized');
 if(access.platform_role!=='super_admin'){
   const {data,error}=await createAdminClient().from('dp_staff').select('user_id').eq('user_id',access.user_id).eq('is_active',true).maybeSingle();
   if(error||!data)redirect('/admin/unauthorized');
 }
 return access;
}
export async function partnersForEmployee(){await employee();const {data,error}=await createAdminClient().from('dp_partners').select('id,name,logo_url').order('name');if(error)throw Error('تعذر تحميل الشركات');return (data??[]) as Partner[];}
export async function partnersForMember(){
 const {data:{user}}=await (await createClient()).auth.getUser();
 if(!user)redirect('/admin/delivery-partner/login');
 const db=createAdminClient();
 const {data:members,error}=await db.from('dp_members').select('partner_id').eq('user_id',user.id);
 if(error)throw Error('تعذر التحقق من الصلاحيات');
 const ids=(members??[]).map(x=>x.partner_id);
 if(!ids.length)redirect('/admin/unauthorized');
 const {data,error:err}=await db.from('dp_partners').select('id,name,logo_url').in('id',ids).order('name');
 if(err)throw Error('تعذر تحميل الشركات');
 return (data??[]) as Partner[];
}
export async function report(partner:string,date:string,mode:'employee'|'partner'){
 const allowed=mode==='employee'?await partnersForEmployee():await partnersForMember();
 if(!allowed.some(x=>x.id===partner))redirect('/admin/unauthorized');
 const {data,error}=await createAdminClient().rpc('dp_report',{p_partner:uuid(partner),p_date:checkedDate(date)});
 if(error||!data)throw Error('تعذر تحميل التقرير المالي');
 return data as Report;
}
export async function recentOrders(){
 await employee();
 const {data,error}=await createAdminClient().schema('now').from('orders').select('id,order_code,store_name_ar_snapshot').in('status',['confirmed','preparing','out_for_delivery','delivered','cancelled']).order('created_at',{ascending:false}).limit(200);
 if(error)throw Error('تعذر تحميل الطلبات');
 return data??[];
}
export async function partnerRiders(partner:string){
 const allowed=await partnersForEmployee();
 if(!allowed.some(x=>x.id===partner))redirect('/admin/unauthorized');
 const {data,error}=await createAdminClient().from('dp_riders').select('id,name,phone').eq('partner_id',uuid(partner)).order('name').limit(500);
 if(error)throw Error('تعذر تحميل المناديب');
 return data??[];
}

export type EditableTrip={id:string;revision:number;rider_id:string;name:string;phone:string;created_at:string;bus_fee:number;delivery_fee:number;rider_advance?:number;invoices:Array<Invoice&{id:string}>};
export async function editableTrips(partner:string,date:string){
 const allowed=await partnersForEmployee();
 if(!allowed.some(x=>x.id===partner))redirect('/admin/unauthorized');
 const {data,error}=await createAdminClient().rpc('dp_editable_trips',{p_partner:uuid(partner),p_date:checkedDate(date)});
 if(error)throw Error('تعذر تحميل الرحلات القابلة للتعديل');
 return (data??[]) as EditableTrip[];
}
