begin;
alter table public.dp_trips add column if not exists service_area_id uuid references now.service_areas(id);
alter table public.dp_invoices add column if not exists zone_receipt_key text;
create unique index if not exists dp_invoices_zone_receipt_key_uq on public.dp_invoices(partner_id,zone_receipt_key) where zone_receipt_key is not null;

-- A trip with a declared zone is visible only in that zone; untagged historical
-- trips are eligible only if every invoice is linked to orders in the same zone.
create function public.dp_zone_save_account(p_actor uuid,p_request uuid,p_partner uuid,p_date date,p_name text,p_phone text,p_bus numeric,p_delivery numeric,p_advance numeric,p_invoices jsonb,p_trip uuid default null,p_revision bigint default null,p_reason text default null)
returns uuid language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype; t public.dp_trips%rowtype; o now.orders%rowtype; w now.operations_work%rowtype; v_order uuid; i jsonb; v_phone text; existing jsonb; v_id uuid; v_key text; v_invoice uuid; v_name text;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'zone_access_denied' using errcode='42501';end if;
 if p_date is distinct from (now() at time zone 'Africa/Cairo')::date then raise exception 'zone_current_day_only';end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 100 or p_phone is null or p_phone !~ '^01[0-9]{9}$' then raise exception 'invalid_rider';end if;
 if not exists(select 1 from public.dp_partners where id=p_partner) then raise exception 'partner_not_found';end if;
 if p_invoices is null or jsonb_typeof(p_invoices)<>'array' then raise exception 'invalid_invoices';end if;
 if jsonb_array_length(p_invoices) not between 1 and 30 then raise exception 'invalid_invoices';end if;
 for i in select value from jsonb_array_elements(p_invoices) loop
  if (nullif(i->>'order_id','') is null)=(nullif(btrim(i->>'manual_store'),'') is null) then raise exception 'invalid_invoice_source';end if;
  if nullif(i->>'order_id','') is null and (length(btrim(i->>'manual_store'))>120 or coalesce(length(btrim(i->>'receipt_ref')),0) not between 1 and 100) then raise exception 'manual_receipt_reference_required';end if;
 end loop;
 -- Keep lock ordering consistent with legacy ledger: day before trip.
 insert into public.dp_days(partner_id,business_date) values(p_partner,p_date) on conflict do nothing;
 perform 1 from public.dp_days where partner_id=p_partner and business_date=p_date and closed_at is null for update;
 if not found then raise exception 'Day closed';end if;
 if p_trip is not null then
  select * into t from public.dp_trips where id=p_trip and partner_id=p_partner and business_date=p_date for update;
  if not found or (t.service_area_id is not null and t.service_area_id<>s.service_area_id) or not exists(select 1 from public.dp_invoices where trip_id=p_trip) or exists(select 1 from public.dp_invoices i left join now.orders o on o.id=i.order_id where i.trip_id=p_trip and ((i.order_id is not null and (o.id is null or o.service_area_id is distinct from s.service_area_id)) or (i.order_id is null and t.service_area_id is null))) then raise exception 'zone_trip_denied' using errcode='42501';end if;
  if t.revision is distinct from p_revision then raise exception 'trip_changed';end if;
  if not exists(select 1 from public.dp_riders where id=t.rider_id and phone=p_phone and name=btrim(p_name)) then raise exception 'rider_mismatch';end if;
  select jsonb_agg(jsonb_build_object('id',id,'amount',amount)) into existing from public.dp_invoices where trip_id=p_trip;
 end if;
 for v_order in select distinct (x->>'order_id')::uuid from jsonb_array_elements(p_invoices) x where nullif(x->>'order_id','') is not null order by 1 loop
  select * into o from now.orders where id=v_order for update;
  if not found or o.service_area_id is distinct from s.service_area_id then raise exception 'zone_order_denied' using errcode='42501';end if;
  select * into w from now.operations_work where order_id=v_order for update;
  if not found or w.stage not in ('picked_up','microbus_departed','local_rider_notified','zone_received','out_for_delivery','delivered') or o.status='cancelled' or o.payment_status<>'paid' or (w.controller_id is not null and w.controller_id<>p_actor) then raise exception 'order_not_ready_for_accounting';end if;
  if exists(select 1 from public.fleet_order_ops f where f.order_id=v_order and f.stage<>'new') then raise exception 'fleet_accounting_requires_admin';end if;
  v_phone:=regexp_replace(coalesce(w.pickup_phone,''),'[^0-9]','','g');
  if length(v_phone)=12 and left(v_phone,2)='20' then v_phone:=substr(v_phone,2);end if;
  if v_phone is distinct from p_phone then raise exception 'rider_mismatch';end if;
  if exists(select 1 from public.dp_invoices where order_id=v_order) then raise exception 'order_already_accounted';end if;
 end loop;
 select name into v_name from public.dp_riders where partner_id=p_partner and phone=p_phone;
 if found and v_name<>btrim(p_name) then raise exception 'rider_name_mismatch';end if;
 if p_trip is null then
  v_id:=public.dp_record_trip_v2(p_request,p_partner,p_date,btrim(p_name),p_phone,p_bus,p_delivery,p_invoices,p_actor,p_advance);
 else
  perform public.dp_edit_trip_v2(p_trip,p_partner,p_date,p_revision,btrim(p_name),p_phone,p_bus,p_delivery,existing,p_reason,p_actor,p_advance,p_invoices);
  v_id:=p_trip;
 end if;
 update public.dp_trips set service_area_id=s.service_area_id where id=v_id;
 -- Reference deduplication is additional to the existing global unique order_id.
 for i in select value from jsonb_array_elements(p_invoices) where nullif(value->>'order_id','') is null loop
  v_key:=p_date::text||':'||lower(regexp_replace(btrim(i->>'manual_store'),'\s+',' ','g'))||':'||lower(btrim(i->>'receipt_ref'));
  select id into v_invoice from public.dp_invoices where trip_id=v_id and order_id is null and manual_store=btrim(i->>'manual_store') and amount=(i->>'amount')::numeric and zone_receipt_key is null and not exists(select 1 from jsonb_array_elements(coalesce(existing,'[]'::jsonb)) x where (x->>'id')::uuid=dp_invoices.id) order by id limit 1 for update;
  if v_invoice is null then raise exception 'manual_invoice_not_found';end if;
  update public.dp_invoices set zone_receipt_key=v_key where id=v_invoice;
 end loop;
 return v_id;
