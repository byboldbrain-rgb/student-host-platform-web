import 'server-only';
import {redirect} from 'next/navigation';
import {staffContext,BASE} from '../data';
import {cairoDate} from '@/app/admin/delivery-partner/lib/data';
export type Candidate={id:string;code:string;store:string;name:string;phone:string;batch:string|null};
export type Trip={id:string;partner_id:string;rider_id:string;business_date:string;bus_fee:number;delivery_fee:number;rider_advance:number;created_at:string;revision:number;closed:boolean;partner:string;rider:{name:string;phone:string};invoices:Array<{id:string;order_id:string|null;amount:number;order:{order_code:string;store_name_ar_snapshot:string}}>};
export async function zoneAccounts(){
 const {staff,db,user}=await staffContext();
 if(staff.role!=='zone_operations_controller'||!staff.service_area_id)redirect(BASE);
 const today=cairoDate(),now=db.schema('now');
 const [o,p,t,r,area]=await Promise.all([
 now.from('orders').select('id,order_code,store_name_ar_snapshot,status,payment_status').eq('service_area_id',staff.service_area_id).eq('payment_status','paid').in('status',['preparing','out_for_delivery','delivered']).or('status.neq.delivered,created_at.gte.'+new Date(Date.now()-7*86400000).toISOString()).order('created_at',{ascending:false}).limit(200),
 db.from('dp_partners').select('id,name').order('name'),
 db.rpc('dp_zone_list_trips',{p_actor:user.id,p_date:today}),
 db.from('dp_riders').select('id,partner_id,name,phone').order('name').limit(500),
 now.from('service_areas').select('name_ar').eq('id',staff.service_area_id).single()
 ]);
 if(o.error||p.error||t.error||r.error||area.error)throw Error('تعذر تحميل الحسابات');
 const orders=o.data??[],ids=orders.map(x=>x.id);
 const [w,i,f]=await Promise.all([
 ids.length?now.from('operations_work').select('order_id,stage,pickup_phone,pickup_name,batch_code,controller_id').in('order_id',ids):Promise.resolve({data:[],error:null}),
 ids.length?db.from('dp_invoices').select('order_id,trip_id').in('order_id',ids):Promise.resolve({data:[],error:null}),
 ids.length?db.from('fleet_order_ops').select('order_id,stage').in('order_id',ids):Promise.resolve({data:[],error:null})
 ]);
 if(w.error||i.error||f.error)throw Error('تعذر تحميل الفواتير');
 const recorded=new Set((i.data??[]).map(x=>x.order_id));
 const fleet=new Set((f.data??[]).filter(x=>x.stage!=='new').map(x=>x.order_id));
 const work=new Map((w.data??[]).map(x=>[x.order_id,x]));
 const candidates:Candidate[]=orders.flatMap(x=>{
  const z=work.get(x.id);let phone=(z?.pickup_phone??'').replace(/\D/g,'');if(phone.length===12&&phone.startsWith('20'))phone=phone.slice(1);
  return z&&['picked_up','microbus_departed','local_rider_notified','zone_received','out_for_delivery','delivered'].includes(z.stage)&&(!z.controller_id||z.controller_id===staff.user_id)&&!recorded.has(x.id)&&!fleet.has(x.id)&&/^01[0-9]{9}$/.test(phone)&&z.pickup_name?[{id:x.id,code:x.order_code,store:x.store_name_ar_snapshot,name:z.pickup_name,phone,batch:z.batch_code}]:[];
 });
 const list=(t.data??[]) as Trip[];
 return {staff,today,area:area.data.name_ar,partners:p.data??[],riders:r.data??[],candidates,list};
}
