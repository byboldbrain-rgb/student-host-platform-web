import ZoneWorkspace from './zone-workspace';
export default async function Page({searchParams}:{searchParams:Promise<{q?:string;error?:string;success?:string;stage?:string}>}){
 return <ZoneWorkspace params={await searchParams}/>;
}