end;$fn$;
revoke all on function public.dp_zone_save_account(uuid,uuid,uuid,date,text,text,numeric,numeric,numeric,jsonb,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.dp_zone_save_account(uuid,uuid,uuid,date,text,text,numeric,numeric,numeric,jsonb,uuid,bigint,text) to service_role;

create or replace function public.dp_zone_list_trips(p_actor uuid,p_date date) returns jsonb
language plpgsql security invoker set search_path='' as $fn$
declare v_area uuid; result jsonb;
begin
 select service_area_id into v_area from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller';
 if v_area is null then raise exception 'zone_access_denied' using errcode='42501';end if;
 if p_date is distinct from (now() at time zone 'Africa/Cairo')::date then raise exception 'zone_current_day_only';end if;
 select coalesce(jsonb_agg(q.data order by q.created_at desc),'[]'::jsonb) into result from (
 select t.created_at,jsonb_build_object('id',t.id,'partner_id',t.partner_id,'rider_id',t.rider_id,'business_date',t.business_date,'bus_fee',t.bus_fee,'delivery_fee',t.delivery_fee,'rider_advance',t.rider_advance,'created_at',t.created_at,'revision',t.revision,'closed',d.closed_at is not null,'partner',p.name,'rider',jsonb_build_object('name',r.name,'phone',r.phone),'invoices',(
 select jsonb_agg(jsonb_build_object('id',i.id,'order_id',i.order_id,'amount',i.amount,'order',jsonb_build_object('order_code',coalesce(o.order_code,'فاتورة يدوية'),'store_name_ar_snapshot',coalesce(o.store_name_ar_snapshot,i.manual_store))) order by i.id) from public.dp_invoices i left join now.orders o on o.id=i.order_id where i.trip_id=t.id
 )) data
 from public.dp_trips t join public.dp_days d on d.partner_id=t.partner_id and d.business_date=t.business_date join public.dp_riders r on r.id=t.rider_id join public.dp_partners p on p.id=t.partner_id
 where t.business_date=p_date and (t.service_area_id is null or t.service_area_id=v_area) and exists(select 1 from public.dp_invoices i where i.trip_id=t.id)
 and not exists(select 1 from public.dp_invoices i left join now.orders o on o.id=i.order_id where i.trip_id=t.id and ((i.order_id is not null and (o.id is null or o.service_area_id is distinct from v_area)) or (i.order_id is null and t.service_area_id is null)))
 ) q;return result;
end;$fn$;
revoke all on function public.dp_zone_list_trips(uuid,date) from public,anon,authenticated;
grant execute on function public.dp_zone_list_trips(uuid,date) to service_role;
commit;