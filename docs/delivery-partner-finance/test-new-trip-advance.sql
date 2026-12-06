-- Disposable database only.
\set ON_ERROR_STOP on
begin;
insert into public.dp_partners(id,name) values ('00000000-0000-4000-8000-000000000021','A');
set local role service_role;
do $$
declare a uuid:='00000000-0000-4000-8000-000000000021'; actor uuid:='00000000-0000-4000-8000-000000000001'; trip uuid:='00000000-0000-4000-8000-000000000031'; d date:='2026-12-06'; r jsonb; rejected boolean;
begin
 perform public.dp_record_trip_v2(trip,a,d,'Test','01000000001',20,30,'[{"order_id":"00000000-0000-4000-8000-000000000011","amount":250},{"manual_store":"Outside","amount":100}]',actor,150);
 r:=public.dp_report(a,d);
 if (r->>'restaurant')::numeric<>350 or (r->>'rider_advance')::numeric<>150 or (r->'riders'->0->>'rider_advance')::numeric<>150 or (public.dp_editable_trips(a,d)->0->>'rider_advance')::numeric<>150 then raise exception 'Advance report mismatch'; end if;
 rejected:=false; begin perform public.dp_record_trip_v2(gen_random_uuid(),a,d,'Test','01000000001',0,0,'[{"order_id":"00000000-0000-4000-8000-000000000012","amount":10}]',actor,20); exception when raise_exception then rejected:=true; end;
 if not rejected or (select count(*) from public.dp_trips where partner_id=a)<>1 or (select count(*) from public.dp_invoices where partner_id=a)<>2 then raise exception 'Excess advance rollback failed'; end if;
 rejected:=false; begin perform public.dp_record_trip_v2(gen_random_uuid(),a,d,'Test','01000000001',0,0,'[{"order_id":"00000000-0000-4000-8000-000000000011","amount":10}]',actor,0); exception when unique_violation then rejected:=true; end;
 if not rejected then raise exception 'Duplicate invoice accepted'; end if;
 perform public.dp_record_trip_v2(gen_random_uuid(),a,d,'Test','01000000001',0,0,'[{"manual_store":"Zero advance","amount":0}]',actor,0);
 perform public.dp_close_day(a,d,actor);
 rejected:=false; begin perform public.dp_record_trip_v2(gen_random_uuid(),a,d,'Test','01000000001',0,0,'[{"manual_store":"Closed","amount":10}]',actor,0); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Closed day accepted trip'; end if;
 rejected:=false; begin perform public.dp_record_payment(a,d,251,'Excess',actor); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Overpayment accepted'; end if;
 perform public.dp_record_payment(a,d,250,'Final',actor);
 if (public.dp_report(a,d)->>'paid')::numeric<>250 then raise exception 'Net payment failed'; end if;
 raise notice 'PASS: initial advance, mixed invoices, duplicate protection, rollback, closure and net settlement';
end $$;
reset role;
do $$ begin
 if has_function_privilege('anon','public.dp_record_trip_v2(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid,numeric)','EXECUTE') or has_function_privilege('authenticated','public.dp_record_trip_v2(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid,numeric)','EXECUTE') then raise exception 'RPC exposed'; end if;
end $$;
rollback;
