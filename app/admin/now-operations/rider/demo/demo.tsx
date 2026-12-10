'use client';
import {useRef,useState} from 'react';
import Link from 'next/link';
import RiderWalkingMap from '../../zone/rider-walking-map';
import {HADABA_PICKUP,type Coord} from '../../zone/walking-route-core';
import {demoTrip} from '../../zone/walking-demo-data';
import c from '../../zone/trip-desk.module.css';
export default function Demo(){
 const [trip,setTrip]=useState(demoTrip),[version,setVersion]=useState(0);
 const origin=useRef<Coord>(HADABA_PICKUP);
 const remaining=trip.orders.filter(o=>o.status==='out_for_delivery').length;
 return <main dir="rtl" className={c.root} data-zone={false}><header className={c.mobileHeader}><img src="/api/operations/zone-logo?v=20261211" alt="Navienty Now" width={160} height={64}/></header><div className={c.riderPage}>
 <h1>الرحلات الحالية — اختبار</h1><div className={c.success}>وضع تجريبي · 5 أوردرات وهمية · لا يتم حفظ أي تسليم أو إرسال أي إشعار</div>
 {remaining?<RiderWalkingMap key={version} demo trips={[trip]} pending={false} originRef={origin} renderLocation={o=><p>{o.address}</p>} onDeliver={async(_t,o,done)=>{done();setTrip(t=>({...t,orders:t.orders.map(x=>x.id===o.id?{...x,status:'delivered'}:x)}))}} onIssue={()=>alert('محاكاة تسجيل مشكلة — لم تُرسل أي بيانات')}/>:<div className={c.success}>تم توصيل الطلبات التجريبية الخمسة بنجاح في المحاكاة</div>}
 <button type="button" className={c.secondary} onClick={()=>{origin.current=HADABA_PICKUP;setTrip(demoTrip());setVersion(v=>v+1)}}>إعادة اختبار الطلبات الخمسة</button><Link href="/admin/now-operations/rider" className={c.link}>العودة إلى واجهة المندوب</Link>
 </div></main>;
}
