begin;
create function now.save_unassigned_invoice_drafts(p_actor uuid,p_data jsonb) returns void
language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype;o now.orders%rowtype;w now.operations_work%rowtype;j jsonb;oid uuid;v_amount numeric;v_existing numeric;t now.operations_trips%rowtype;v_line jsonb;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));
 if jsonb_typeof(p_data) is distinct from 'array' or jsonb_array_length(p_data) not between 1 and 30 then raise exception 'invalid_invoices';end if;
 if (select count(distinct x->>'order_id') from jsonb_array_elements(p_data) x)<>jsonb_array_length(p_data) then raise exception 'duplicate_invoice';end if;
 for j in select value from jsonb_array_elements(p_data) order by value->>'order_id' loop
  oid:=(j->>'order_id')::uuid;v_amount:=(j->>'amount')::numeric;
  if v_amount is null or v_amount<0 or v_amount>9999999999.99 or round(v_amount,2)<>v_amount then raise exception 'invalid_amount';end if;
  select * into o from now.orders where id=oid for update;
  if not found or o.service_area_id is distinct from s.service_area_id or o.payment_status<>'paid' or o.status not in ('confirmed','preparing','out_for_delivery') then raise exception 'order_not_ready';end if;
  
  if exists(select 1 from public.dp_invoices where order_id=oid) or exists(select 1 from public.fleet_order_ops where order_id=oid and stage<>'new') then raise exception 'order_already_accounted';end if;
  select tr.* into t from now.operations_trip_orders l join now.operations_trips tr on tr.id=l.trip_id where l.order_id=oid for update of tr;
  if found then
   if t.service_area_id is distinct from s.service_area_id or t.account_saved or t.state not in ('waiting','collecting','handoff','received') then raise exception 'order_already_accounted';end if;
   select value into v_line from jsonb_array_elements(coalesce(t.account_draft->'invoices','[]'::jsonb)) where value->>'order_id'=oid::text limit 1;
   if nullif(v_line->>'amount','') is not null then
    if (v_line->>'amount')::numeric is distinct from v_amount then raise exception 'order_already_accounted';end if;
   else perform now.record_confirmed_invoice(p_actor,oid,v_amount);end if;
   continue;
  end if;
  select * into w from now.operations_work where order_id=oid for update;
  if not found then raise exception 'order_not_ready';end if;
  if o.status='out_for_delivery' then
   if w.stage<>'out_for_delivery' or w.pickup_name is not null or w.pickup_phone is not null or w.driver_phone is not null or w.departed_at is not null or w.local_rider_phone is not null or w.batch_code is not null then raise exception 'order_not_ready';end if;
  elsif w.stage not in ('restaurant_confirmed','accepted','dispatch_requested') then raise exception 'order_not_ready';end if;
  select amount into v_existing from now.pending_order_invoices where order_id=oid for update;
  if found then
   if v_existing is distinct from v_amount then raise exception 'order_already_accounted';end if;
   continue;
  end if;
  insert into now.pending_order_invoices(order_id,amount,actor_id) values(oid,v_amount,p_actor);
  insert into now.operations_events(order_id,actor_id,action,detail) values(oid,p_actor,'invoice_draft_recorded',jsonb_build_object('amount',v_amount,'source','independent_accounts'));
 end loop;
end;$fn$;
revoke all on function now.save_unassigned_invoice_drafts(uuid,jsonb) from public,anon,authenticated;
grant execute on function now.save_unassigned_invoice_drafts(uuid,jsonb) to service_role;
commit;