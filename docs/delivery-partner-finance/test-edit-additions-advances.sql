-- Disposable fixture only.
\set ON_ERROR_STOP on
begin;
insert into public.dp_partners(id,name) values ('00000000-0000-4000-8000-000000000021','A'),('00000000-0000-4000-8000-000000000022','B');
set local role service_role;
do $$
declare a uuid:='00000000-0000-4000-8000-000000000021'; b uuid:='00000000-0000-4000-8000-000000000022'; actor uuid:='00000000-0000-4000-8000-000000000001'; trip uuid:='00000000-0000-4000-8000-000000000031'; other uuid:='00000000-0000-4000-8000-000000000032'; d date:='2026-12-06'; inv jsonb; r jsonb; rejected boolean;
begin
 perform public.dp_record_trip(trip,a,d,'Test','01000000001',20,25,'[{"order_id":"00000000-0000-4000-8000-000000000011","amount":250}]',actor);
 perform public.dp_record_trip(other,b,d,'Other','01000000002',0,0,'[{"order_id":"00000000-0000-4000-8000-000000000014","amount":40}]',actor);
 select jsonb_agg(jsonb_build_object('id',i.id,'amount',i.amount)) into inv from public.dp_invoices i where trip_id=trip;
 perform public.dp_edit_trip_v2(trip,a,d,0,'Test','01000000001',20,25,inv,'New orders and advance',actor,200,'[{"order_id":"00000000-0000-4000-8000-000000000012","amount":100},{"manual_store":"Outside","amount":50}]');
 r:=public.dp_report(a,d);
 if (r->>'restaurant')::numeric<>400 or (r->>'rider_advance')::numeric<>200 or (r->'riders'->0->>'rider_advance')::numeric<>200 or jsonb_array_length(r->'trips'->0->'invoices')<>3 then raise exception 'Report incorrect: %',r; end if;
 if not exists(select 1 from public.dp_trip_edits where trip_id=trip and revision=1 and (before_values->>'rider_advance')::numeric=0 and (after_values->>'rider_advance')::numeric=200 and jsonb_array_length(after_values->'invoices')=3) then raise exception 'Audit incorrect'; end if;
 select jsonb_agg(jsonb_build_object('id',i.id,'amount',i.amount)) into inv from public.dp_invoices i where trip_id=trip;
 perform public.dp_edit_trip_v2(trip,a,d,1,'Test','01000000001',20,25,inv,'Correct cumulative cash',actor,220,'[]');
 perform public.dp_edit_trip(trip,a,d,2,'Test','01000000001',20,25,inv,'Legacy caller preserves advance',actor);
 if (public.dp_report(a,d)->>'rider_advance')::numeric<>220 then raise exception 'Advance overwritten or double counted'; end if;
 rejected:=false; begin perform public.dp_edit_trip_v2(trip,a,d,3,'Test','01000000001',20,25,inv,'Duplicate',actor,220,'[{"order_id":"00000000-0000-4000-8000-000000000014","amount":50}]'); exception when unique_violation then rejected:=true; end;
 if not rejected then raise exception 'Duplicate linked order accepted'; end if;
 rejected:=false; begin perform public.dp_edit_trip_v2(trip,a,d,3,'Test','01000000001',20,25,inv,'Excess',actor,500,'[]'); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Excess advance accepted'; end if;
 rejected:=false; begin perform public.dp_edit_trip_v2(trip,a,d,2,'Test','01000000001',20,25,inv,'Stale',actor,0,'[]'); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Stale revision accepted'; end if;
 if (select revision from public.dp_trips where id=trip)<>3 or (select count(*) from public.dp_invoices where trip_id=trip)<>3 then raise exception 'Rollback failed'; end if;
 perform public.dp_close_day(a,d,actor);
 rejected:=false; begin perform public.dp_edit_trip_v2(trip,a,d,3,'Test','01000000001',20,25,inv,'Closed',actor,0,'[]'); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Closed edit accepted'; end if;
 rejected:=false; begin perform public.dp_record_payment(a,d,226,'Excess payment',actor); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Overpayment accepted'; end if;
 perform public.dp_record_payment(a,d,225,'Final net payment',actor);
 if (public.dp_report(a,d)->>'paid')::numeric<>225 then raise exception 'Net settlement failed'; end if;
 raise notice 'PASS: append mixed invoices, cumulative advance, audit, legacy compatibility, duplicate rollback, closed day and net payment';
end $$;
reset role;
do $$ begin
 if has_function_privilege('anon','public.dp_edit_trip_v2(uuid,uuid,date,bigint,text,text,numeric,numeric,jsonb,text,uuid,numeric,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.dp_edit_trip_v2(uuid,uuid,date,bigint,text,text,numeric,numeric,jsonb,text,uuid,numeric,jsonb)','EXECUTE') then raise exception 'RPC exposed'; end if;
end $$;
rollback;
