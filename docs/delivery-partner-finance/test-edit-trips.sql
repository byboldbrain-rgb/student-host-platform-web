-- Disposable fixture only.
\set ON_ERROR_STOP on
begin;
insert into public.dp_partners(id,name) values ('00000000-0000-4000-8000-000000000021','A'),('00000000-0000-4000-8000-000000000022','B');
set local role service_role;
do $$
declare a uuid:='00000000-0000-4000-8000-000000000021'; b uuid:='00000000-0000-4000-8000-000000000022'; actor uuid:='00000000-0000-4000-8000-000000000001'; trip uuid:='00000000-0000-4000-8000-000000000031'; other uuid:='00000000-0000-4000-8000-000000000032'; d date:='2026-12-04'; inv jsonb; edited jsonb; r jsonb; rejected boolean;
begin
 perform public.dp_record_trip(trip,a,d,'Rider One','01000000001',20,25,'[{"order_id":"00000000-0000-4000-8000-000000000011","amount":250},{"order_id":"00000000-0000-4000-8000-000000000012","amount":100}]',actor);
 perform public.dp_record_trip(other,b,d,'Other','01000000002',0,10,'[{"order_id":"00000000-0000-4000-8000-000000000013","amount":80}]',actor);
 select jsonb_agg(jsonb_build_object('id',i.id,'amount',i.amount+10) order by i.id) into inv from public.dp_invoices i where trip_id=trip;
 if public.dp_edit_trip(trip,a,d,0,'Rider Two','01000000003',30,35,inv,'Test correction',actor)<>1 then raise exception 'revision incorrect'; end if;
 r:=public.dp_report(a,d);
 if (r->>'restaurant')::numeric<>370 or (r->>'bus_fee')::numeric<>30 or (r->>'delivery_fee')::numeric<>35 or r->'riders'->0->>'name'<>'Rider Two' then raise exception 'Report incorrect: %',r; end if;
 select after_values into edited from public.dp_trip_edits where trip_id=trip and revision=1;
 if edited is null or edited->>'revision'<>'1' or edited->>'name'<>'Rider Two' or not exists(select 1 from public.dp_trip_edits where trip_id=trip and before_values->>'name'='Rider One' and actor_id=actor and reason='Test correction') then raise exception 'Audit incorrect'; end if;
 raise notice 'PASS: correction, reassignment, report totals and audit';
 rejected:=false; begin perform public.dp_edit_trip(trip,a,d,0,'Rider Two','01000000003',1,1,inv,'Stale',actor); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Stale correction accepted'; end if;
 rejected:=false; begin perform public.dp_edit_trip(trip,b,d,1,'Other','01000000002',1,1,inv,'Wrong partner',actor); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Cross-partner correction accepted'; end if;
 rejected:=false; begin perform public.dp_edit_trip(trip,a,d,1,'Rider Two','01000000003',1,1,jsonb_build_array(inv->0),'Missing invoice',actor); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Missing invoice accepted'; end if;
 rejected:=false; begin perform public.dp_edit_trip(trip,a,d,1,'Rider Two','01000000003',1,1,jsonb_set(inv,'{1,amount}','-1'),'Bad amount',actor); exception when raise_exception then rejected:=true; end;
 if not rejected or (public.dp_report(a,d)->>'restaurant')::numeric<>370 or (select revision from public.dp_trips where id=trip)<>1 or (select count(*) from public.dp_trip_edits where trip_id=trip)<>1 then raise exception 'Atomic rollback failed'; end if;
 raise notice 'PASS: stale, foreign partner, invalid invoice, rollback';
 perform public.dp_close_day(a,d,actor);
 rejected:=false; begin perform public.dp_edit_trip(trip,a,d,1,'Rider Two','01000000003',1,1,inv,'Closed',actor); exception when raise_exception then rejected:=true; end;
 if not rejected or jsonb_array_length(public.dp_editable_trips(a,d))<>0 then raise exception 'Closed day editable'; end if;
 perform public.dp_record_payment(a,d,435,'EDIT-TEST-PAY',actor);
 if (public.dp_report(a,d)->>'paid')::numeric<>435 then raise exception 'Payment mismatch'; end if;
 raise notice 'PASS: closed day immutable and edited total payable';
end $$;
reset role;
do $$ begin
 if has_function_privilege('anon','public.dp_edit_trip(uuid,uuid,date,bigint,text,text,numeric,numeric,jsonb,text,uuid)','EXECUTE') or has_function_privilege('authenticated','public.dp_editable_trips(uuid,date)','EXECUTE') or has_table_privilege('authenticated','public.dp_trip_edits','SELECT') or has_table_privilege('service_role','public.dp_trip_edits','UPDATE') or has_table_privilege('service_role','public.dp_trip_edits','DELETE') or not (select relrowsecurity from pg_class where oid='public.dp_trip_edits'::regclass) then raise exception 'Unsafe privileges'; end if;
 raise notice 'PASS: no direct client access and append-only service audit';
end $$;
rollback;
