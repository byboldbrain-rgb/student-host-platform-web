import ZoneWorkspace from './zone-workspace';
import Accounts from './accounts';
export default async function Page({searchParams}:{searchParams:Promise<{q?:string;error?:string;success?:string;stage?:string;order?:string;mode?:string;trip?:string;saved?:string;rider?:string}>}){
 const params=await searchParams;
 return params.stage==='accounts'?<Accounts selected={params.order} mode={params.mode} tripId={params.trip} saved={params.saved} rider={params.rider}/>:<ZoneWorkspace params={params}/>;
}
