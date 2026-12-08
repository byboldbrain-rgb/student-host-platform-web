import 'server-only';
import {redirect} from 'next/navigation';
import {staffContext,BASE} from '../data';
import {cairoDate} from '@/app/admin/delivery-partner/lib/data';
export type Candidate={id:string;code:string;store:string;name:string;phone:string;batch:string|null};
export async function zoneAccounts(){
 const {staff,db}=await staffContext();
 if(staff.role!=='zone_operations_controller'||!staff.service_area_id)redirect(BASE);
 const today=cairoDate(),now=db.schema('now');
 const [o,p,t]=await Promise.all([
 now.from('orders').select('id,order_code,store_name_ar_snapshot,status,payment_status').eq('service_area_id',staff.service_area_id).eq('payment_status','paid').in('status',['preparing','out_for_delivery','delivered']).or('status.neq.delivered,created_at.gte.'+new Date(Date.now()-7*86400000).toISOString()).order('created_at',{ascending:false}).limit(200),
 db.from('dp_partners').select('id,name').order('name'),
 db.from('dp_trips').select('id,partner_id,rider_id,business_date,bus_fee,delivery_fee,rider_advance,created_at').eq('business_date',today).order('created_at',{ascending:false}).limit(1000)
 ]);
 if(o.error||p.error||t.error)throw Error('تعذر تحميل الحسابات');
 const orders=o.data??[],ids=orders.map(x=>x.id),tripIds=(t.data??[]).map(x=>x.id);
 const [w,i,f,ti]=await Promise.all([
 ids.length?now.from('operations_work').select('order_id,stage,pickup_phone,pickup_name,batch_code,controller_id').in('order_id',ids):Promise.resolve({data:[],error:null}),
 ids.length?db.from('dp_invoices').select('order_id,trip_id').in('order_id',ids):Promise.resolve({data:[],error:null}),
 ids.length?db.from('fleet_order_ops').select('order_id,stage').in('order_id',ids):Promise.resolve({data:[],error:null}),
 tripIds.length?db.from('dp_invoices').select('trip_id,order_id,amount').in('trip_id',tripIds).limit(10000):Promise.resolve({data:[],error:null})
 ]);
 if(w.error||i.error||f.error||ti.error)throw Error('تعذر تحميل الفواتير');
 const recorded=new Set((i.data??[]).map(x=>x.order_id));
 const fleet=new Set((f.data??[]).filter(x=>x.stage!=='new').map(x=>x.order_id));
 const work=new Map((w.data??[]).map(x=>[x.order_id,x]));
 const candidates:Candidate[]=orders.flatMap(x=>{
  const z=work.get(x.id);let phone=(z?.pickup_phone??'').replace(/\D/g,'');if(phone.length===12&&phone.startsWith('20'))phone=phone.slice(1);
  return z&&['picked_up','microbus_departed','local_rider_notified','zone_received','out_for_delivery','delivered'].includes(z.stage)&&(!z.controller_id||z.controller_id===staff.user_id)&&!recorded.has(x.id)&&!fleet.has(x.id)&&/^01[0-9]{9}$/.test(phone)&&z.pickup_name?[{id:x.id,code:x.order_code,store:x.store_name_ar_snapshot,name:z.pickup_name,phone,batch:z.batch_code}]:[];
 });
 // Only show complete, linked trips whose every invoice belongs to this zone.
 const invoices=ti.data??[],linkedIds=[...new Set(invoices.map(x=>x.order_id).filter((x):x is string=>!!x))];
 const scope=linkedIds.length?await now.from('orders').select('id,order_code,store_name_ar_snapshot').eq('service_area_id',staff.service_area_id).in('id',linkedIds):{data:[],error:null};
 if(scope.error)throw Error('تعذر التحقق من نطاق الحسابات');
 const owned=new Map((scope.data??[]).map(x=>[x.id,x]));
 const trips=(t.data??[]).filter(x=>{const all=invoices.filter(i=>i.trip_id===x.id);return all.length>0&&all.every(i=>i.order_id&&owned.has(i.order_id));});
 const riderIds=[...new Set(trips.map(x=>x.rider_id))];
 const r=riderIds.length?await db.from('dp_riders').select('id,name,phone').in('id',riderIds):{data:[],error:null};
 if(r.error)throw Error('تعذر تحميل المناديب');
 const list=trips.map(t=>({...t,rider:(r.data??[]).find(x=>x.id===t.rider_id),partner:(p.data??[]).find(x=>x.id===t.partner_id)?.name??'',invoices:invoices.filter(i=>i.trip_id===t.id).map(i=>({...i,order:owned.get(i.order_id!)}))}));
 return {staff,today,partners:p.data??[],candidates,list};
}
