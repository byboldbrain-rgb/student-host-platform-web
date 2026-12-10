'use client';
import {useEffect,useMemo,useRef,useState,type ReactNode,type RefObject} from 'react';
import {MapPin,Phone,Navigation,Check,AlertCircle,ChevronDown} from 'lucide-react';
import ProductItems from '../product-items';
import type {Order,Trip} from './trip-data';
import {HADABA_PICKUP,validCoord,distance,type Coord} from './walking-route-core';
import {getWalkingRoute,getDemoWalkingRoute} from './walking-route-action';
import c from './rider-walking-map.module.css';
type Stop={trip:Trip;order:Order;point:Coord|null};
type RouteOrder={ids:string[];source:'walking'|'approximate'};
const routeCache=new Map<string,{until:number;promise:Promise<RouteOrder|null>}>();
// A cheap, immediate fallback. No map engine, GPS watcher or TSP computation on the phone.
function nearby(stops:Stop[],origin:Coord):string[]{
 const left=stops.filter(s=>s.point),ids:string[]=[];
 if(left.length>30)return left.sort((a,b)=>distance(origin,a.point!)-distance(origin,b.point!)).map(s=>s.order.id);
 let point=origin;
 while(left.length){let best=0;for(let i=1;i<left.length;i++)if(distance(point,left[i].point!)<distance(point,left[best].point!))best=i;const stop=left.splice(best,1)[0];ids.push(stop.order.id);point=stop.point!;}
 return ids;
}
function loadOrder(demo:boolean,origin:Coord,ids:string[],key:string):Promise<RouteOrder|null>{
 const now=Date.now(),hit=routeCache.get(key);
 if(hit&&hit.until>now)return hit.promise;
 for(const [k,v] of routeCache)if(v.until<=now)routeCache.delete(k);
 if(routeCache.size>=12){const first=routeCache.keys().next().value;if(first)routeCache.delete(first);}
 const promise=(demo?getDemoWalkingRoute:getWalkingRoute)(origin,ids).then(plan=>plan?{ids:plan.ids,source:plan.source}:null).catch(()=>null);
 routeCache.set(key,{until:now+120000,promise});
 void promise.then(plan=>{if(!plan||plan.source!=='walking'){const current=routeCache.get(key);if(current?.promise===promise)current.until=Date.now()+10000;}});
 return promise;
}
export default function RiderWalkingMap({trips,pending,originRef,renderLocation,onDeliver,onIssue,demo=false}:{demo?:boolean;trips:Trip[];pending:boolean;originRef:RefObject<Coord>;renderLocation:(order:Order)=>ReactNode;onDeliver:(trip:Trip,order:Order,done:()=>void)=>Promise<void>;onIssue:(trip:Trip,order:Order)=>void}){
 const [completed,setCompleted]=useState<string[]>([]),[selected,setSelected]=useState(''),[result,setResult]=useState<{key:string;ids:string[]}|null>(null),[details,setDetails]=useState(false),[showList,setShowList]=useState(false),[saving,setSaving]=useState(false),[apple,setApple]=useState(false);
 const savingRef=useRef(false);
 useEffect(()=>{setApple(/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));},[]);
 const stops=useMemo<Stop[]>(()=>trips.flatMap(trip=>trip.orders.filter(o=>!['delivered','cancelled'].includes(o.status)&&!completed.includes(o.id)).map(order=>{const point=[order.delivery_longitude,order.delivery_latitude];return {trip,order,point:order.status==='out_for_delivery'&&validCoord(point)?point:null};})).sort((a,b)=>a.order.id.localeCompare(b.order.id)),[trips,completed]);
 const routable=stops.filter(s=>s.point);
 const origin=originRef.current??HADABA_PICKUP;
 const signature=JSON.stringify([demo,origin,routable.map(s=>[s.order.id,s.point])]);
 const inputs=useRef({origin,ids:routable.map(s=>s.order.id)});
 inputs.current={origin,ids:routable.map(s=>s.order.id)};
 const fallback=useMemo(()=>nearby(stops,origin),[signature]);
 useEffect(()=>{const {origin,ids}=inputs.current;if(ids.length<2||ids.length>30)return;
  let disposed=false;
  void loadOrder(demo,origin,ids,signature).then(plan=>{if(disposed||!plan||plan.source!=='walking')return;
   if(plan.ids.length===ids.length&&new Set(plan.ids).size===ids.length&&plan.ids.every(id=>ids.includes(id)))setResult({key:signature,ids:plan.ids});
  });
  return()=>{disposed=true;};
 },[signature,demo]);
 const sortedIds=result?.key===signature?result.ids:fallback;
 const ordered=[...sortedIds.flatMap(id=>{const stop=stops.find(s=>s.order.id===id);return stop?[stop]:[];}),...stops.filter(s=>!sortedIds.includes(s.order.id))];
 const chosen=stops.find(s=>s.order.id===selected)??ordered[0];
 const busy=pending||saving;
 const select=(id:string)=>{setSelected(id);setDetails(false);setShowList(false);};
 const finish=async()=>{
  if(!chosen||busy||savingRef.current||chosen.order.status!=='out_for_delivery')return;
  const order=chosen.order;
  if(!confirm('تأكيد تسليم الطلب إلى '+(order.customer_name||'العميل')+'؟'))return;
  savingRef.current=true;setSaving(true);setSelected(order.id);
  try{await onDeliver(chosen.trip,order,()=>{if(chosen.point)originRef.current=chosen.point;setCompleted(prev=>prev.includes(order.id)?prev:[...prev,order.id]);setSelected('');setDetails(false);setShowList(false);});}
  finally{savingRef.current=false;setSaving(false);}
 };
 if(!chosen)return <div className={c.empty}><Check size={32}/><strong>مفيش طلبات للتوصيل</strong><span>تم الانتهاء من الطلبات الحالية</span></div>;
 const o=chosen.order,destination=chosen.point?encodeURIComponent(chosen.point[1]+','+chosen.point[0]):null;
 const mapUrl=destination?(apple?'https://maps.apple.com/?daddr='+destination+'&dirflg=w':'https://www.google.com/maps/dir/?api=1&destination='+destination+'&travelmode=walking&dir_action=navigate'):null;
 const alternate=destination?(apple?'https://www.google.com/maps/dir/?api=1&destination='+destination+'&travelmode=walking&dir_action=navigate':'https://maps.apple.com/?daddr='+destination+'&dirflg=w'):null;
 return <section className={c.root} aria-label="التوصيل">
  <div className={c.top}><span>الطلبات المتبقية</span><strong>{stops.length}</strong></div>
  {demo&&<p className={c.demo}>وضع تجريبي</p>}
  <article className={c.card} key={o.id}>
   <p className={c.label}>العميل التالي</p>
   <h1>{o.customer_name||'العميل'}</h1>
   <p className={c.store}>{o.store_name_ar_snapshot}</p>
   <small className={c.code} dir="ltr">{o.order_code}</small>
   <div className={c.address}><MapPin size={20}/><div>{renderLocation(o)}</div></div>
   {o.notes&&<p className={c.note}>{o.notes}</p>}
   {mapUrl?<a className={c.navigate} href={mapUrl} target="_blank" rel="noopener noreferrer" onClick={()=>setSelected(o.id)}><Navigation size={23}/> افتح الموقع</a>:<p className={c.note}>الموقع غير مسجل، اتصل بالعميل لمعرفة العنوان</p>}
   {o.customer_phone&&<a className={c.call} href={'tel:'+o.customer_phone} onClick={()=>setSelected(o.id)}><Phone size={21}/> اتصل بالعميل</a>}
   {o.status==='out_for_delivery'&&<button type="button" className={c.deliver} disabled={busy} onClick={()=>void finish()}><Check size={24}/> {busy?'جاري الحفظ…':'تم التوصيل'}</button>}
   <div className={c.cardFooter}>
    <button type="button" className={c.detailsToggle} aria-expanded={details} onClick={()=>{setSelected(o.id);setDetails(v=>!v)}}>تفاصيل الطلب <ChevronDown size={17}/></button>
    <button type="button" className={c.issue} disabled={busy} onClick={()=>{setSelected(o.id);onIssue(chosen.trip,o)}}><AlertCircle size={17}/> فيه مشكلة</button>
   </div>
   {details&&<div className={c.details}><ProductItems items={o.items} expanded/>{alternate&&<a href={alternate} target="_blank" rel="noopener noreferrer" onClick={()=>setSelected(o.id)}>فتح الموقع في {apple?'Google Maps':'Apple Maps'}</a>}</div>}
  </article>
  {stops.length>1&&<><button className={c.all} type="button" disabled={busy} aria-expanded={showList} onClick={()=>{setSelected(o.id);setShowList(v=>!v)}}>كل الطلبات ({stops.length}) <ChevronDown size={18}/></button>
   {showList&&<div className={c.list}>{ordered.map((s,i)=><button type="button" key={s.order.id} disabled={busy} onClick={()=>select(s.order.id)}><span className={c.number}>{i+1}</span><span><b>{s.order.customer_name||'العميل'}</b><small>{s.order.store_name_ar_snapshot} · {s.order.order_code}</small></span>{s.order.id===o.id&&<Check size={18}/>}</button>)}</div>}
  </>}
 </section>;
}
