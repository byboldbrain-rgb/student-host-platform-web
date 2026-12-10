import TripDesk from '../zone/trip-desk';
import {loadTrips} from '../zone/trip-data';
export default async function Page({searchParams}:{searchParams:Promise<{demo?:string;tab?:string}>}){
 const params=await searchParams, data=await loadTrips(true);
 const demo=params.demo==='1'&&data.area==='الهضبة';
 const tab=params.tab==='account'?4:params.tab==='current'?1:0;
 return <TripDesk key={demo?'demo':'live-'+tab} {...data} rider initialDemo={demo} initialTab={tab}/>;
}
