'use server';
import {staffContext} from '../data';
import {validZoneEndpoint,validPushKey} from '@/src/lib/notifications/zone-push';
export async function zonePushStatus(endpoint:string){
 const {staff,db}=await staffContext();
 if(!['zone_operations_controller','zone_delivery_rider'].includes(staff.role)||!validZoneEndpoint(endpoint))return false;
 const {data,error}=await db.schema('now').from('zone_push_subscriptions').select('endpoint').eq('user_id',staff.user_id).eq('endpoint',endpoint).maybeSingle();
 if(error)throw Error('تعذر التحقق من الإشعارات');
 return !!data;
}
export async function enableZonePush(subscription:{endpoint?:string;keys?:{p256dh?:string;auth?:string}}){
 const {staff,db}=await staffContext();
 if(!['zone_operations_controller','zone_delivery_rider'].includes(staff.role))throw Error('غير مصرح');
 const endpoint=String(subscription?.endpoint??''),p256dh=String(subscription?.keys?.p256dh??''),auth=String(subscription?.keys?.auth??'');
 if(!validZoneEndpoint(endpoint)||!validPushKey(p256dh,86,90)||!validPushKey(auth,22,24))throw Error('اشتراك إشعارات غير صالح أو متصفح غير مدعوم');
 const {error}=await db.schema('now').from('zone_push_subscriptions').upsert({endpoint,user_id:staff.user_id,p256dh,auth,updated_at:new Date().toISOString()},{onConflict:'endpoint'});
 if(error)throw Error('تعذر حفظ اشتراك الإشعارات');
}
export async function disableZonePush(endpoint:string){
 const {staff,db}=await staffContext();
 if(!['zone_operations_controller','zone_delivery_rider'].includes(staff.role)||!validZoneEndpoint(endpoint))return;
 const {error}=await db.schema('now').from('zone_push_subscriptions').delete().eq('user_id',staff.user_id).eq('endpoint',endpoint);
 if(error)throw Error('تعذر إيقاف الإشعارات');
}
