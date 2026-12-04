'use client';
import {useRouter} from 'next/navigation';
export function ReportTools(){const router=useRouter();return <div className="flex gap-2 print:hidden"><button type="button" className="rounded-lg border px-4 py-2" onClick={()=>router.refresh()}>تحديث الحسابات</button><button type="button" className="rounded-lg border px-4 py-2" onClick={()=>window.print()}>طباعة / حفظ PDF</button></div>;}
