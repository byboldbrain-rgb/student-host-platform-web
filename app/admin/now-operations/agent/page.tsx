import Workspace from '../workspace';
export default async function Page({searchParams}:{searchParams:Promise<{q?:string;error?:string;success?:string;stage?:string}>}){return <Workspace role="order_management_agent" params={await searchParams}/>;}
