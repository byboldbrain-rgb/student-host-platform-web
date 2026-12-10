import {notFound} from 'next/navigation';
import {staffContext} from '../../data';
import Demo from './demo';
export default async function Page(){
 if(process.env.VERCEL_ENV!=='preview')notFound();
 const {staff,db}=await staffContext();
 if(staff.role!=='zone_delivery_rider'||!staff.service_area_id)notFound();
 const area=await db.schema('now').from('service_areas').select('name_ar').eq('id',staff.service_area_id).single();
 if(area.error||area.data?.name_ar!=='الهضبة')notFound();
 return <Demo/>;
}
