'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/src/lib/supabase/admin';
import { requireNowAdmin } from '@/app/admin/now/lib/admin-data';
import { uuid } from '@/app/admin/delivery-partner/lib/data';

async function adminOnly() {
  const { access } = await requireNowAdmin();
  if (!access.is_active || access.platform_role !== 'super_admin') throw Error('صلاحية الإدارة مطلوبة');
  return createAdminClient();
}
const field = (f: FormData, key: string) => String(f.get(key) ?? '').trim();
const refresh = () => {
  revalidatePath('/admin/now/delivery-partners');
  revalidatePath('/admin/now/delivery-partners/setup');
  revalidatePath('/admin/now');
  revalidatePath('/admin/delivery-partner');
};
export async function createPartner(f: FormData) {
  const db = await adminOnly();
  const name = field(f, 'name');
  if (!name || name.length > 120) throw Error('اسم الشركة غير صحيح');
  const { data: existing, error: lookupError } = await db.from('dp_partners').select('id').eq('name', name).limit(1);
  if (lookupError || existing?.length) throw Error('راجع اسم الشركة؛ قد تكون مسجلة بالفعل');
  const { error } = await db.from('dp_partners').insert({ name, logo_url: logoUrl(field(f,'logo_url')) });
  if (error) throw Error('تعذر إضافة الشركة');
  refresh();
}
async function checkPartner(db: ReturnType<typeof createAdminClient>, partner: string) {
  const { data, error } = await db.from('dp_partners').select('id').eq('id', partner).maybeSingle();
  if (error || !data) throw Error('الشركة غير موجودة');
}
async function linkMember(db: ReturnType<typeof createAdminClient>, partner: string, user: string) {
  const { data: platform, error: lookupError } = await db.from('admin_users').select('id').eq('id', user).maybeSingle();
  if (lookupError || platform) throw Error('استخدم حساباً مستقلاً للشركة وليس حساب إدارة Navienty');
  const { error } = await db.from('dp_members').upsert({ partner_id: partner, user_id: user }, { onConflict: 'partner_id,user_id' });
  if (error) throw Error('تعذر ربط الحساب بالشركة');
}
export async function createPartnerAccount(f: FormData) {
  const db = await adminOnly();
  const partner = uuid(field(f, 'partner'));
  await checkPartner(db, partner);
  const email = field(f, 'email').toLowerCase();
  const password = String(f.get('password') ?? '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 12 || password.length > 128 || field(f,'verified') !== 'yes') throw Error('راجع البريد وكلمة المرور وتأكيد هوية المسؤول');
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw Error('تعذر إنشاء الحساب؛ قد يكون البريد مسجلاً بالفعل');
  try { await linkMember(db, partner, data.user.id); }
  catch { throw Error('تم إنشاء حساب الدخول لكن الربط لم ينجح. استخدم ربط حساب موجود بمعرّف المستخدم من Supabase Auth.'); }
  refresh();
}
export async function linkExistingAccount(f: FormData) {
  const db = await adminOnly();
  const partner = uuid(field(f,'partner')), user = uuid(field(f,'user'));
  if (field(f,'verified') !== 'yes') throw Error('تأكيد الهوية مطلوب');
  await checkPartner(db, partner);
  const { data, error } = await db.auth.admin.getUserById(user);
  if (error || !data.user?.email || !data.user.email_confirmed_at) throw Error('الحساب غير موجود أو بريده غير مؤكد');
  await linkMember(db, partner, user);
  refresh();
}
export async function revokePartnerAccount(f: FormData) {
  const db = await adminOnly();
  const { error } = await db.from('dp_members').delete().eq('partner_id',uuid(field(f,'partner'))).eq('user_id',uuid(field(f,'user')));
  if (error) throw Error('تعذر إلغاء الصلاحية');
  refresh();
}
export async function setStaffAccess(f: FormData) {
  const db = await adminOnly();
  const user = uuid(field(f,'user')), enabled = field(f,'enabled') === 'yes';
  if (enabled) {
    const [{ data: member, error: memberError }, { data: platform, error: platformError }] = await Promise.all([
      db.schema('now').from('admin_members').select('user_id').eq('user_id',user).eq('is_active',true).maybeSingle(),
      db.from('admin_users').select('id').eq('id',user).eq('is_active',true).maybeSingle()
    ]);
    if (memberError || platformError || !member || !platform) throw Error('الموظف ليس عضواً نشطاً في Navienty Now');
  }
  const { error } = await db.from('dp_staff').upsert({ user_id:user, is_active:enabled },{onConflict:'user_id'});
  if (error) throw Error('تعذر تحديث الصلاحية');
  refresh();
}

function logoUrl(value: string): string | null {
  if (!value) return null;
  if (value.length > 2048 || /\s/.test(value)) throw Error('رابط الشعار غير صحيح');
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw Error('رابط الشعار غير صحيح'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw Error('استخدم رابط صورة HTTPS بدون بيانات دخول');
  if (parsed.href.length > 2048) throw Error('رابط الشعار طويل جداً');
  return parsed.href;
}
export async function updatePartnerLogo(f: FormData) {
  const db = await adminOnly();
  const partner = uuid(field(f,'partner'));
  await checkPartner(db, partner);
  const { error } = await db.from('dp_partners').update({logo_url:logoUrl(field(f,'logo_url'))}).eq('id',partner);
  if (error) throw Error('تعذر حفظ شعار الشركة');
  refresh();
}
