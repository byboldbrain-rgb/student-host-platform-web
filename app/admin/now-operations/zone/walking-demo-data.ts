import type {Coord} from './walking-route-core';
import type {Trip} from './trip-data';
export const DEMO_STOPS:{id:string;point:Coord}[]=[
 {id:'demo-01',point:[31.09915,27.08710]},
 {id:'demo-02',point:[31.09582,27.08690]},
 {id:'demo-03',point:[31.10037,27.08546]},
 {id:'demo-04',point:[31.09703,27.08820]},
 {id:'demo-05',point:[31.09674,27.08450]}
];
export function demoTrip():Trip{return {id:'demo-trip',business_date:'2026-12-10',state:'received',partner_id:'demo',pickup_name:'رحلة تجريبية',pickup_phone:null,driver_phone:null,local_rider_id:null,created_at:'2026-12-10T20:00:00Z',stage_started_at:'2026-12-10T20:00:00Z',account_saved:false,orders:DEMO_STOPS.map((s,i)=>({id:s.id,order_code:'TEST-0'+(i+1),store_name_ar_snapshot:'مطعم تجريبي '+(i+1),status:'out_for_delivery',customer_name:'عميل تجريبي '+(i+1),address:'نقطة اختبار افتراضية في الهضبة',delivery_longitude:s.point[0],delivery_latitude:s.point[1],notes:'بيانات اختبار فقط — لا يوجد عميل حقيقي',items:[]}))};}
