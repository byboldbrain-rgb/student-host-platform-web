-- Disposable fixture only.
\set ON_ERROR_STOP on
begin;
insert into public.dp_partners(id,name) values ('00000000-0000-4000-8000-000000000021','A');
set local role service_role;
do $$
declare a uuid:='00000000-0000-4000-8000-000000000021'; actor uuid:='00000000-0000-4000-8000-000000000001'; trip uuid:='00000000-0000-4000-8000-000000000031'; d date:='2026-12-06'; inv jsonb; r jsonb; rejected boolean;
begin
 perform public.dp_record_trip(trip,a,d,'Test','01000000001',20,25,'[{"order_id":"00000000-0000-4000-8000-000000000011","amount":250},{"manual_store":"Outside A","amount":100},{"manual_store":"Outside A","amount":50}]',actor);
 r:=public.dp_report(a,d);
 if (r->>'restaurant')::numeric<>400 or jsonb_array_length(r->'trips'->0->'invoices')<>3 or (select count(*) from jsonb_array_elements(r->'trips'->0->'invoices') v where (v->>'manual')::boolean and v->>'store'='Outside A')<>2 then raise exception 'Mixed report incorrect'; end if;
 select jsonb_agg(jsonb_build_object('id',i.id,'amount',i.amount+10)) into inv from public.dp_invoices i where trip_id=trip;
 if jsonb_array_length(public.dp_editable_trips(a,d)->0->'invoices')<>3 then raise exception 'Manual invoice absent from edit'; end if;
 perform public.dp_edit_trip(trip,a,d,0,'Test','01000000001',20,25,inv,'Correction',actor);
 if (public.dp_report(a,d)->>'restaurant')::numeric<>430 or not exists(select 1 from public.dp_trip_edits where trip_id=trip and jsonb_array_length(after_values->'invoices')=3) then raise exception 'Manual edit or audit failed'; end if;
 rejected:=false; begin perform public.dp_record_trip(gen_random_uuid(),a,d,'Test','01000000001',0,0,'[{"manual_store":"Valid","amount":10},{"order_id":"00000000-0000-4000-8000-000000000011","amount":1}]',actor); exception when unique_violation then rejected:=true; end;
 if not rejected or (select count(*) from public.dp_trips where partner_id=a)<>1 then raise exception 'Duplicate linked order rollback failed'; end if;
 rejected:=false; begin perform public.dp_record_trip(gen_random_uuid(),a,d,'Test','01000000001',0,0,'[{"manual_store":" ","amount":10}]',actor); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Blank manual store accepted'; end if;
 rejected:=false; begin perform public.dp_record_trip(gen_random_uuid(),a,d,'Test','01000000001',0,0,'[{"order_id":"00000000-0000-4000-8000-000000000012","manual_store":"Ambiguous","amount":10}]',actor); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Ambiguous source accepted'; end if;
 perform public.dp_record_trip(gen_random_uuid(),a,d,'Test','01000000001',0,0,'[{"manual_store":"Manual only","amount":25}]',actor);
 if (public.dp_report(a,d)->>'restaurant')::numeric<>455 then raise exception 'Manual only trip failed'; end if;
 perform public.dp_close_day(a,d,actor);
 perform public.dp_record_payment(a,d,500,'TEST-MANUAL',actor);
 if (public.dp_report(a,d)->>'paid')::numeric<>500 then raise exception 'Settlement incorrect'; end if;
 raise notice 'PASS: mixed/manual-only entry, edit, audit, duplicate rollback, source validation and settlement';
end $$;
reset role;
do $$ begin
 if has_function_privilege('anon','public.dp_record_trip(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid)','EXECUTE') or has_table_privilege('authenticated','public.dp_invoices','INSERT') or has_function_privilege('authenticated','public.dp_editable_trips(uuid,date)','EXECUTE') then raise exception 'Access exposed'; end if;
end $$;
rollback;
