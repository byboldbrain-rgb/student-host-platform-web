export type MarketingZone = { id: string; name_ar: string; is_active: boolean };
export default function MarketingZoneScope({ zones, selected = [], notification = false }: {zones: MarketingZone[]; selected?: string[]; notification?: boolean}) {
  const initial = selected.length ? selected : ['all'];
  return <fieldset className="rounded-xl border border-slate-200 p-3 space-y-2">
    <legend className="px-1 text-xs font-black text-slate-700">مناطق الاستهداف</legend>
    <label className="flex gap-2 items-center text-sm"><input type="checkbox" name="service_area_ids" value="all" defaultChecked={initial.includes('all')} />{notification ? 'كل العملاء (بما فيهم غير محددي المنطقة)' : 'جميع المناطق'}</label>
    {zones.map(zone => <label key={zone.id} className="flex gap-2 items-center text-sm"><input type="checkbox" name="service_area_ids" value={zone.id} defaultChecked={initial.includes(zone.id)} disabled={notification && !zone.is_active} />{zone.name_ar}{!zone.is_active ? ' — غير نشطة' : ''}</label>)}
    <p className="text-[11px] text-slate-500">اختار جميع المناطق وحدها أو ألغِ اختيارها وحدد منطقة أو أكثر.{notification ? ' الاستهداف حسب آخر طلب مكتمل؛ العملاء بلا منطقة مؤكدة لا يدخلون الحملات المحددة.' : ''}</p>
  </fieldset>;
}
