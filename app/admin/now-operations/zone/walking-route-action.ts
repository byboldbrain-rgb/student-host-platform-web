'use server';
import {staffContext} from '../data';
import {DEMO_STOPS} from './walking-demo-data';
import {HADABA_PICKUP,validCoord,distance,orderStops,type Coord,type WalkingPlan} from './walking-route-core';
const API='https://api.heigit.org/openrouteservice/v2';
const cache=new Map<string,{until:number;plan:Promise<WalkingPlan>}>();
const recent=new Map<string,number>();
async function request(path:string,body:object,key:string){
 const response=await fetch(API+path,{method:'POST',headers:{Authorization:key,'Content-Type':'application/json',Accept:'application/json, application/geo+json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!response.ok){let code:unknown;try{code=(await response.json())?.error?.code}catch{}console.warn('[walking-route] provider response',path,response.status,typeof code==='number'?code:'unknown');throw Error('routing_unavailable');}
 return response.json();
}
// The rider uses the phone's navigation app. Only return the delivery order,
// not street geometry, turn instructions, or a second directions request.
async function calculate(stops:{id:string;point:Coord}[],origin:Coord):Promise<WalkingPlan>{
 const points=[origin,...stops.map(s=>s.point)];
 const plan=(indices:number[],source:WalkingPlan['source']):WalkingPlan=>({ids:indices.map(i=>stops[i-1].id),origin,line:[],distanceM:null,durationS:null,legs:[],source});
 const fallback=()=>plan(orderStops(points.map(a=>points.map(b=>distance(a,b)))),'approximate');
 if(stops.length===1)return plan([1],'walking');
 const key=process.env.OPENROUTESERVICE_API_KEY;
 if(!key)return fallback();
 try{
  const matrix=await request('/matrix/foot-walking',{locations:points,metrics:['duration']},key);
  if(!Array.isArray(matrix.durations)||matrix.durations.length!==points.length)throw Error('invalid_matrix');
  return plan(orderStops(matrix.durations),'walking');
 }catch(e){console.warn('[walking-route] matrix fallback',e instanceof Error?e.name:'unknown');return fallback();}
}
export async function getWalkingRoute(requestedOrigin:Coord|null,expectedIds:string[]):Promise<WalkingPlan|null>{
 const {staff,db,user}=await staffContext();
 if(staff.role!=='zone_delivery_rider'||!staff.service_area_id||!Array.isArray(expectedIds)||expectedIds.length>30||expectedIds.some(x=>typeof x!=='string'))return null;
 const now=db.schema('now');
 const area=await now.from('service_areas').select('minibus_pickup_latitude,minibus_pickup_longitude,is_active').eq('id',staff.service_area_id).single();
 if(area.error||!area.data?.is_active)return null;
 const pickup=[area.data.minibus_pickup_longitude,area.data.minibus_pickup_latitude];if(!validCoord(pickup))return null;
 const trips=await now.from('operations_trips').select('id').eq('local_rider_id',user.id).eq('service_area_id',staff.service_area_id).eq('state','received');
 if(trips.error||!trips.data?.length)return null;
 const links=await now.from('operations_trip_orders').select('order_id').in('trip_id',trips.data.map(t=>t.id)).limit(9000);
 if(links.error||!links.data?.length)return null;
 const orders=await now.from('orders').select('id,delivery_latitude,delivery_longitude').eq('service_area_id',staff.service_area_id).eq('status','out_for_delivery').in('id',links.data.map(x=>x.order_id)).limit(31);
 if(orders.error||!orders.data||orders.data.length>30)return null;
 const stops=orders.data.flatMap(o=>{const point=[o.delivery_longitude,o.delivery_latitude];return validCoord(point)?[{id:o.id,point}]:[];}).sort((a,b)=>a.id.localeCompare(b.id));
 if(!stops.length||stops.map(s=>s.id).join(',')!==[...expectedIds].sort().join(','))return null;
 const origin=validCoord(requestedOrigin)&&distance(requestedOrigin,pickup)<8000?requestedOrigin:pickup;
 const stamp=JSON.stringify([user.id,origin.map(x=>Math.round(x*1e5)/1e5),stops]);
 const time=Date.now(),hit=cache.get(stamp);if(hit&&hit.until>time)return hit.plan;
 for(const [k,v] of cache)if(v.until<=time)cache.delete(k);for(const [k,v] of recent)if(time-v>60000)recent.delete(k);
 if(time-(recent.get(user.id)??0)<4000)return null;
 recent.set(user.id,time);
 if(cache.size>=100){const oldest=cache.keys().next().value;if(oldest)cache.delete(oldest);}
 const plan=calculate(stops,origin);cache.set(stamp,{until:time+15*60000,plan});void plan.then(result=>{if(result.source==='approximate'&&cache.get(stamp)?.plan===plan)cache.delete(stamp);},()=>{if(cache.get(stamp)?.plan===plan)cache.delete(stamp);});
 return plan;
}

export async function getDemoWalkingRoute(requestedOrigin:Coord|null,expectedIds:string[]):Promise<WalkingPlan|null>{
 if(!['preview','production'].includes(process.env.VERCEL_ENV??''))return null;
 const {staff,db,user}=await staffContext();
 if(staff.role!=='zone_delivery_rider'||!staff.service_area_id||!Array.isArray(expectedIds)||!expectedIds.length||expectedIds.length>5||new Set(expectedIds).size!==expectedIds.length||expectedIds.some(id=>!DEMO_STOPS.some(s=>s.id===id)))return null;
 const area=await db.schema('now').from('service_areas').select('name_ar').eq('id',staff.service_area_id).single();
 if(area.error||area.data?.name_ar!=='الهضبة')return null;
 const stops=DEMO_STOPS.filter(s=>expectedIds.includes(s.id));
 const origin=validCoord(requestedOrigin)&&distance(requestedOrigin,HADABA_PICKUP)<8000?requestedOrigin:HADABA_PICKUP;
 const stamp=JSON.stringify(['demo',user.id,origin,stops]),time=Date.now(),hit=cache.get(stamp);
 if(hit&&hit.until>time)return hit.plan;
 for(const [k,v] of cache)if(v.until<=time)cache.delete(k);
 if(time-(recent.get(user.id)??0)<2000)return null;
 recent.set(user.id,time);if(cache.size>=100){const first=cache.keys().next().value;if(first)cache.delete(first);}
 const plan=calculate(stops,origin);cache.set(stamp,{until:time+15*60000,plan});return plan;
}
