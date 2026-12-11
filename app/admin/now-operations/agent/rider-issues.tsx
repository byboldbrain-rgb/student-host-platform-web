import 'server-only';
import Link from 'next/link';
import {Phone} from 'lucide-react';
import {BASE,staffContext} from '../data';
import {resolveRiderIssue} from '../actions';
import c from './agent-workspace.module.css';
type IssueRow={id:string;order_id:string;opened_by:string;description:string;created_at:string;orders:{order_code:string;customer_name:string;customer_phone:string;store_name_ar_snapshot:string;area_name_ar_snapshot:string;status:string}|null};
export async function loadAgentRiderIssues(show:boolean){
 const {staff,db}=await staffContext();
 if(staff.role!=='order_management_agent')return {count:0,issues:[] as IssueRow[],names:new Map<string,string>()};
 const now=db.schema('now');
 const base=()=>now.from('operations_issues').select('id',{count:'exact',head:true}).eq('agent_attention',true).eq('status','open');
 if(!show){const r=await base();if(r.error)throw Error('تعذر تحميل عدد المشكلات');return {count:r.count??0,issues:[] as IssueRow[],names:new Map<string,string>()};}
 const issues:IssueRow[]=[];
 for(let offset=0;;offset+=200){
  const r=await now.from('operations_issues').select('id,order_id,opened_by,description,created_at,orders!operations_issues_order_id_fkey(order_code,customer_name,customer_phone,store_name_ar_snapshot,area_name_ar_snapshot,status)').eq('agent_attention',true).eq('status','open').order('created_at',{ascending:false}).order('id').range(offset,offset+199);
  if(r.error)throw Error('تعذر تحميل مشكلات المندوبين');
  const batch=(r.data??[]) as unknown as IssueRow[];issues.push(...batch);if(batch.length<200)break;
 }
 const names=new Map<string,string>();const ids=[...new Set(issues.map(i=>i.opened_by))];
 for(let offset=0;offset<ids.length;offset+=200){const r=await now.from('operations_staff').select('user_id,display_name').in('user_id',ids.slice(offset,offset+200));if(r.error)throw Error('تعذر تحميل بيانات المندوبين');for(const s of r.data??[])names.set(s.user_id,s.display_name);}
 return {count:issues.length,issues,names};
}
export function RiderIssueInbox({data,error,success}:{data:Awaited<ReturnType<typeof loadAgentRiderIssues>>;error?:string;success?:string}){
 const messages:Record<string,string>={resolution_required:'اكتب الحل من 5 إلى 1000 حرف',issue_not_found_or_already_resolved:'تم إغلاق المشكلة بالفعل أو لم تعد متاحة',operations_access_denied:'غير مصرح بهذا الإجراء'};
 return <section aria-label="مشكلات المندوبين" className={c.issueInbox}>
 {error&&<p role="alert" className={c.issueError}>{messages[error]??'تعذر حفظ الحل، حاول مرة أخرى'}</p>}{success&&<p role="status" className={c.issueSuccess}>تم تسجيل الحل وإغلاق المشكلة</p>}
 {!data.issues.length?<div className={c.empty}>لا توجد مشكلات مفتوحة من المندوبين</div>:data.issues.map(i=><article key={i.id} className={c.orderCard}><div className={c.issueMeta}><strong>{data.names.get(i.opened_by)??'مندوب التوصيل'}</strong><small>{new Date(i.created_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo',dateStyle:'short',timeStyle:'short'})}</small></div><p className={c.issueDescription}>{i.description}</p>{i.orders&&<><h2>{i.orders.store_name_ar_snapshot}</h2><p>{i.orders.customer_name} · {i.orders.area_name_ar_snapshot}</p><div className={c.issueLinks}>{i.orders.customer_phone&&<a href={'tel:'+i.orders.customer_phone} className={c.secondary}><Phone size={16}/> اتصال بالعميل</a>}<Link className={c.secondary} href={BASE+'/agent?q='+encodeURIComponent(i.orders.order_code)}>عرض الطلب</Link></div></>}
 <form action={resolveRiderIssue} className={c.issueForm}><input type="hidden" name="issue_id" value={i.id}/><input type="hidden" name="order_id" value={i.order_id}/><label>الحل<textarea required minLength={5} maxLength={1000} name="description" rows={2} placeholder="اكتب الحل"/></label><button className={c.primary}>تم حل المشكلة</button></form></article>)}
 </section>;
}
