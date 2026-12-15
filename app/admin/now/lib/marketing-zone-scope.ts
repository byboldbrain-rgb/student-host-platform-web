export function parseMarketingZoneScope(formData: FormData): string[] {
  const values = [...new Set(formData.getAll('service_area_ids').map(String))];
  if (values.length === 1 && values[0] === 'all') return [];
  if (!values.length || values.length > 100 || values.some(v => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))) {
    throw new Error('اختار كل المناطق وحدها أو منطقة واحدة أو أكثر.');
  }
  return values;
}
