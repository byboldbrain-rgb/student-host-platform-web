import 'server-only';
export function validZoneEndpoint(value:string){
 try{
  if(value.length>2048)return false;
  const u=new URL(value),h=u.hostname.toLowerCase();
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&(
   h==='fcm.googleapis.com'||h==='updates.push.services.mozilla.com'||h==='web.push.apple.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com')||h==='notify.windows.com');
 }catch{return false}
}
export function validPushKey(value:string,min:number,max:number){return value.length>=min&&value.length<=max&&/^[A-Za-z0-9_-]+={0,2}$/.test(value)}
