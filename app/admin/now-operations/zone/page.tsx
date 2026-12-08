import ZoneWorkspace from './zone-workspace';
import Accounts from './accounts';
export default async function Page({searchParams}:{searchParams:Promise<{q?:string;error?:string;success?:string;stage?:string;order?:string}>}){
 const params=await searchParams;
 return params.stage==='accounts'?<Accounts selected={params.order}/>:<ZoneWorkspace params={params}/>;
}
