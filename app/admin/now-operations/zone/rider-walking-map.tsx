'use client';
import {useEffect,useMemo,useRef,useState,type ReactNode,type RefObject} from 'react';
import type * as Leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {MapPin,Phone,Navigation,RefreshCw,AlertCircle,Check,LocateFixed,ChevronUp,ChevronDown,List,Footprints,Map as MapIcon,Compass} from 'lucide-react';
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
function WalkingMap({stops,plan,selected,onSelect,gps,followGps,focusRequest}:{stops:Stop[];plan:WalkingPlan;selected:string;onSelect:(id:string)=>void;gps:Coord|null;followGps:boolean;focusRequest:number}){
 const host=useRef<HTMLDivElement>(null),map=useRef<Leaflet.Map|null>(null),L=useRef<typeof Leaflet|null>(null),layers=useRef<Leaflet.LayerGroup|null>(null),live=useRef<Leaflet.CircleMarker|null>(null),fitKey=useRef(''),pick=useRef(onSelect);
 const [ready,setReady]=useState(false),[failed,setFailed]=useState(false),[tileLoading,setTileLoading]=useState(true),[mapRetry,setMapRetry]=useState(0);
 pick.current=onSelect;
 useEffect(()=>{let disposed=false;let instance:Leaflet.Map|undefined;let observer:ResizeObserver|undefined;let timer:ReturnType<typeof setTimeout>|undefined;let failures=0;setReady(false);setFailed(false);setTileLoading(true);
  import('leaflet').then(lib=>{if(disposed||!host.current)return;L.current=lib;instance=lib.map(host.current,{zoomControl:false,scrollWheelZoom:false,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false}).setView(latLng(HADABA_PICKUP),16);map.current=instance;
   lib.control.zoom({position:'bottomright'}).addTo(instance);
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
  if(plan.line.length>1){const line=plan.line.map(latLng);lib.polyline(line,{color:'#237c45',weight:5,opacity:.65,dashArray:'7 9'}).addTo(group);bounds.push(...line);const active=plan.legs.find(l=>l.id===plan.ids[0])?.line;if(active&&active.length>1){lib.polyline(active.map(latLng),{color:'#fff',weight:10,opacity:1}).addTo(group);lib.polyline(active.map(latLng),{color:'#1677ec',weight:7,opacity:1}).addTo(group);}else if(plan.ids.length===1){lib.polyline(line,{color:'#1677ec',weight:7,opacity:1}).addTo(group);}}
  const startIcon=lib.divIcon({className:c.markerWrap,html:'<span class="'+c.startMarker+'">S</span>',iconSize:[32,32],iconAnchor:[16,16]});
  lib.marker(latLng(plan.origin),{icon:startIcon,keyboard:false}).addTo(group).bindTooltip('بداية المسار');
  for(const [i,id] of plan.ids.entries()){const stop=stops.find(s=>s.order.id===id);if(!stop?.point)continue;bounds.push(latLng(stop.point));const icon=lib.divIcon({className:c.markerWrap,html:'<span class="'+c.marker+(selected===id?' '+c.selectedMarker:'')+'">'+(i+1)+'</span>',iconSize:[34,34],iconAnchor:[17,17]});lib.marker(latLng(stop.point),{icon,title:'التسليم '+(i+1),keyboard:true}).addTo(group).on('click',()=>pick.current(id));}
  if(fitKey.current!==pointsKey){fitKey.current=pointsKey;m.fitBounds(lib.latLngBounds(bounds),{paddingTopLeft:[30,100],paddingBottomRight:[30,35],maxZoom:18});}
 },[ready,pointsKey,selected,plan,stops]);
 useEffect(()=>{const lib=L.current,m=map.current;if(!ready||!lib||!m)return;if(gps){if(live.current)live.current.setLatLng(latLng(gps));else live.current=lib.circleMarker(latLng(gps),{radius:7,fillColor:'#1688e8',fillOpacity:1,color:'#fff',weight:3}).addTo(m).bindTooltip('موقعي');}else{live.current?.remove();live.current=null;}},[ready,gps]);
 useEffect(()=>{const m=map.current;if(ready&&m&&gps&&followGps)m.panTo(latLng(gps),{animate:false});},[ready,gps,followGps,focusRequest]);
 useEffect(()=>{const m=map.current;if(!ready||!m||!focusRequest)return;if(gps){m.setView(latLng(gps),17,{animate:false});}else{const lib=L.current;if(lib)m.fitBounds(lib.latLngBounds([latLng(plan.origin),...stops.flatMap(s=>s.point?[latLng(s.point)]:[])]),{paddingTopLeft:[30,100],paddingBottomRight:[30,35],maxZoom:18});}},[focusRequest,ready]);
 return <div className={c.mapFrame}><div ref={host} className={c.map} aria-label="خريطة مسار توصيل الطلبات"/>{tileLoading&&!failed&&<p className={c.mapWarning}>جاري تحميل خريطة الشوارع...</p>}{failed&&<div className={c.mapWarning}>تعذر تحميل بعض أجزاء الخريطة — استخدم قائمة التسليم أدناه <button type="button" onClick={()=>setMapRetry(x=>x+1)}>إعادة تحميل الخريطة</button></div>}</div>;
}
export default function RiderWalkingMap({trips,pending,originRef,renderLocation,onDeliver,onIssue,demo=false}:{demo?:boolean;trips:Trip[];pending:boolean;originRef:RefObject<Coord>;renderLocation:(order:Order)=>ReactNode;onDeliver:(trip:Trip,order:Order,done:()=>void)=>Promise<void>;onIssue:(trip:Trip,order:Order)=>void}){
 const stops=useMemo(()=>trips.flatMap(trip=>trip.orders.filter(o=>!['delivered','cancelled'].includes(o.status)).map(order=>{const point=[order.delivery_longitude,order.delivery_latitude];return {trip,order,point:order.status==='out_for_delivery'&&validCoord(point)?point:null};})).sort((a,b)=>a.order.id.localeCompare(b.order.id)),[trips]);
 const routable=stops.filter(s=>s.point!==null),signature=JSON.stringify(routable.map(s=>[s.order.id,s.point]));
 const [result,setResult]=useState<{signature:string;plan:WalkingPlan}|null>(null),[loading,setLoading]=useState(false),[revision,setRevision]=useState(0),[selected,setSelected]=useState(''),[gps,setGps]=useState<Coord|null>(null),[gpsNotice,setGpsNotice]=useState(''),[watching,setWatching]=useState(false),[list,setList]=useState(false),[expanded,setExpanded]=useState(false),[navChoice,setNavChoice]=useState(false),[focusRequest,setFocusRequest]=useState(0),[followGps,setFollowGps]=useState(false);
 const dragStart=useRef<number|null>(null),dragHandled=useRef(false);
 const gpsRef=useRef<Coord|null>(null),watch=useRef<number|null>(null),stopsRef=useRef(routable);stopsRef.current=routable;
 useEffect(()=>()=>{if(watch.current!==null)navigator.geolocation.clearWatch(watch.current)},[]);
 const enableGps=()=>{if(!navigator.geolocation){setGpsNotice('المتصفح لا يدعم تحديد الموقع');return;}if(watch.current!==null){navigator.geolocation.clearWatch(watch.current);watch.current=null;gpsRef.current=null;setGps(null);setWatching(false);setFollowGps(false);return;}setGpsNotice('');setWatching(true);setFollowGps(true);watch.current=navigator.geolocation.watchPosition(p=>{const point:Coord=[p.coords.longitude,p.coords.latitude];if(validCoord(point)&&distance(point,HADABA_PICKUP)<8000){gpsRef.current=point;setGps(point);setGpsNotice('');}else {gpsRef.current=null;setGps(null);setGpsNotice('الموقع الحالي خارج نطاق الهضبة');}},()=>{setGpsNotice('تعذر تحديد الموقع — يمكنك متابعة التوصيل بدون GPS');setFollowGps(false);if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);watch.current=null;setWatching(false);},{enableHighAccuracy:true,maximumAge:10000,timeout:15000});};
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
 const leg=chosen?.order.id===plan.ids[0]?plan.legs.find(l=>l.id===chosen.order.id):undefined,ordered=[...plan.ids.map(id=>stops.find(s=>s.order.id===id)).filter((s):s is Stop=>!!s),...stops.filter(s=>!plan.ids.includes(s.order.id))];
 if(!stops.length)return <p className={desk.empty}>لا توجد رحلات جاري توصيلها</p>;
 const destination=chosen?.point?encodeURIComponent(chosen.point[1]+','+chosen.point[0]):null;
 const google=destination?'https://www.google.com/maps/dir/?api=1&destination='+destination+'&travelmode=walking&dir_action=navigate':null;
 const apple=destination?'https://maps.apple.com/?daddr='+destination+'&dirflg=w':null;
 const nextLabel=chosen?.order.id===plan.ids[0]?'التسليم التالي':'العميل المحدد';
 const recalculate=()=>{if(gpsRef.current)originRef.current=gpsRef.current;setResult(null);setRevision(x=>x+1);setSelected('');};
 return <section className={c.root} aria-label="ملاحة التوصيل">
  <div className={c.mapStage}>
   <WalkingMap stops={stops} plan={plan} selected={chosen?.order.id??''} onSelect={id=>{setSelected(id);setExpanded(false);setNavChoice(false)}} gps={gps} followGps={followGps} focusRequest={focusRequest}/>
   <div className={c.banner}><div className={c.bannerIcon}><Navigation size={24}/></div><div><small>{demo?'وضع تجريبي · ':''}{stops.length} طلب متبقٍ</small><strong>{nextLabel}</strong><span>{loading?'جاري حساب المسار':plan.durationS!==null?formatTime(plan.durationS)+' إجمالي المشي':plan.source==='approximate'?'ترتيب تقريبي · استخدم تطبيق الملاحة':'جاهز للتسليم'}</span></div><button type="button" className={c.bannerButton} aria-label="عرض قائمة الطلبات" aria-expanded={list} onClick={()=>{setList(v=>!v);setExpanded(true)}}><List size={22}/></button></div>
   <div className={c.mapTools}><button type="button" aria-label={watching?'إيقاف متابعة موقعي':'تحديد موقعي ومتابعتي'} aria-pressed={watching} data-active={watching} onClick={enableGps}><LocateFixed size={22}/></button><button type="button" aria-label="توسيط الخريطة" onClick={()=>setFocusRequest(x=>x+1)}><Compass size={21}/></button><button type="button" aria-label="إعادة ترتيب المسار" disabled={loading||pending||!routable.length} onClick={recalculate}><RefreshCw size={20}/></button></div>
  </div>
  <article className={c.sheet} data-expanded={expanded}>
   <button type="button" className={c.handle} aria-label={expanded?'طي التفاصيل':'توسيع التفاصيل'} aria-expanded={expanded} onClick={()=>{if(!dragHandled.current)setExpanded(v=>!v);dragHandled.current=false}} onPointerDown={e=>{dragHandled.current=false;dragStart.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}} onPointerUp={e=>{const start=dragStart.current;dragStart.current=null;if(start!==null&&Math.abs(e.clientY-start)>25){dragHandled.current=true;setExpanded(e.clientY<start);}}} onPointerCancel={()=>{dragStart.current=null}}><span/>{expanded?<ChevronDown size={16}/>:<ChevronUp size={16}/>}</button>
   {chosen&&<>
    <div className={c.eta}><div><strong>{leg?formatTime(leg.durationS):'التوصيل مشيًا'}</strong><small>{leg?formatDistance(leg.distanceM)+' · من النقطة السابقة':loading?'جاري حساب المسار':plan.source==='approximate'?'الوقت غير متاح — افتح الملاحة':'المسافة للعميل المحدد غير متاحة'}</small></div><span className={c.walkIcon}><Footprints size={25}/></span></div>
    <div className={c.customer}><span className={c.number}>{plan.ids.includes(chosen.order.id)?plan.ids.indexOf(chosen.order.id)+1:'—'}</span><div><b>{chosen.order.customer_name||'العميل'}</b><small>{chosen.order.store_name_ar_snapshot} · {chosen.order.order_code}</small></div>{chosen.order.customer_phone&&<a className={c.call} aria-label="اتصال بالعميل" href={'tel:'+chosen.order.customer_phone}><Phone size={20}/></a>}</div>
    {chosen.point?<button type="button" className={c.navigate} aria-expanded={navChoice} onClick={()=>setNavChoice(x=>!x)}><Navigation size={20}/> بدء الملاحة {navChoice?<ChevronUp size={17}/>:<ChevronDown size={17}/>}</button>:<p className={c.notice}>موقع العميل غير مسجل — راجع العنوان أو تواصل مع العميل.</p>}
    {navChoice&&google&&apple&&<div className={c.navChoices}><a href={google} target="_blank" rel="noopener noreferrer"><MapIcon size={18}/> Google Maps</a><a href={apple} target="_blank" rel="noopener noreferrer"><MapPin size={18}/> Apple Maps</a></div>}
    {chosen.order.status==='out_for_delivery'&&<button type="button" className={c.deliver} disabled={pending} onClick={()=>{if(confirm('تأكيد تسليم الأوردر للعميل؟'))void onDeliver(chosen.trip,chosen.order,()=>{originRef.current=chosen.point??gpsRef.current??originRef.current;setSelected('');setExpanded(false);setNavChoice(false)})}}><Check size={19}/> {pending?'جاري الحفظ...':'تم التوصيل'}</button>}
    <div className={c.quickLinks}><button type="button" onClick={()=>{setExpanded(v=>!v)}}>{expanded?'إخفاء التفاصيل':'تفاصيل الطلب'}</button><button type="button" onClick={()=>{setList(v=>!v);setExpanded(true)}}>كل الطلبات ({stops.length})</button><button type="button" onClick={()=>onIssue(chosen.trip,chosen.order)}>مشكلة</button></div>
    {expanded&&<div className={c.details}>{renderLocation(chosen.order)}{chosen.order.notes&&<p>{chosen.order.notes}</p>}<ProductItems items={chosen.order.items} expanded/></div>}
   </>}
   {list&&expanded&&<div className={c.list}>{ordered.map((s,i)=><button type="button" key={s.order.id} data-selected={chosen?.order.id===s.order.id} onClick={()=>{setSelected(s.order.id);setNavChoice(false);setList(false);setExpanded(false)}}><span className={c.number}>{s.point?i+1:'—'}</span><span><b>{s.order.customer_name||s.order.store_name_ar_snapshot}</b><small>{s.order.store_name_ar_snapshot} · {s.order.order_code}</small></span><MapPin size={16}/></button>)}</div>}
   {gpsNotice&&<p className={c.notice}>{gpsNotice}</p>}{!loading&&plan.warning&&<p className={c.notice}>{plan.warning}</p>}{routable.length>30&&<p className={c.notice}>أكثر من 30 نقطة؛ استخدم القائمة لتسليم الطلبات.</p>}
  </article>
 </section>;
}
