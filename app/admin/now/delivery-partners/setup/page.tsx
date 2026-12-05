import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createAdminClient } from '@/src/lib/supabase/admin';
import { requireNowAdmin } from '@/app/admin/now/lib/admin-data';
import { createPartner, createPartnerAccount, linkExistingAccount, revokePartnerAccount, setStaffAccess, updatePartnerLogo } from './actions';

const panel = 'space-y-4 rounded-2xl border border-slate-200 bg-white p-5';
const input = 'block w-full rounded-lg border border-slate-300 bg-white p-3';
const button = 'rounded-lg bg-slate-950 px-4 py-2.5 text-white';
export default async function SetupPage() {
  const { access } = await requireNowAdmin();
  if (!access.is_active || access.platform_role !== 'super_admin') redirect('/admin/unauthorized');
  const db = createAdminClient();
  const [companies, members, staff, now, platform] = await Promise.all([
    db.from('dp_partners').select('id,name,logo_url').order('name'),
    db.from('dp_members').select('partner_id,user_id').order('partner_id'),
    db.from('dp_staff').select('user_id,is_active'),
    db.schema('now').from('admin_members').select('user_id').eq('is_active',true),
    db.from('admin_users').select('id,full_name,email').eq('is_active',true).order('full_name')
  ]);
  if ([companies,members,staff,now,platform].some(r=>r.error)) throw Error('تعذر تحميل إعدادات الصلاحيات');
  const partners = companies.data ?? [];
  const eligible = (platform.data??[]).filter(u=>(now.data??[]).some(n=>n.user_id===u.id));
  const grants = new Map((staff.data??[]).map(s=>[s.user_id,s.is_active]));
  const memberships = await Promise.all((members.data??[]).map(async m=>{
    const {data}=await db.auth.admin.getUserById(m.user_id);
    return {...m,email:data.user?.email??m.user_id};
  }));
  const partnerSelect = <select name="partner" required className={input}><option value="">اختر الشركة</option>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>;
  const verification = <label className="flex gap-2 text-sm"><input type="checkbox" name="verified" value="yes" required/>تحققت من هوية المسؤول وملكيته للبريد أو الحساب.</label>;
  return <main dir="rtl" className="space-y-5">
    <Link href="/admin/now/delivery-partners" className="text-blue-700">العودة لحسابات شركات التوصيل</Link>
    <h1 className="text-2xl font-bold">إعداد شركات التوصيل والصلاحيات</h1>
    <section className={panel}><h2 className="font-bold">إضافة شركة توصيل</h2><form action={createPartner} className="space-y-3"><label>اسم الشركة<input name="name" required maxLength={120} className={input}/></label><label>رابط الشعار (اختياري)<input name="logo_url" type="url" placeholder="https://..." maxLength={2048} dir="ltr" className={input}/></label><button className={button}>إضافة الشركة</button></form><div className="flex flex-wrap gap-2">{partners.map(p=><span key={p.id} className="rounded-full bg-slate-100 px-3 py-1">{p.name}</span>)}</div></section>
    {partners.length>0&&<><section className={panel}><h2 className="font-bold">شعارات شركات التوصيل</h2><p className="text-sm text-slate-600">أضف رابط HTTPS مباشر لصورة شعار الشركة من مصدر موثوق. اتركه فارغاً لإزالة الشعار.</p>{partners.map(p=><form key={p.id} action={updatePartnerLogo} className="space-y-3 border-t pt-4"><input type="hidden" name="partner" value={p.id}/><strong>{p.name}</strong><label>رابط الشعار<input name="logo_url" type="url" defaultValue={p.logo_url??""} maxLength={2048} placeholder="https://..." dir="ltr" className={input}/></label><button className={button}>حفظ الشعار</button></form>)}</section><section className={panel}><h2 className="font-bold">إنشاء حساب مسؤول شركة</h2><p className="text-sm text-slate-600">استخدم بريداً مخصصاً للشركة وكلمة مرور قوية. سلّم بيانات الدخول للمسؤول عبر قناة آمنة؛ النظام لا يرسلها تلقائياً.</p><form action={createPartnerAccount} className="space-y-3">{partnerSelect}<label>البريد الإلكتروني<input name="email" type="email" autoComplete="off" required className={input}/></label><label>كلمة المرور<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className={input}/></label>{verification}<button className={button}>إنشاء الحساب وربطه بالشركة</button></form></section>
    <section className={panel}><h2 className="font-bold">ربط حساب موجود</h2><form action={linkExistingAccount} className="space-y-3">{partnerSelect}<label>معرف حساب Supabase Auth<input name="user" required className={input}/></label>{verification}<button className={button}>ربط الحساب</button></form></section></>}
    <section className={panel}><h2 className="font-bold">مسؤولو الشركات</h2>{memberships.length===0&&<p>لا توجد حسابات مرتبطة.</p>}{memberships.map(m=><form key={m.partner_id+m.user_id} action={revokePartnerAccount} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3"><input type="hidden" name="partner" value={m.partner_id}/><input type="hidden" name="user" value={m.user_id}/><span>{partners.find(p=>p.id===m.partner_id)?.name} · {m.email}</span><button className="rounded-lg border border-rose-300 px-3 py-2 text-rose-700">إلغاء الوصول</button></form>)}</section>
    <section className={panel}><h2 className="font-bold">موظفو Navienty Now</h2><p className="text-sm text-slate-600">امنح الموظف صلاحية إدخال الحسابات فقط. اعتماد اليوم والسداد للإدارة.</p>{eligible.length===0&&<p>لا يوجد موظفون نشطون.</p>}{eligible.map(u=><form key={u.id} action={setStaffAccess} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3"><input type="hidden" name="user" value={u.id}/><input type="hidden" name="enabled" value={grants.get(u.id)?'no':'yes'}/><span>{u.full_name||u.email}</span><button className={button}>{grants.get(u.id)?'إيقاف الصلاحية':'منح صلاحية الإدخال'}</button></form>)}</section>
  </main>;
}
