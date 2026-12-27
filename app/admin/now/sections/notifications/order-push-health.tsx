import { createAdminClient } from '@/src/lib/supabase/admin';

type Row = Record<string, number | string | null>;
const stages: Record<string,string> = {
  'status:confirmed':'التأكيد', 'status:preparing':'التحضير',
  'status:out_for_delivery':'في الطريق', 'status:delivered':'التسليم',
  'status:cancelled':'الإلغاء', 'delay:eta':'اعتذار التأخير',
};
const outcomes: Record<string,string> = {
  registered:'تم التسجيل', permission_denied:'الإذن مرفوض', permission_pending:'الإذن لم يُحسم',
  token_failed:'تعذّر الحصول على رمز الجهاز', subscription_failed:'تعذّر حفظ الاشتراك',
  setup_failed:'تعذّر تهيئة الإشعارات', project_missing:'إعداد المشروع ناقص',
};
const number = (value: Row[string]) => value == null ? '—' : Number(value).toLocaleString('ar-EG');

// Rendered only after the parent server page checks manage_settings / super_admin.
export default async function OrderPushHealth() {
  const db = createAdminClient().schema('now');
  const [health, devices] = await Promise.all([
    db.from('order_push_health').select('*').order('hour_cairo',{ascending:false}).limit(1000),
    db.from('push_registration_summary').select('platform,outcome,sessions'),
  ]);
  if (health.error) return <p role="alert">تعذّر تحميل مؤشرات الطلبات. حدّث الصفحة للمحاولة مرة أخرى.</p>;
  const rows = (health.data ?? []) as Row[];
  const sum = (field:string) => rows.reduce((n,row) => n + Number(row[field] ?? 0),0);
  const cards = [
    ['إشعارات الطلبات','total'],['قبلها مزوّد الإرسال','ticketed'],['فتحها العميل','opened'],
    ['فشل الإرسال','failed'],['بدون جهاز نشط','missing_device'],['قيد الإرسال','queued'],
    ['أُعيدت المحاولة','retried'],['تحديث قديم تم تخطّيه','stale_skipped'],
    ['متوقفة بتفضيل العميل','opted_out'],['إيصالات ناجحة','receipts_ok'],
    ['إيصالات فاشلة','receipts_error'],['إيصالات معلّقة','receipts_pending'],
  ];
  return <section dir="rtl" className="rounded-3xl border border-slate-200 bg-white p-5 space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">متابعة إشعارات الطلبات</h2>
      <span className="text-xs text-slate-500">آخر ٧ أيام · بتوقيت القاهرة · تتحدّث عند فتح الصفحة</span>
    </header>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{cards.map(([label,key]) =>
      <div key={key} className="rounded-2xl bg-slate-50 p-3">
        <div className="text-xs text-slate-600">{label}</div>
        <strong className={['failed','missing_device','receipts_error'].includes(key) && sum(key)>0 ? 'text-xl text-amber-700':'text-xl text-slate-900'}>{number(sum(key))}</strong>
      </div>)}</div>
    <p className="text-xs leading-6 text-slate-600">الإيصالات محسوبة لكل جهاز، وقد يرتبط الإشعار بأكثر من جهاز. قبول الإرسال ونجاح الإيصال لا يثبتان ظهور الإشعار على الشاشة.</p>
    <details><summary className="cursor-pointer font-semibold">سرعة الإرسال حسب الساعة والحالة</summary>
      <p className="my-2 text-sm">الوقت بالثواني من إنشاء الإشعار حتى قبول الإرسال. المئين ٩٥ هو الزمن اللي قُبل خلاله ٩٥٪ من الإشعارات المقبولة.</p>
      {!rows.length ? <p>لا توجد إشعارات طلبات خلال الفترة</p> :
        <div className="max-h-80 overflow-auto"><table className="w-full whitespace-nowrap text-right text-sm">
          <thead className="sticky top-0 bg-slate-100"><tr>{['الساعة','الحالة','الإجمالي','مقبول','فشل','بدون جهاز','الوسيط','المئين ٩٥'].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(r=><tr className="border-b" key={String(r.hour_cairo)+r.event_key}>
            <td dir="ltr" className="p-2">{String(r.hour_cairo).replace('T',' ').slice(0,16)}</td>
            <td>{stages[String(r.event_key)] ?? r.event_key}</td>
            {['total','ticketed','failed','missing_device','p50_sec','p95_sec'].map(k=><td key={k} className="p-2">{number(r[k])}</td>)}
          </tr>)}</tbody></table></div>}
    </details>
    <h3 className="font-bold">آخر نتيجة لتسجيل الإشعارات لكل حساب ونظام تشغيل</h3>
    {devices.error ? <p>تعذّر تحميل بيانات التسجيل</p> : !devices.data?.length ?
      <p className="text-sm text-slate-500">لم تصل نتائج من النسخة الداعمة للتشخيص حتى الآن</p> :
      <ul className="grid gap-2 md:grid-cols-2">{(devices.data as Row[]).map(d=>
        <li className="flex justify-between rounded-xl bg-slate-50 p-3 text-sm" key={String(d.platform)+d.outcome}>
          <span>{d.platform === 'ios' ? 'iOS':'Android'} · {outcomes[String(d.outcome)] ?? d.outcome}</span>
          <strong>{number(d.sessions)}</strong>
        </li>)}</ul>}
  </section>;
}
