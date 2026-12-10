'use client';
import {useEffect,useMemo,useRef,useState,type ReactNode,type RefObject} from 'react';
import type * as Leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {MapPin,Phone,Navigation,RefreshCw,AlertCircle,Check,LocateFixed} from 'lucide-react';
import ProductItems from '../product-items';
import type {Order,Trip} from './trip-data';
import {HADABA_PICKUP,validCoord,distance,orderStops,type Coord,type WalkingPlan} from './walking-route-core';
import {getWalkingRoute,getDemoWalkingRoute} from './walking-route-action';
import c from './rider-walking-map.module.css';
import desk from './trip-desk.module.css';
type Stop={trip:Trip;order:Order;point:Coord|null};
const latLng=(p:Coord):[number,number]=>[p[1],p[0]];
const recentPlans=new Map<string,WalkingPlan>();
const formatDistance=(m:number)=>m<1000?Math.round(m)+' متر':(m/1000).toFixed(1)+' كم';
const formatTime=(s:number)=>Math.ceil(s/60)+' دقيقة';
function WalkingMap({stops,plan,selected,onSelect,gps}:{stops:Stop[];plan:WalkingPlan;selected:string;onSelect:(id:string)=>void;gps:Coord|null}){
 const host=useRef<HTMLDivElement>(null),map=useRef<Leaflet.Map|null>(null),L=useRef<typeof Leaflet|null>(null),layers=useRef<Leaflet.LayerGroup|null>(null),live=useRef<Leaflet.CircleMarker|null>(null),fitKey=useRef(''),pick=useRef(onSelect);
 const [ready,setReady]=useState(false),[failed,setFailed]=useState(false),[tileLoading,setTileLoading]=useState(true),[mapRetry,setMapRetry]=useState(0);
 pick.current=onSelect;
 useEffect(()=>{let disposed=false;let instance:Leaflet.Map|undefined;let observer:ResizeObserver|undefined;let timer:ReturnType<typeof setTimeout>|undefined;let failures=0;setReady(false);setFailed(false);setTileLoading(true);
  import('leaflet').then(lib=>{if(disposed||!host.current)return;L.current=lib;instance=lib.map(host.current,{zoomControl:false,scrollWheelZoom:false,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false}).setView(latLng(HADABA_PICKUP),16);map.current=instance;
   lib.control.zoom({position:'topright'}).addTo(instance);
   // Standard interactive OSM tiles, no prefetch/offline download. Attribution remains visible.
   const tiles=lib.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,maxNativeZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',referrerPolicy:'strict-origin-when-cross-origin'});
   const startTimer=()=>{if(timer)clearTimeout(timer);timer=setTimeout(()=>{if(!disposed){setFailed(true);setTileLoading(false)}},12000)};
   tiles.on('loading',()=>{failures=0;if(!disposed){setTileLoading(true);setFailed(false);startTimer()}});
   tiles.on('tileerror',()=>{failures++;if(!disposed)setFailed(true)});
   tiles.on('load',()=>{if(timer)clearTimeout(timer);if(!disposed){setTileLoading(false);setFailed(failures>0)}});tiles.addTo(instance);startTimer();
   observer=new ResizeObserver(()=>{if(!disposed)instance?.invalidateSize({pan:false})});observer.observe(host.current);
   requestAnimationFrame(()=>{if(!disposed)instance?.invalidateSize({pan:false})});
   layers.current=lib.layerGroup().addTo(instance);setReady(true);
  }).catch(()=>{if(!disposed)setFailed(true)});
  return()=>{disposed=true;if(timer)clearTimeout(timer);observer?.disconnect();instance?.remove();map.current=null;layers.current=null;live.current=null;L.current=null;fitKey.current='';};
 },[mapRetry]);
 const pointsKey=JSON.stringify([plan.origin,plan.ids,plan.line,stops.map(s=>[s.order.id,s.point])]);
 useEffect(()=>{const lib=L.current,m=map.current,group=layers.current;if(!ready||!lib||!m||!group)return;group.clearLayers();
  const bounds:Leaflet.LatLngExpression[]=[latLng(plan.origin)];
  if(plan.line.length>1){const line=plan.line.map(latLng);lib.polyline(line,{color:'#237c45',weight:5,opacity:.9}).addTo(group);bounds.push(...line);}
  const startIcon=lib.divIcon({className:c.markerWrap,html:'<span class="'+c.startMarker+'">S</span>',iconSize:[32,32],iconAnchor:[16,16]});
  lib.marker(latLng(plan.origin),{icon:startIcon,keyboard:false}).addTo(group).bindTooltip('بداية المسار');
  for(const [i,id] of plan.ids.entries()){const stop=stops.find(s=>s.order.id===id);if(!stop?.point)continue;bounds.push(latLng(stop.point));const icon=lib.divIcon({className:c.markerWrap,html:'<span class="'+c.marker+(selected===id?' '+c.selectedMarker:'')+'">'+(i+1)+'</span>',iconSize:[34,34],iconAnchor:[17,17]});lib.marker(latLng(stop.point),{icon,title:'التسليم '+(i+1),keyboard:true}).addTo(group).on('click',()=>pick.current(id));}
  if(fitKey.current!==pointsKey){fitKey.current=pointsKey;m.fitBounds(lib.latLngBounds(bounds),{padding:[35,35],maxZoom:18});}
 },[ready,pointsKey,selected,plan,stops]);
 useEffect(()=>{const lib=L.current,m=map.current;if(!ready||!lib||!m)return;if(gps){if(live.current)live.current.setLatLng(latLng(gps));else live.current=lib.circleMarker(latLng(gps),{radius:7,fillColor:'#1688e8',fillOpacity:1,color:'#fff',weight:3}).addTo(m).bindTooltip('موقعي');}else{live.current?.remove();live.current=null;}},[ready,gps]);
 return <div className={c.mapFrame}><div ref={host} className={c.map} aria-label="خريطة مسار توصيل الطلبات"/>{tileLoading&&!failed&&<p className={c.mapWarning}>جاري تحميل خريطة الشوارع...</p>}{failed&&<div className={c.mapWarning}>تعذر تحميل بعض أجزاء الخريطة — استخدم قائمة التسليم أدناه <button type="button" onClick={()=>setMapRetry(x=>x+1)}>إعادة تحميل الخريطة</button></div>}</div>;
}
export default function RiderWalkingMap({trips,pending,originRef,renderLocation,onDeliver,onIssue,demo=false}:{demo?:boolean;trips:Trip[];pending:boolean;originRef:RefObject<Coord>;renderLocation:(order:Order)=>ReactNode;onDeliver:(trip:Trip,order:Order,done:()=>void)=>Promise<void>;onIssue:(trip:Trip,order:Order)=>void}){
 const stops=useMemo(()=>trips.flatMap(trip=>trip.orders.filter(o=>!['delivered','cancelled'].includes(o.status)).map(order=>{const point=[order.delivery_longitude,order.delivery_latitude];return {trip,order,point:order.status==='out_for_delivery'&&validCoord(point)?point:null};})).sort((a,b)=>a.order.id.localeCompare(b.order.id)),[trips]);
 const routable=stops.filter(s=>s.point!==null),signature=JSON.stringify(routable.map(s=>[s.order.id,s.point]));
 const [result,setResult]=useState<{signature:string;plan:WalkingPlan}|null>(null),[loading,setLoading]=useState(false),[revision,setRevision]=useState(0),[selected,setSelected]=useState(''),[gps,setGps]=useState<Coord|null>(null),[gpsNotice,setGpsNotice]=useState(''),[watching,setWatching]=useState(false),[list,setList]=useState(false);
 const gpsRef=useRef<Coord|null>(null),watch=useRef<number|null>(null),stopsRef=useRef(routable);stopsRef.current=routable;
 useEffect(()=>()=>{if(watch.current!==null)navigator.geolocation.clearWatch(watch.current)},[]);
 const enableGps=()=>{if(!navigator.geolocation){setGpsNotice('المتصفح لا يدعم تحديد الموقع');return;}if(watch.current!==null){navigator.geolocation.clearWatch(watch.current);watch.current=null;gpsRef.current=null;setGps(null);setWatching(false);return;}setGpsNotice('');setWatching(true);watch.current=navigator.geolocation.watchPosition(p=>{const point:Coord=[p.coords.longitude,p.coords.latitude];if(validCoord(point)&&distance(point,HADABA_PICKUP)<8000){gpsRef.current=point;setGps(point);setGpsNotice('');}else {gpsRef.current=null;setGps(null);setGpsNotice('الموقع الحالي خارج نطاق الهضبة');}},()=>{setGpsNotice('تعذر تحديد الموقع — يمكنك متابعة التوصيل بدون GPS');if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);watch.current=null;setWatching(false);},{enableHighAccuracy:true,maximumAge:10000,timeout:15000});};
 const fallback=useMemo<WalkingPlan>(()=>{const points=[originRef.current,...routable.map(s=>s.point!)],ids=routable.length<=30?orderStops(points.map(a=>points.map(b=>distance(a,b)))).map(i=>routable[i-1].order.id):[...routable].sort((a,b)=>distance(originRef.current,a.point!)-distance(originRef.current,b.point!)).map(s=>s.order.id);return {ids,origin:originRef.current,line:[],distanceM:null,durationS:null,legs:[],source:'approximate',warning:'ترتيب تقريبي حسب المسافة المباشرة'};},[signature,revision,originRef,demo]);
 useEffect(()=>{let disposed=false;const rows=stopsRef.current;
  if(!rows.length||rows.length>30){setLoading(false);return;}
  const origin=originRef.current,key=JSON.stringify([demo,signature,origin]);
  const cached=revision===0?recentPlans.get(key):undefined;if(cached){setResult({signature,plan:cached});setLoading(false);return;}
  setLoading(true);(demo?getDemoWalkingRoute:getWalkingRoute)(origin,rows.map(s=>s.order.id)).then(plan=>{if(disposed)return;if(plan){if(plan.source==='walking'){if(recentPlans.size>=20)recentPlans.clear();recentPlans.set(key,plan);}setResult({signature,plan});}else setResult(null);}).catch(()=>{if(!disposed)setResult(null)}).finally(()=>{if(!disposed)setLoading(false)});
  return()=>{disposed=true};
 },[signature,revision,originRef]);
 const plan=result?.signature===signature?result.plan:fallback;
 const chosen=stops.find(s=>s.order.id===selected)??stops.find(s=>s.order.id===plan.ids[0])??stops[0];
 const leg=chosen&&plan.legs.find(l=>l.id===chosen.order.id),ordered=[...plan.ids.map(id=>stops.find(s=>s.order.id===id)).filter((s):s is Stop=>!!s),...stops.filter(s=>!plan.ids.includes(s.order.id))];
 if(!stops.length)return <p className={desk.empty}>لا توجد رحلات جاري توصيلها</p>;
 return <section className={c.root}>
  <div className={c.summary}><div><small>الطلبات المتبقية</small><strong>{stops.length}</strong></div><div><small>مسافة المشي</small><strong>{plan.distanceM===null?'—':formatDistance(plan.distanceM)}</strong></div><div><small>الوقت المتوقع</small><strong>{plan.durationS===null?'—':formatTime(plan.durationS)}</strong></div></div>
  {loading&&<p className={c.notice}>جاري حساب مسار المشي...</p>}{!loading&&plan.warning&&<p className={c.notice}>{plan.warning}</p>}{routable.length>30&&<p className={c.notice}>أكثر من 30 نقطة؛ استخدم القائمة أو خفّض عدد الطلبات الحالية لحساب مسار المشي</p>}{stops.some(s=>!s.point)&&<p className={c.notice}>بعض الطلبات تحتاج مراجعة الموقع؛ تظهر في القائمة دون مسار محسوب</p>}
  <WalkingMap stops={stops} plan={plan} selected={chosen?.order.id??''} onSelect={setSelected} gps={gps}/>
  <div className={c.controls}><button type="button" className={desk.secondary} onClick={enableGps}><LocateFixed size={17}/>{watching?'إيقاف موقعي':'تحديد موقعي'}</button><button type="button" className={desk.secondary} disabled={loading||pending||!routable.length} onClick={()=>{if(gpsRef.current)originRef.current=gpsRef.current;setResult(null);setRevision(x=>x+1);setSelected('')}}><RefreshCw size={16}/> إعادة ترتيب</button></div>{gpsNotice&&<p className={c.notice}>{gpsNotice}</p>}
  {chosen&&<article className={c.sheet}><div className={c.title}><span className={c.number}>{plan.ids.includes(chosen.order.id)?plan.ids.indexOf(chosen.order.id)+1:'—'}</span><div><small>{chosen.order.id===plan.ids[0]?'التسليم التالي':'تفاصيل التسليم'}</small><b>{chosen.order.store_name_ar_snapshot} · {chosen.order.order_code}</b><small>{chosen.order.customer_name}</small>{leg&&<small>{formatDistance(leg.distanceM)} · {formatTime(leg.durationS)} من النقطة السابقة</small>}</div></div>
  <div className={c.details}>{renderLocation(chosen.order)}{chosen.order.notes&&<p>{chosen.order.notes}</p>}<ProductItems items={chosen.order.items} expanded/></div>
  <div className={c.controls}>{chosen.order.customer_phone&&<a className={desk.secondary} href={'tel:'+chosen.order.customer_phone}><Phone size={16}/> اتصال بالعميل</a>}{chosen.point&&<a className={desk.secondary} target="_blank" rel="noopener noreferrer" href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(chosen.point[1]+','+chosen.point[0])+'&travelmode=walking'}><Navigation size={16}/> اتجاهات المشي</a>}</div>
  {chosen.order.status==='out_for_delivery'&&<button type="button" className={desk.primary} disabled={pending} onClick={()=>{if(confirm('تأكيد تسليم الأوردر للعميل؟'))void onDeliver(chosen.trip,chosen.order,()=>{originRef.current=gpsRef.current??chosen.point??originRef.current;setSelected('')})}}><Check size={17}/> تم التوصيل</button>}
  <button type="button" className={desk.link} onClick={()=>onIssue(chosen.trip,chosen.order)}><AlertCircle size={15}/> مشكلة</button></article>}
  <button className={desk.secondary} type="button" aria-expanded={list} onClick={()=>setList(v=>!v)}>{list?'إخفاء':'عرض'} قائمة التسليم ({stops.length})</button>
  {list&&<div className={c.list}>{ordered.map((s,i)=><button type="button" key={s.order.id} data-selected={chosen?.order.id===s.order.id} onClick={()=>{setSelected(s.order.id);}}><span className={c.number}>{s.point?i+1:'—'}</span><span><b>{s.order.store_name_ar_snapshot} · {s.order.order_code}</b><small>{s.order.customer_name}</small></span><MapPin size={16}/></button>)}</div>}
 </section>;
}
