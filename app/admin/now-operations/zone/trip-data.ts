import 'server-only';
import {loadProductItems} from '../product-items-data';
import type {OperationsProductItem} from '../product-item-types';
import {redirect} from 'next/navigation';
import {staffContext,staffZoneIds,BASE} from '../data';
import {validCoord,type Coord} from './walking-route-core';
export type Invoice={id?:string;order_id?:string|null;manual_store?:string|null;receipt_ref?:string;amount:string};
export type Trip={id:string;business_date:string;state:string;partner_id:string;pickup_name:string|null;pickup_phone:string|null;driver_phone:string|null;local_rider_id:string|null;created_at:string;stage_started_at:string;account_saved:boolean;account_missing_costs?:string[];draft_revision?:number;account_draft?:{invoices:Invoice[];bus:string;delivery:string;advance:string}|null;orders:Order[];account?:{revision:number;bus_fee:number;delivery_fee:number;rider_advance:number;closed:boolean;invoices:Invoice[]}};
export type Order={id:string;order_code:string;store_name_ar_snapshot:string;status:string;customer_name?:string;customer_phone?:string;address?:string;delivery_latitude?:number|null;delivery_longitude?:number|null;landmark?:string|null;notes?:string|null;agent_note?:string|null;prep_eta?:string|null;pending_invoice?:string;created_at?:string;preparing_at?:string|null;items?:OperationsProductItem[];issues?:string[]};
export async function loadTrips(rider=false,requestedArea?:string){
 const {staff,db,user}=await staffContext();
 if(staff.role!==(rider?'zone_delivery_rider':'zone_operations_controller'))redirect(BASE);
 const now=db.schema('now'),areaId=requestedArea??staff.service_area_id!;
 if(!staffZoneIds(staff).includes(areaId))redirect('/admin/unauthorized');
 let tq=now.from('operations_trips').select('id,business_date,state,partner_id,pickup_name,pickup_phone,driver_phone,local_rider_id,created_at,stage_started_at,account_saved,account_draft,draft_revision,account_missing_costs').eq('service_area_id',areaId).neq('state','cancelled').order('created_at',{ascending:false});
 if(rider)tq=tq.eq('local_rider_id',user.id).or('state.in.(handoff,received),and(state.eq.completed,updated_at.gte.'+new Date(Date.now()-86400000).toISOString()+')');else tq=tq.or('state.in.(waiting,collecting,handoff,received),account_saved.eq.false,created_at.gte.'+new Date(Date.now()-7*86400000).toISOString());
 const [tr,area,partners,local,knownRiders]=await Promise.all([tq.limit(300),now.from('service_areas').select('name_ar,is_active,minibus_pickup_latitude,minibus_pickup_longitude').eq('id',areaId).single(),rider?Promise.resolve({data:[],error:null}):db.from('dp_partners').select('id,name').order('name'),rider?Promise.resolve({data:[],error:null}):now.from('operations_staff').select('user_id,display_name').eq('role','zone_delivery_rider').eq('service_area_id',areaId).eq('is_active',true).is('archived_at',null),rider?Promise.resolve({data:[],error:null}):db.from('dp_riders').select('id,partner_id,name,phone').order('name').limit(500)]);
 if(tr.error||area.error||partners.error||local.error||knownRiders.error)throw Error('تعذر تحميل الرحلات');
 const tids=(tr.data??[]).map(t=>t.id);
 const links=tids.length?await now.from('operations_trip_orders').select('trip_id,order_id').in('trip_id',tids).limit(9000):{data:[],error:null};
 if(links.error)throw Error('تعذر تحميل الطلبات');
 const ids=(links.data??[]).map(x=>x.order_id);
 const col='id,order_code,store_name_ar_snapshot,status,customer_name,customer_phone,address,landmark,notes,created_at,preparing_at';
 const [assigned,queue,ledger,invoice,days,issues]=await Promise.all([
 ids.length?(rider?now.from('orders').select('id,order_code,store_name_ar_snapshot,status,customer_name,customer_phone,address,landmark,notes,created_at,preparing_at,delivery_latitude,delivery_longitude').eq('service_area_id',areaId).in('id',ids):now.from('orders').select(col).eq('service_area_id',areaId).in('id',ids)):Promise.resolve({data:[],error:null}),
 rider?Promise.resolve({data:[],error:null}):now.from('orders').select(col).eq('service_area_id',areaId).in('status',['preparing','out_for_delivery']).eq('payment_status','paid').order('created_at',{ascending:true}).limit(300),
 !rider&&tids.length?db.from('dp_trips').select('id,revision,bus_fee,delivery_fee,rider_advance,partner_id,business_date').in('id',tids):Promise.resolve({data:[],error:null}),
 !rider&&tids.length?db.from('dp_invoices').select('id,trip_id,order_id,manual_store,amount').in('trip_id',tids).limit(9000):Promise.resolve({data:[],error:null}),
 !rider&&tids.length?db.from('dp_days').select('partner_id,business_date,closed_at').in('business_date',[...new Set((tr.data??[]).map(x=>x.business_date))]):Promise.resolve({data:[],error:null}),
 ids.length?now.from('operations_issues').select('order_id,description').in('order_id',ids).eq('status','open').limit(1000):Promise.resolve({data:[],error:null})
 ]);
 if([assigned,queue,ledger,invoice,days,issues].some(x=>x.error))throw Error('تعذر تحميل بيانات التشغيل');
 const assignedWork=ids.length?await now.from('operations_work').select('order_id,prep_eta,agent_note').in('order_id',ids):{data:[],error:null};
 if(assignedWork.error)throw Error('تعذر تحميل مواعيد التجهيز');
 const etaMap=new Map((assignedWork.data??[]).map(x=>[x.order_id,x.prep_eta]));
 const agentNoteMap=new Map((assignedWork.data??[]).map(x=>[x.order_id,x.agent_note]));
 const queueIds=(queue.data??[]).map(o=>o.id);
 const work=queueIds.length?await now.from('operations_work').select('order_id,stage,prep_eta,agent_note,pickup_name,pickup_phone,driver_phone,departed_at,local_rider_phone,batch_code').in('order_id',queueIds).in('stage',['restaurant_confirmed','accepted','dispatch_requested','out_for_delivery']):{data:[],error:null};
 if(work.error)throw Error('تعذر تحميل حالة الطلبات');
 const wm=new Map((work.data??[]).map(w=>[w.order_id,w]));
 const eligible=(queue.data??[]).filter(o=>{const w=wm.get(o.id);return !!w&&(o.status==='out_for_delivery'?w.stage==='out_for_delivery'&&w.pickup_name==null&&w.pickup_phone==null&&w.driver_phone==null&&w.departed_at==null&&w.local_rider_phone==null&&w.batch_code==null:['restaurant_confirmed','accepted','dispatch_requested'].includes(w.stage));});
 const qids=eligible.map(o=>o.id);
 const [linked,fleet,recorded,pendingInvoices]=await Promise.all([qids.length?now.from('operations_trip_orders').select('order_id').in('order_id',qids):Promise.resolve({data:[],error:null}),qids.length?db.from('fleet_order_ops').select('order_id,stage').in('order_id',qids):Promise.resolve({data:[],error:null}),qids.length?db.from('dp_invoices').select('order_id').in('order_id',qids):Promise.resolve({data:[],error:null}),qids.length?now.from('pending_order_invoices').select('order_id,amount').in('order_id',qids):Promise.resolve({data:[],error:null})]);
 if(linked.error||fleet.error||recorded.error||pendingInvoices.error)throw Error('تعذر مراجعة الطلبات');
 const excluded=new Set([...(linked.data??[]).map(x=>x.order_id),...(fleet.data??[]).filter(x=>x.stage!=='new').map(x=>x.order_id),...(recorded.data??[]).map(x=>x.order_id)]);
 const pendingMap=new Map((pendingInvoices.data??[]).map(x=>[x.order_id,String(x.amount)]));
 const availableOrders=eligible.filter(o=>!excluded.has(o.id));
 const items=await loadProductItems(db,[...(assigned.data??[]).map(o=>o.id),...availableOrders.map(o=>o.id)]);
 const byOrder=new Map<string,OperationsProductItem[]>();
 for(const i of items){const bucket=byOrder.get(i.order_id);if(bucket)bucket.push(i);else byOrder.set(i.order_id,[i]);}
 const orderMap=new Map((assigned.data??[]).map(o=>[o.id,{...o,prep_eta:etaMap.get(o.id),agent_note:rider?undefined:agentNoteMap.get(o.id),items:byOrder.get(o.id)??[],issues:(issues.data??[]).filter(i=>i.order_id===o.id).map(i=>i.description)}]));
 const available=availableOrders.map(o=>({...o,prep_eta:wm.get(o.id)?.prep_eta,agent_note:wm.get(o.id)?.agent_note,pending_invoice:pendingMap.get(o.id),items:byOrder.get(o.id)??[]}));
 const trips:Trip[]=(tr.data??[]).map(t=>{const l=(ledger.data??[]).find(x=>x.id===t.id);return {...t,draft_revision:rider?undefined:t.draft_revision,account_draft:rider?undefined:t.account_draft,orders:(links.data??[]).filter(x=>x.trip_id===t.id).flatMap(x=>{const o=orderMap.get(x.order_id);return o?[o]:[]}),account:l?{revision:l.revision,bus_fee:l.bus_fee,delivery_fee:l.delivery_fee,rider_advance:l.rider_advance,closed:!!(days.data??[]).find(x=>x.partner_id===l.partner_id&&x.business_date===l.business_date)?.closed_at,invoices:(invoice.data??[]).filter(x=>x.trip_id===t.id).map(i=>({...i,amount:String(i.amount)}))}:undefined}});
 const cutoff=new Date(Date.now()-86400000).toISOString();
 const cancelQuery=now.from('orders').select('id,order_code,store_name_ar_snapshot,cancelled_at,cancellation_reason').eq('service_area_id',areaId).eq('status','cancelled').gte('cancelled_at',cutoff).order('cancelled_at',{ascending:false}).limit(100);
 const cancelled=rider?(ids.length?await cancelQuery.in('id',ids):{data:[],error:null}):await cancelQuery;
 if(cancelled.error)throw Error('تعذر تحميل تنبيهات الإلغاء');
 const reconciled=trips.map(t=>['handoff','received'].includes(t.state)&&t.orders.length>0&&t.orders.length===(links.data??[]).filter(x=>x.trip_id===t.id).length&&t.orders.every(o=>['delivered','cancelled'].includes(o.status))?{...t,state:'completed'}:t);
 const point=[area.data.minibus_pickup_longitude,area.data.minibus_pickup_latitude];
 const pickup:Coord|null=validCoord(point)?point:null;
 return {areaId,areaActive:area.data.is_active,pickup,trips:rider?reconciled.filter(t=>t.state!=='completed'):reconciled,cancelled:cancelled.data??[],available,area:area.data.name_ar,staff:staff.display_name,partners:partners.data??[],local:local.data??[],knownRiders:knownRiders.data??[]};
}
