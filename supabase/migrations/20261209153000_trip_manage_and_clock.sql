begin;
alter table now.operations_trips add column stage_started_at timestamptz;
update now.operations_trips t set stage_started_at=coalesce((select max(e.created_at) from now.operations_trip_events e where e.trip_id=t.id and e.action=case t.state when 'waiting' then 'create' when 'collecting' then 'assign' when 'handoff' then 'handoff' when 'received' then 'receive' when 'completed' then 'deliver' else 'move_out' end),t.handed_at,t.created_at);
alter table now.operations_trips alter column stage_started_at set default now(),alter column stage_started_at set not null;
create function now.trip_stage_clock() returns trigger language plpgsql set search_path='' as $fn$
begin if new.state is distinct from old.state then new.stage_started_at=now();end if;return new;end;$fn$;
create trigger trip_stage_clock before update of state on now.operations_trips for each row execute function now.trip_stage_clock();
create function now.trip_manage(p_actor uuid,p_source uuid,p_action text,p_data jsonb) returns uuid language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype;t now.operations_trips%rowtype;dst now.operations_trips%rowtype;ids uuid[];oid uuid;o now.orders%rowtype;w now.operations_work%rowtype;target uuid;v_date date;v_phone text;v_name text;old_phone text;old_name text;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));
 select * into t from now.operations_trips where id=p_source and service_area_id=s.service_area_id for update;
 if not found or t.state not in ('waiting','collecting') or t.account_saved then raise exception 'trip_not_open';end if;
 if exists(select 1 from public.dp_trips where id=t.id) then raise exception 'account_requires_review';end if;
 if p_action='replace' then
  if t.state<>'collecting' or p_data->>'physical_confirmed' is distinct from 'true' or p_data->>'no_outstanding_cost' is distinct from 'true' then raise exception 'confirm_replacement';end if;
  select array_agg(order_id order by order_id) into ids from now.operations_trip_orders where trip_id=t.id;
 elsif p_action in ('move','return') then
  if jsonb_typeof(p_data->'orders') is distinct from 'array' then raise exception 'invalid_orders';end if;
  select array_agg(distinct x::uuid order by x::uuid) into ids from jsonb_array_elements_text(p_data->'orders') x;
 else raise exception 'invalid_action';end if;
 if coalesce(cardinality(ids),0) not between 1 and 30 then raise exception 'invalid_orders';end if;
 if t.state='collecting' and p_data->>'physical_confirmed' is distinct from 'true' then raise exception 'confirm_physical_handoff';end if;
 for oid in select unnest(ids) loop
  if not exists(select 1 from now.operations_trip_orders where trip_id=t.id and order_id=oid) then raise exception 'order_not_in_trip';end if;
  select * into o from now.orders where id=oid for update;
  if not found or o.service_area_id is distinct from s.service_area_id or o.status<>'preparing' or o.payment_status<>'paid' then raise exception 'order_not_ready';end if;
  select * into w from now.operations_work where order_id=oid for update;
  if not found or w.stage not in ('dispatch_requested','rider_assigned','picked_up') or exists(select 1 from public.dp_invoices where order_id=oid) or exists(select 1 from public.fleet_order_ops where order_id=oid and stage<>'new') then raise exception 'order_not_ready';end if;
  if p_action='return' and (w.stage='picked_up' or p_data->>'not_picked_up' is distinct from 'true') then raise exception 'order_already_picked_up';end if;
 end loop;
 if p_action in ('return','move') and t.state='collecting' and cardinality(ids)=(select count(*) from now.operations_trip_orders where trip_id=t.id) and p_data->>'no_outstanding_cost' is distinct from 'true' then raise exception 'confirm_no_cost';end if;
 if p_action='move' then
  target:=(p_data->>'target')::uuid;if target is null or target=t.id then raise exception 'invalid_trip';end if;
  if p_data->>'new'='true' then
   v_date:=(now() at time zone 'Africa/Cairo')::date;
   insert into public.dp_days(partner_id,business_date) values(t.partner_id,v_date) on conflict do nothing;
   perform 1 from public.dp_days where partner_id=t.partner_id and business_date=v_date and closed_at is null for update;
   if not found then raise exception 'day_closed';end if;
   insert into now.operations_trips(id,service_area_id,partner_id,business_date,controller_id) values(target,s.service_area_id,t.partner_id,v_date,p_actor);
  else
   select * into dst from now.operations_trips where id=target and service_area_id=s.service_area_id for update;
   if not found or dst.state not in ('waiting','collecting') then raise exception 'trip_not_open';end if;
  end if;
  perform now.trip_operation(p_actor,'move',target,jsonb_build_object('orders',to_jsonb(ids),'physical_confirmed',p_data->>'physical_confirmed'='true'));
  return target;
 elsif p_action='return' then
  delete from now.operations_trip_orders where trip_id=t.id and order_id=any(ids);
  update now.operations_work set stage='restaurant_confirmed',controller_id=null,batch_code=null,pickup_name=null,pickup_phone=null,updated_at=now() where order_id=any(ids);
  if not exists(select 1 from now.operations_trip_orders where trip_id=t.id) then update now.operations_trips set state='cancelled',updated_at=now() where id=t.id;end if;
 else
  v_phone:=regexp_replace(coalesce(p_data->>'phone',''),'[^0-9]','','g');if length(v_phone)=12 and left(v_phone,2)='20' then v_phone:=substr(v_phone,2);end if;
  v_name:=btrim(coalesce(p_data->>'name',''));if v_phone !~ '^01[0-9]{9}$' or length(v_name) not between 2 and 100 or v_phone=t.pickup_phone then raise exception 'invalid_rider';end if;
  old_phone:=t.pickup_phone;old_name:=t.pickup_name;
  select name into v_name from public.dp_riders where partner_id=t.partner_id and phone=v_phone;
  if not found then v_name:=btrim(p_data->>'name');end if;
  update now.operations_trips set pickup_name=v_name,pickup_phone=v_phone,stage_started_at=now(),updated_at=now() where id=t.id;
  update now.operations_work set pickup_name=v_name,pickup_phone=v_phone,controller_id=p_actor,updated_at=now() where order_id=any(ids);
 end if;
 insert into now.operations_trip_events(trip_id,actor_id,action,detail) values(t.id,p_actor,p_action,jsonb_build_object('orders',to_jsonb(ids),'old_phone',old_phone,'old_name',old_name,'new_phone',v_phone,'new_name',v_name));
 insert into now.operations_events(order_id,actor_id,action,detail) select unnest(ids),p_actor,'trip_'||p_action,jsonb_build_object('trip_id',t.id);
 return t.id;
end;$fn$;
revoke all on function now.trip_manage(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function now.trip_manage(uuid,uuid,text,jsonb) to service_role;
commit;