import 'server-only';
import type {staffContext} from './data';
import type {OperationsProductItem} from './product-item-types';
type DB=Awaited<ReturnType<typeof staffContext>>['db'];
const chunks=<T,>(values:T[],size:number)=>Array.from({length:Math.ceil(values.length/size)},(_,i)=>values.slice(i*size,(i+1)*size));
export async function loadProductItems(db:DB,orderIds:string[]):Promise<OperationsProductItem[]>{
 const now=db.schema('now');
 const rows:OperationsProductItem[]=[];
 for(const batch of chunks([...new Set(orderIds)],100)){
  for(let offset=0;;offset+=500){
   const {data,error}=await now.from('order_items').select('id,order_id,product_id,product_name_ar_snapshot,variant_name_ar_snapshot,quantity,image_url_snapshot,configuration_snapshot').in('order_id',batch).order('id').range(offset,offset+499);
   if(error)throw Error('تعذر تحميل تفاصيل المنتجات');
   rows.push(...(data??[]));
   if((data??[]).length<500)break;
  }
 }
 const missing=[...new Set(rows.filter(i=>!i.image_url_snapshot?.trim()&&i.product_id).map(i=>i.product_id!))];
 const images=new Map<string,string>();
 for(const batch of chunks(missing,100)){
  const {data,error}=await now.from('products').select('id,image_url').in('id',batch);
  if(!error)for(const p of data??[])if(p.image_url)images.set(p.id,p.image_url);
 }
 return rows.map(i=>({...i,image_url:i.image_url_snapshot?.trim()||images.get(i.product_id??'')||null}));
}
