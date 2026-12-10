'use server';
import {staffContext} from '../data';
import {DEMO_STOPS} from './walking-demo-data';
import {HADABA_PICKUP,validCoord,distance,orderStops,type Coord,type WalkingPlan} from './walking-route-core';
const API='https://api.heigit.org/openrouteservice/v2';
const cache=new Map<string,{until:number;plan:Promise<WalkingPlan>}>();
const recent=new Map<string,number>();
async function request(path:string,body:object,key:string){
 const response=await fetch(API+path,{method:'POST',headers:{Authorization:key,'Content-Type':'application/json',Accept:'application/json, application/geo+json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(!response.ok){let code:unknown;try{code=(await response.json())?.error?.code}catch{}console.warn('[walking-route] provider response',path,response.status,typeof code==='number'?code:'unknown');throw Error('routing_unavailable');}
 return response.json();
}
async function calculate(stops:{id:string;point:Coord}[],origin:Coord):Promise<WalkingPlan>{
 const points=[origin,...stops.map(s=>s.point)], fallback=()=>orderStops(points.map(a=>points.map(b=>distance(a,b))));
 const approximate=(indices:number[],warning:string):WalkingPlan=>({ids:indices.map(i=>stops[i-1].id),origin,line:[],distanceM:null,durationS:null,legs:[],source:'approximate',warning});
 const key=process.env.OPENROUTESERVICE_API_KEY;
 if(!key)return approximate(fallback(),'خدمة المسارات غير مهيأة؛ الترتيب حسب المسافة المباشرة فقط');
 let indices:number[];
 try{
  if(stops.length===1)indices=[1];
  else {const matrix=await request('/matrix/foot-walking',{locations:points,metrics:['duration']},key);if(!Array.isArray(matrix.durations)||matrix.durations.length!==points.length)throw Error('invalid_matrix');indices=orderStops(matrix.durations);}
 }catch{return approximate(fallback(),'تعذر حساب مسار المشي؛ الترتيب حسب المسافة المباشرة فقط');}
 try{
  const ordered=[origin,...indices.map(i=>points[i])];
  // All orders at the same exact coordinate require no API call for zero-length legs.
  if(ordered.every(p=>distance(origin,p)<.01))return {ids:indices.map(i=>stops[i-1].id),origin,line:[],distanceM:0,durationS:0,legs:indices.map(i=>({id:stops[i-1].id,distanceM:0,durationS:0})),source:'walking'};
  // Deduplicate adjacent equal coordinates for ORS, retain every customer in the plan.
  const unique:Coord[]=[origin],segmentFor:number[]=[];
  for(const p of ordered.slice(1)){if(distance(unique[unique.length-1],p)<.01)segmentFor.push(-1);else{segmentFor.push(unique.length-1);unique.push(p);}}
  const data=await request('/directions/foot-walking/geojson',{coordinates:unique,instructions:true,geometry:true},key);
  const feature=data.features?.[0],summary=feature?.properties?.summary;
  const rawSegments=feature?.properties?.segments;
  const segments=Array.isArray(rawSegments)&&rawSegments.length===unique.length-1?rawSegments:unique.length===2&&Number.isFinite(summary?.distance)&&Number.isFinite(summary?.duration)?[summary]:null;
  const line=feature?.geometry?.coordinates;
  if(!Array.isArray(line)||line.length<2||!line.every(validCoord)||!Number.isFinite(summary?.distance)||!Number.isFinite(summary?.duration)||!Array.isArray(segments)||segments.length!==unique.length-1||segments.some((s:{distance:number;duration:number})=>!Number.isFinite(s.distance)||!Number.isFinite(s.duration)))throw Error('invalid_route');
  const waypoints=feature?.properties?.way_points;
  const legLine=(segment:number):Coord[]|undefined=>{if(segment<0)return [];if(unique.length===2)return line;const a=waypoints?.[segment],b=waypoints?.[segment+1];return Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&b>=a&&b<line.length?line.slice(a,b+1):undefined;};
  return {ids:indices.map(i=>stops[i-1].id),origin,line,distanceM:summary.distance,durationS:summary.duration,legs:indices.map((i,k)=>({id:stops[i-1].id,distanceM:segmentFor[k]<0?0:segments[segmentFor[k]].distance,durationS:segmentFor[k]<0?0:segments[segmentFor[k]].duration,line:legLine(segmentFor[k])})),source:'walking'};
 }catch(e){console.warn('[walking-route] directions failed',e instanceof Error?e.name:'unknown',e instanceof Error&&['invalid_route','routing_unavailable'].includes(e.message)?e.message:'request_failed');return approximate(indices,'تم ترتيب النقاط، لكن رسم مسار المشي غير متاح حاليًا — استخدم إعادة ترتيب للمحاولة مجددًا');}
}
export async function getWalkingRoute(requestedOrigin:Coord|null,expectedIds:string[]):Promise<WalkingPlan|null>{
 const {staff,db,user}=await staffContext();
 if(staff.role!=='zone_delivery_rider'||!staff.service_area_id||!Array.isArray(expectedIds)||expectedIds.length>30||expectedIds.some(x=>typeof x!=='string'))return null;
 const now=db.schema('now');
 const area=await now.from('service_areas').select('name_ar').eq('id',staff.service_area_id).single();
 if(area.error||area.data?.name_ar!=='الهضبة')return null;
 const trips=await now.from('operations_trips').select('id').eq('local_rider_id',user.id).eq('service_area_id',staff.service_area_id).eq('state','received');
 if(trips.error||!trips.data?.length)return null;
 const links=await now.from('operations_trip_orders').select('order_id').in('trip_id',trips.data.map(t=>t.id)).limit(9000);
 if(links.error||!links.data?.length)return null;
 const orders=await now.from('orders').select('id,delivery_latitude,delivery_longitude').eq('service_area_id',staff.service_area_id).eq('status','out_for_delivery').in('id',links.data.map(x=>x.order_id)).limit(31);
 if(orders.error||!orders.data||orders.data.length>30)return null;
 const stops=orders.data.flatMap(o=>{const point=[o.delivery_longitude,o.delivery_latitude];return validCoord(point)?[{id:o.id,point}]:[];}).sort((a,b)=>a.id.localeCompare(b.id));
 if(!stops.length||stops.map(s=>s.id).join(',')!==[...expectedIds].sort().join(','))return null;
 const origin=validCoord(requestedOrigin)&&distance(requestedOrigin,HADABA_PICKUP)<8000?requestedOrigin:HADABA_PICKUP;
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
