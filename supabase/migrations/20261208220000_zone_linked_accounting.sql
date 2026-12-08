begin;
-- Shared ledger; no new financial balances. Zone staff can only record linked orders
-- from their own service area, after confirmed pickup, for the recorded pickup rider.
create function public.dp_zone_record_trip(p_actor uuid,p_id uuid,p_partner uuid,p_date date,p_name text,p_phone text,p_bus numeric,p_delivery numeric,p_invoices jsonb,p_advance numeric)
returns uuid language plpgsql security invoker set search_path='' as $$
declare s now.operations_staff%rowtype; v_order uuid; o now.orders%rowtype; w now.operations_work%rowtype; i jsonb; v_phone text;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'zone_access_denied' using errcode='42501';end if;
 if p_date is distinct from (now() at time zone 'Africa/Cairo')::date then raise exception 'zone_current_day_only';end if;
 if not exists(select 1 from public.dp_partners where id=p_partner) then raise exception 'partner_not_found';end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 100 or p_phone is null or p_phone !~ '^01[0-9]{9}$' then raise exception 'invalid_rider';end if;
 if p_bus is null or p_delivery is null or p_bus not between 0 and 9999999999.99 or p_delivery not between 0 and 9999999999.99 then raise exception 'invalid_fees';end if;
 if p_invoices is null or jsonb_typeof(p_invoices)<>'array' then raise exception 'invalid_invoices';end if;
 if jsonb_array_length(p_invoices) not between 1 and 30 then raise exception 'invalid_invoices';end if;
 if exists(select 1 from jsonb_array_elements(p_invoices) x where nullif(x->>'order_id','') is null or nullif(x->>'manual_store','') is not null) then raise exception 'linked_orders_only';end if;
 if (select count(distinct x->>'order_id') from jsonb_array_elements(p_invoices) x)<>jsonb_array_length(p_invoices) then raise exception 'duplicate_invoice';end if;
 -- Order locks in deterministic order; the existing ledger also has a unique order_id constraint.
 for v_order in select (x->>'order_id')::uuid from jsonb_array_elements(p_invoices) x order by 1 loop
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
 if exists(select 1 from public.dp_riders where partner_id=p_partner and phone=p_phone and name<>btrim(p_name)) then raise exception 'rider_name_mismatch';end if;
 return public.dp_record_trip_v2(p_id,p_partner,p_date,btrim(p_name),p_phone,p_bus,p_delivery,p_invoices,p_actor,p_advance);
end;$$;
revoke all on function public.dp_zone_record_trip(uuid,uuid,uuid,date,text,text,numeric,numeric,jsonb,numeric) from public,anon,authenticated;
grant execute on function public.dp_zone_record_trip(uuid,uuid,uuid,date,text,text,numeric,numeric,jsonb,numeric) to service_role;
-- All invoice rows are checked in SQL (no pagination-related partial-trip exposure).
create function public.dp_zone_list_trips(p_actor uuid,p_date date) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_area uuid; result jsonb;
begin
 select service_area_id into v_area from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller';
 if v_area is null then raise exception 'zone_access_denied' using errcode='42501';end if;
 if p_date is distinct from (now() at time zone 'Africa/Cairo')::date then raise exception 'zone_current_day_only';end if;
 select coalesce(jsonb_agg(q.data order by q.created_at desc),'[]'::jsonb) into result from (
 select t.created_at,jsonb_build_object('id',t.id,'partner_id',t.partner_id,'rider_id',t.rider_id,'business_date',t.business_date,'bus_fee',t.bus_fee,'delivery_fee',t.delivery_fee,'rider_advance',t.rider_advance,'created_at',t.created_at,'partner',p.name,'rider',jsonb_build_object('name',r.name,'phone',r.phone),'invoices',(
 select jsonb_agg(jsonb_build_object('order_id',i.order_id,'amount',i.amount,'order',jsonb_build_object('order_code',o.order_code,'store_name_ar_snapshot',o.store_name_ar_snapshot)) order by i.id) from public.dp_invoices i join now.orders o on o.id=i.order_id where i.trip_id=t.id
 )) data
 from public.dp_trips t join public.dp_riders r on r.id=t.rider_id join public.dp_partners p on p.id=t.partner_id
 where t.business_date=p_date and exists(select 1 from public.dp_invoices i where i.trip_id=t.id)
 and not exists(select 1 from public.dp_invoices i left join now.orders o on o.id=i.order_id where i.trip_id=t.id and (o.id is null or o.service_area_id is distinct from v_area))
 order by t.created_at desc
 ) q;
 return result;
end;$$;
revoke all on function public.dp_zone_list_trips(uuid,date) from public,anon,authenticated;
grant execute on function public.dp_zone_list_trips(uuid,date) to service_role;
commit;