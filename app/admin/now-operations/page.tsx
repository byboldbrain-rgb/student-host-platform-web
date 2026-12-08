import {redirect} from 'next/navigation';
import {identity,BASE,staffContext} from './data';
import {createAdminClient} from '@/src/lib/supabase/admin';
export default async function Page(){
 const user=await identity();const {data}=await createAdminClient().from('admin_users').select('id').eq('id',user.id).eq('role','super_admin').eq('is_active',true).maybeSingle();
 if(data)redirect(BASE+'/team');
 const {staff}=await staffContext();
 redirect(BASE+(staff.role==='order_management_agent'?'/agent':staff.role==='zone_delivery_rider'?'/rider':'/zone'));
}
