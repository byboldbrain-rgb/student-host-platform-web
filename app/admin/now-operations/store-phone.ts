export function normalizeStorePhone(value:string|null|undefined):string|null {
 if(!value)return null;
 const raw=value.trim().replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
 if(!/^\+?[\d\s().-]+$/.test(raw))return null;
 const number=raw.replace(/[\s().-]/g,'').replace(/^00/,'+');
 return /^\+?[0-9]{5,15}$/.test(number)?number:null;
}
