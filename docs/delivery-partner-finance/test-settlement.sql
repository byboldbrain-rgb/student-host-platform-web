-- Run against disposable fixture and schema only.
\set ON_ERROR_STOP on
begin;
insert into public.dp_partners(id,name) values ('00000000-0000-4000-8000-000000000021','Partner A'),('00000000-0000-4000-8000-000000000022','Partner B');
set local role service_role;
do $$
declare
 a uuid:='00000000-0000-4000-8000-000000000021';
 b uuid:='00000000-0000-4000-8000-000000000022';
 actor uuid:='00000000-0000-4000-8000-000000000001';
 trip uuid:='00000000-0000-4000-8000-000000000031';
 d date:='2026-12-04';
 inv jsonb:='[{"order_id":"00000000-0000-4000-8000-000000000011","amount":250},{"order_id":"00000000-0000-4000-8000-000000000012","amount":180},{"order_id":"00000000-0000-4000-8000-000000000013","amount":320}]';
 r jsonb; rejected boolean;
begin
 perform public.dp_record_trip(trip,a,d,'Rider One','01000000001',30,41.25,inv,actor);
 r:=public.dp_report(a,d);
 if (r->>'restaurant')::numeric<>750 or (r->>'bus_fee')::numeric<>30 or (r->>'delivery_fee')::numeric<>41.25 or jsonb_array_length(r->'riders')<>1 then raise exception 'Incorrect totals: %',r; end if;
 raise notice 'PASS: manual fee and three invoice totals = 821.25';
 rejected:=false;
 begin perform public.dp_record_trip(gen_random_uuid(),a,d,'Rider Two','01000000002',0,0,inv,actor);
 exception when unique_violation then rejected:=true; end;
 if not rejected or (select count(*) from public.dp_trips where partner_id=a)<>1 or (select count(*) from public.dp_riders where partner_id=a)<>1 then raise exception 'Duplicate invoice rollback failed'; end if;
 raise notice 'PASS: duplicate invoice rolls back entire trip';
 perform public.dp_record_trip(gen_random_uuid(),b,d,'Rider Two','01000000002',0,0,'[{"order_id":"00000000-0000-4000-8000-000000000014","amount":100}]',actor);
 if (public.dp_report(b,d)->>'restaurant')::numeric<>100 or (public.dp_report(a,d)->>'restaurant')::numeric<>750 then raise exception 'Partner filter failed'; end if;
 if jsonb_array_length(public.dp_report(a,d+1)->'trips')<>0 then raise exception 'Date filter failed'; end if;
 raise notice 'PASS: partner and date isolation in report';
 perform public.dp_close_day(a,d,actor);
 rejected:=false;
 begin perform public.dp_record_trip(gen_random_uuid(),a,d,'Rider One','01000000001',0,0,inv,actor);
 exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Closed day accepted entry'; end if;
 perform public.dp_record_payment(a,d,500,'TEST-REF-1',actor);
 rejected:=false;
 begin perform public.dp_record_payment(a,d,400,'TEST-REF-2',actor);
 exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Overpayment accepted'; end if;
 perform public.dp_record_payment(a,d,321.25,'TEST-REF-3',actor);
 r:=public.dp_report(a,d);
 if (r->>'paid')::numeric<>821.25 or r->>'closed_at' is null then raise exception 'Settlement mismatch'; end if;
 raise notice 'PASS: close lock, partial and full settlement, overpayment rejection';
end $$;
reset role;
do $$
declare t text;
begin
 foreach t in array array['dp_partners','dp_members','dp_riders','dp_days','dp_trips','dp_invoices','dp_payments','dp_staff'] loop
 if has_table_privilege('anon','public.'||t,'SELECT') or has_table_privilege('authenticated','public.'||t,'INSERT') or has_table_privilege('authenticated','public.'||t,'SELECT') then raise exception 'Direct privileges exposed: %',t; end if;
 if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then raise exception 'RLS missing: %',t; end if;
 end loop;
 if has_function_privilege('authenticated','public.dp_report(uuid,date)','EXECUTE') or has_function_privilege('anon','public.dp_record_trip(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid)','EXECUTE') then raise exception 'RPC exposed'; end if;
 raise notice 'PASS: RLS and denied direct access';
end $$;
rollback;
