import {NextResponse} from 'next/server';
import webpush from 'web-push';
import {createAdminClient} from '@/src/lib/supabase/admin';
import {validZoneEndpoint} from '@/src/lib/notifications/zone-push';
export const runtime='nodejs';
export async function POST(req:Request){
 try{
  const body=await req.json(),id=String(body?.event_id??'');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return NextResponse.json({ok:false},{status:400});
  const pub=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,priv=process.env.VAPID_PRIVATE_KEY;
  if(!pub||!priv)return NextResponse.json({ok:false},{status:503});
  webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:admin@navienty.com',pub,priv);
  const db=createAdminClient().schema('now');
  // Only an unguessable, fresh, database-created event can initiate a send.
  const {data:event,error}=await db.from('zone_push_events').update({claimed_at:new Date().toISOString()}).eq('id',id).is('claimed_at',null).gte('created_at',new Date(Date.now()-5*60000).toISOString()).select('order_id').maybeSingle();
  if(error)throw error;
  if(!event)return NextResponse.json({ok:true,skipped:true});
  const {data:o,error:oe}=await db.from('orders').select('id,status,payment_status,service_area_id').eq('id',event.order_id).maybeSingle();
  if(oe)throw oe;
  if(!o||o.status!=='preparing'||o.payment_status!=='paid')return NextResponse.json({ok:true,skipped:true});
  const {data:staff,error:se}=await db.from('operations_staff').select('user_id').eq('role','zone_operations_controller').eq('service_area_id',o.service_area_id).eq('is_active',true).is('archived_at',null);
  if(se)throw se;
  const ids=(staff??[]).map(x=>x.user_id);
  if(!ids.length)return NextResponse.json({ok:true,skipped:true});
  const {data:subs,error:pe}=await db.from('zone_push_subscriptions').select('endpoint,p256dh,auth').in('user_id',ids);
  if(pe)throw pe;
  let sent=0,failed=0;
  const payload=JSON.stringify({title:'Navienty Now',body:'طلب جديد مؤكد جاهز للتوزيع في منطقتك',url:'/admin/now-operations/zone',tag:'zone-order-'+o.id,icon:'/icon-192.png',badge:'/icon-192.png',badgeCount:1,requireInteraction:true,renotify:false});
  await Promise.all((subs??[]).map(async s=>{
   if(!validZoneEndpoint(s.endpoint)){failed++;return}
   try{await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},payload,{TTL:300,urgency:'high',timeout:8000});sent++}
   catch(e){failed++;const code=(e as {statusCode?:number})?.statusCode;if(code===404||code===410)await db.from('zone_push_subscriptions').delete().eq('endpoint',s.endpoint);else console.warn('Zone push delivery failed',code??'network')}
  }));
  await db.from('zone_push_events').update({sent_count:sent,failed_count:failed}).eq('id',id);
  return NextResponse.json({ok:true,sentCount:sent});
 }catch{console.error('Zone push event processing failed');return NextResponse.json({ok:false},{status:500})}
}
