import {createAdminClient} from '@/src/lib/supabase/admin';
export const runtime='nodejs';
export async function GET(){
 const db=createAdminClient();
 for(const [bucket,path,mime] of [
  ['Restaurants','799251574_122115097341334030_4349953856305248492_n (2) (1).webp','image/webp'],
  ['rebranding','Books/fds/799251574_122115097341334030_4349953856305248492_n (2).webp','image/webp'],
  ['Restaurants','799251574_122115097341334030_4349953856305248492_n (2).jpg','image/jpeg'],
 ]){
  try{
   const {data,error}=await db.storage.from(bucket).download(path);
   if(!error&&data&&data.size>0&&data.size<1000000)return new Response(await data.arrayBuffer(),{headers:{'Content-Type':mime,'Cache-Control':'public, max-age=86400, stale-while-revalidate=604800','X-Content-Type-Options':'nosniff'}});
  }catch{}
 }
 return new Response('Logo unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
}
