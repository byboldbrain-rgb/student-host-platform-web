import ZoneWorkspace from './zone-workspace';
import Accounts from './accounts';
import TripDesk from './trip-desk';
import {loadTrips} from './trip-data';
export default async function Page({searchParams}:{searchParams:Promise<{q?:string;error?:string;success?:string;stage?:string;order?:string;mode?:string;trip?:string;saved?:string;rider?:string;legacy?:string}>}){
 const params=await searchParams;
 if(params.stage==='accounts')return <Accounts selected={params.order} mode={params.mode} tripId={params.trip} saved={params.saved} rider={params.rider}/>;
 if(params.legacy==='1'||params.stage||params.q)return <ZoneWorkspace params={params}/>;
 return <TripDesk {...await loadTrips()}/>;
}
