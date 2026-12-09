begin;
alter table now.operations_trips add column draft_revision bigint not null default 0;
-- Keep provisional invoices attached to the correct order when open trips change.
create function now.sync_trip_invoice_draft() returns trigger language plpgsql security invoker set search_path='' as $fn$
declare src now.operations_trips%rowtype; dst now.operations_trips%rowtype; line jsonb; remaining jsonb; destination_lines jsonb; src_id uuid; dst_id uuid; oid uuid;
begin
 if tg_op='UPDATE' and old.trip_id=new.trip_id then return new;end if;
 if tg_op<>'INSERT' then src_id:=old.trip_id;oid:=old.order_id;end if;
 if tg_op<>'DELETE' then dst_id:=new.trip_id;oid:=new.order_id;end if;
 if src_id is not null then
  select * into src from now.operations_trips where id=src_id for update;
  if src.account_draft is not null then
   select value into line from jsonb_array_elements(src.account_draft->'invoices') where value->>'order_id'=oid::text limit 1;
   if tg_op='DELETE' and nullif(line->>'amount','') is not null then raise exception 'draft_invoice_on_return';end if;
   select coalesce(jsonb_agg(value),'[]'::jsonb) into remaining from jsonb_array_elements(src.account_draft->'invoices') where value->>'order_id' is distinct from oid::text;
   if not exists(select 1 from now.operations_trip_orders where trip_id=src.id) and (jsonb_array_length(remaining)>0 or coalesce(nullif(src.account_draft->>'bus','')::numeric,0)<>0 or coalesce(nullif(src.account_draft->>'delivery','')::numeric,0)<>0 or coalesce(nullif(src.account_draft->>'advance','')::numeric,0)<>0) then raise exception 'draft_costs_on_empty_trip';end if;
   update now.operations_trips set account_draft=case when not exists(select 1 from now.operations_trip_orders where trip_id=src.id) then null else jsonb_set(src.account_draft,'{invoices}',remaining) end,draft_revision=draft_revision+1 where id=src.id;
  else update now.operations_trips set draft_revision=draft_revision+1 where id=src.id;end if;
 end if;
 if dst_id is not null then
  select * into dst from now.operations_trips where id=dst_id for update;
  if dst.account_draft is not null or line is not null then
   if dst.account_draft is not null then destination_lines:=dst.account_draft->'invoices';else
    select coalesce(jsonb_agg(jsonb_build_object('order_id',x.order_id,'amount','') order by x.added_at),'[]'::jsonb) into destination_lines from now.operations_trip_orders x where x.trip_id=dst.id and x.order_id<>oid;
   end if;
   destination_lines:=destination_lines||jsonb_build_array(coalesce(line,jsonb_build_object('order_id',oid,'amount','')));
   if jsonb_array_length(destination_lines)>30 then raise exception 'too_many_invoices';end if;
   update now.operations_trips set account_draft=jsonb_set(coalesce(dst.account_draft,jsonb_build_object('bus','','delivery','','advance','0','invoices','[]'::jsonb)),'{invoices}',destination_lines),draft_revision=draft_revision+1 where id=dst.id;
  else update now.operations_trips set draft_revision=draft_revision+1 where id=dst.id;end if;
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end;$fn$;
revoke all on function now.sync_trip_invoice_draft() from public,anon,authenticated;
grant execute on function now.sync_trip_invoice_draft() to service_role;
create trigger sync_trip_invoice_draft after insert or update of trip_id or delete on now.operations_trip_orders for each row execute function now.sync_trip_invoice_draft();
create or replace function now.trip_save_draft(p_actor uuid,p_trip uuid,p_data jsonb) returns void language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype;t now.operations_trips%rowtype;j jsonb;k text;v text;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));
 select * into t from now.operations_trips where id=p_trip and service_area_id=s.service_area_id for update;
 if not found or t.state not in ('waiting','collecting','handoff','received','completed') or t.account_saved then raise exception 'draft_not_available';end if;
 if (t.account_draft is not null or p_data ? 'draft_revision') and t.draft_revision is distinct from (p_data->>'draft_revision')::bigint then raise exception 'account_changed';end if;
 perform 1 from public.dp_days where partner_id=t.partner_id and business_date=t.business_date and closed_at is null for update;
 if not found then raise exception 'day_closed';end if;
 if jsonb_typeof(p_data->'invoices') is distinct from 'array' or jsonb_array_length(p_data->'invoices') not between 1 and 30 or length(p_data::text)>18000 then raise exception 'invalid_draft';end if;
 foreach k in array array['bus','delivery','advance'] loop
  v:=coalesce(p_data->>k,'');if v<>'' and v !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then raise exception 'invalid_amount';end if;
 end loop;
 for j in select value from jsonb_array_elements(p_data->'invoices') loop
  if nullif(j->>'order_id','') is not null and not exists(select 1 from now.operations_trip_orders where trip_id=t.id and order_id=(j->>'order_id')::uuid) then raise exception 'foreign_invoice';end if;
  v:=coalesce(j->>'amount','');if v<>'' and v !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then raise exception 'invalid_amount';end if;
  if coalesce(length(j->>'manual_store'),0)>120 or coalesce(length(j->>'receipt_ref'),0)>100 then raise exception 'invalid_draft';end if;
 end loop;
 if exists(select 1 from now.operations_trip_orders x where x.trip_id=t.id and not exists(select 1 from jsonb_array_elements(p_data->'invoices') draft_line where draft_line->>'order_id'=x.order_id::text)) then raise exception 'missing_invoice';end if;
 if (select count(*) from jsonb_array_elements(p_data->'invoices') x where nullif(x->>'order_id','') is not null)<>(select count(distinct x->>'order_id') from jsonb_array_elements(p_data->'invoices') x where nullif(x->>'order_id','') is not null) then raise exception 'duplicate_invoice';end if;
 if exists(select 1 from jsonb_array_elements(p_data->'invoices') x where nullif(x->>'id','') is not null) then raise exception 'invalid_draft';end if;
 update now.operations_trips set account_draft=p_data-'draft_revision',draft_revision=draft_revision+1,updated_at=now() where id=t.id;
 insert into now.operations_trip_events(trip_id,actor_id,action,detail) values(t.id,p_actor,'account_draft',jsonb_build_object('before',t.account_draft,'after',p_data-'draft_revision'));
end;$fn$;

create or replace function now.trip_operation(p_actor uuid,p_action text,p_trip uuid,p_data jsonb default '{}'::jsonb) returns uuid language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype; t now.operations_trips%rowtype; src now.operations_trips%rowtype; o now.orders%rowtype; w now.operations_work%rowtype; v_id uuid; oid uuid; ids uuid[]; v_partner uuid; v_phone text; v_name text; v_local uuid; v_date date; v_stage text; v_bus numeric; v_delivery numeric; v_advance numeric; inv jsonb; oldinv jsonb; n integer; it jsonb; v_ref text; v_inv_id uuid; v_revision bigint;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role in ('zone_operations_controller','zone_delivery_rider') for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 -- Serialize zone edits, plus day-level locks for financial close.
 perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));
 if p_action='create' then
  if s.role<>'zone_operations_controller' then raise exception 'access_denied';end if;
  v_partner:=(p_data->>'partner_id')::uuid;v_date:=(now() at time zone 'Africa/Cairo')::date;
  insert into public.dp_days(partner_id,business_date) values(v_partner,v_date) on conflict do nothing;
  perform 1 from public.dp_days where partner_id=v_partner and business_date=v_date and closed_at is null for update;
  if not found then raise exception 'day_closed';end if;
  insert into now.operations_trips(id,service_area_id,partner_id,business_date,controller_id) values(p_trip,s.service_area_id,v_partner,v_date,p_actor) returning * into t;
 else
  select * into t from now.operations_trips where id=p_trip and service_area_id=s.service_area_id for update;
  if not found then raise exception 'trip_not_found' using errcode='42501';end if;
 end if;
 if s.role='zone_delivery_rider' then
  if t.local_rider_id is distinct from p_actor or p_action not in ('receive','deliver','issue') then raise exception 'access_denied' using errcode='42501';end if;
 elsif p_action in ('receive','deliver') and t.local_rider_id is not null then raise exception 'rider_responsible';end if;
 if p_action in ('create','add','move') then
  if s.role<>'zone_operations_controller' or t.state not in ('waiting','collecting') then raise exception 'trip_not_open';end if;
  select array_agg(distinct x::uuid order by x::uuid) into ids from jsonb_array_elements_text(p_data->'orders') x;
  if coalesce(cardinality(ids),0) not between 1 and 30 then raise exception 'invalid_orders';end if;
  if (select count(*) from now.operations_trip_orders where trip_id=t.id)+cardinality(ids)>30 then raise exception 'too_many_orders';end if;
  for oid in select unnest(ids) loop
   select * into o from now.orders where id=oid for update;
   if not found or o.service_area_id is distinct from s.service_area_id or o.status<>'preparing' or o.payment_status<>'paid' then raise exception 'order_not_ready';end if;
   select * into w from now.operations_work where order_id=oid for update;
   if not found or w.stage not in ('restaurant_confirmed','accepted','dispatch_requested','rider_assigned','picked_up') then raise exception 'order_not_ready';end if;
   if exists(select 1 from public.fleet_order_ops where order_id=oid and stage<>'new') or exists(select 1 from public.dp_invoices where order_id=oid) then raise exception 'order_already_managed';end if;
   if p_action='move' then
    select tr.* into src from now.operations_trip_orders x join now.operations_trips tr on tr.id=x.trip_id where x.order_id=oid for update of tr;
    if not found or src.id=t.id or src.service_area_id<>s.service_area_id or src.state not in ('waiting','collecting') then raise exception 'move_not_allowed';end if;
    if (w.stage='picked_up' or src.state='collecting') and coalesce(p_data->>'physical_confirmed','')<>'true' then raise exception 'confirm_physical_handoff';end if;
    if src.state='collecting' and exists(select 1 from jsonb_array_elements(coalesce(src.account_draft->'invoices','[]'::jsonb)) j where j->>'order_id'=oid::text and nullif(j->>'amount','') is not null and (j->>'amount')::numeric>0) and p_data->>'no_outstanding_cost' is distinct from 'true' then raise exception 'confirm_invoice_transfer';end if;
    if src.state='collecting' and not exists(select 1 from now.operations_trip_orders l where l.trip_id=src.id and not (l.order_id=any(ids))) and p_data->>'no_outstanding_cost' is distinct from 'true' then raise exception 'confirm_no_cost';end if;
    update now.operations_trip_orders set trip_id=t.id where order_id=oid;
    insert into now.operations_trip_events(trip_id,actor_id,action,detail) values(src.id,p_actor,'move_out',jsonb_build_object('order_id',oid,'to',t.id));
    if not exists(select 1 from now.operations_trip_orders where trip_id=src.id) then update now.operations_trips set state='cancelled',updated_at=now() where id=src.id;end if;
   else
    if w.stage not in ('restaurant_confirmed','accepted','dispatch_requested') or exists(select 1 from now.operations_trip_orders where order_id=oid) then raise exception 'order_already_assigned';end if;
    insert into now.operations_trip_orders(order_id,trip_id) values(oid,t.id);
   end if;
   update now.operations_work set stage=case when t.state='waiting' then 'dispatch_requested' else 'rider_assigned' end,controller_id=p_actor,batch_code=t.id::text,pickup_name=t.pickup_name,pickup_phone=t.pickup_phone,updated_at=now() where order_id=oid;
   insert into now.operations_events(order_id,actor_id,action,detail) values(oid,p_actor,'trip_'||p_action,jsonb_build_object('trip_id',t.id));
  end loop;
 elsif p_action='assign' then
  if s.role<>'zone_operations_controller' or t.state<>'waiting' then raise exception 'trip_not_waiting';end if;
  v_phone:=regexp_replace(coalesce(p_data->>'phone',''),'[^0-9]','','g');if length(v_phone)=12 and left(v_phone,2)='20' then v_phone:=substr(v_phone,2);end if;
  v_name:=btrim(coalesce(p_data->>'name',''));
  if v_phone !~ '^01[0-9]{9}$' or length(v_name) not between 2 and 100 then raise exception 'invalid_rider';end if;
  select name into v_name from public.dp_riders where partner_id=t.partner_id and phone=v_phone;
  if not found then v_name:=btrim(p_data->>'name');end if;
  update now.operations_trips set pickup_name=v_name,pickup_phone=v_phone,state='collecting' where id=t.id;
  update now.operations_work set stage='rider_assigned',pickup_name=v_name,pickup_phone=v_phone,updated_at=now() where order_id in(select order_id from now.operations_trip_orders where trip_id=t.id);
 elsif p_action='handoff' then
  if s.role<>'zone_operations_controller' or t.state<>'collecting' then raise exception 'trip_not_collecting';end if;
  v_phone:=regexp_replace(coalesce(p_data->>'driver_phone',''),'[^0-9]','','g');if length(v_phone)=12 and left(v_phone,2)='20' then v_phone:=substr(v_phone,2);end if;
  if v_phone !~ '^01[0-9]{9}$' then raise exception 'invalid_driver';end if;
  v_local:=nullif(p_data->>'local_rider_id','')::uuid;
  if v_local is not null and not exists(select 1 from now.operations_staff where user_id=v_local and role='zone_delivery_rider' and is_active and archived_at is null and service_area_id=s.service_area_id) then raise exception 'invalid_local_rider';end if;
  if not exists(select 1 from now.operations_trip_orders where trip_id=t.id) then raise exception 'empty_trip';end if;
  if exists(select 1 from now.operations_trip_orders x join now.orders ord on ord.id=x.order_id where x.trip_id=t.id and (ord.status<>'preparing' or ord.payment_status<>'paid' or exists(select 1 from public.fleet_order_ops f where f.order_id=ord.id and f.stage<>'new'))) then raise exception 'order_not_ready';end if;
  update now.operations_trips set state='handoff',driver_phone=v_phone,local_rider_id=v_local,handed_at=now() where id=t.id;
  update now.operations_work set stage='local_rider_notified',driver_phone=v_phone,departed_at=now(),updated_at=now() where order_id in(select order_id from now.operations_trip_orders where trip_id=t.id);
 elsif p_action='receive' then
  if t.state<>'handoff' then raise exception 'trip_not_handed';end if;
  for oid in select order_id from now.operations_trip_orders where trip_id=t.id order by order_id loop
   select * into o from now.orders where id=oid for update;
   if o.status='cancelled' then continue;end if;
   if o.status<>'preparing' or o.payment_status<>'paid' or exists(select 1 from public.fleet_order_ops f where f.order_id=oid and f.stage<>'new') then raise exception 'order_not_ready';end if;
   update now.orders set status='out_for_delivery',out_for_delivery_at=coalesce(out_for_delivery_at,now()) where id=oid;
   update now.operations_work set stage='out_for_delivery',updated_at=now() where order_id=oid;
   insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference) values(oid,'preparing','out_for_delivery','Zone rider received trip','admin',p_actor,'zone_trip');
  end loop;
  update now.operations_trips set state='received' where id=t.id;
 elsif p_action='deliver' then
  if t.state<>'received' then raise exception 'trip_not_received';end if;
  oid:=(p_data->>'order_id')::uuid;
  if not exists(select 1 from now.operations_trip_orders where trip_id=t.id and order_id=oid) then raise exception 'order_not_in_trip';end if;
  select * into o from now.orders where id=oid for update;
  if o.status<>'out_for_delivery' or o.payment_status<>'paid' or exists(select 1 from public.fleet_order_ops f where f.order_id=oid and f.stage<>'new') then raise exception 'order_not_ready';end if;
  update now.orders set status='delivered',delivered_at=coalesce(delivered_at,now()) where id=oid;
  update now.operations_work set stage='delivered',updated_at=now() where order_id=oid;
  insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference) values(oid,'out_for_delivery','delivered','Zone rider confirmed delivery','admin',p_actor,'zone_trip');
  if not exists(select 1 from now.operations_trip_orders x join now.orders ord on ord.id=x.order_id where x.trip_id=t.id and ord.status not in ('cancelled','delivered')) then update now.operations_trips set state='completed' where id=t.id;end if;
 elsif p_action='account' then
  if s.role<>'zone_operations_controller' or t.state not in ('handoff','received','completed') then raise exception 'account_not_ready';end if;
  perform 1 from public.dp_days where partner_id=t.partner_id and business_date=t.business_date and closed_at is null for update;
  if not found then raise exception 'day_closed';end if;
  if not t.account_saved and (t.account_draft is not null or p_data ? 'draft_revision') and t.draft_revision is distinct from (p_data->>'draft_revision')::bigint then raise exception 'account_changed';end if;
  inv:=p_data->'invoices';if inv is null or jsonb_typeof(inv)<>'array' or jsonb_array_length(inv) not between 1 and 30 then raise exception 'invalid_invoices';end if;
  if exists(select 1 from now.operations_trip_orders x where x.trip_id=t.id and not exists(select 1 from jsonb_array_elements(inv) j where j->>'order_id'=x.order_id::text)) then raise exception 'missing_invoice';end if;
  if exists(select 1 from jsonb_array_elements(inv) j where nullif(j->>'order_id','') is not null and not exists(select 1 from now.operations_trip_orders x where x.trip_id=t.id and x.order_id=(j->>'order_id')::uuid)) then raise exception 'foreign_invoice';end if;
  if exists(select 1 from jsonb_array_elements(inv) j where nullif(j->>'order_id','') is null and nullif(j->>'id','') is null and (coalesce(length(btrim(j->>'manual_store')),0) not between 1 and 120 or coalesce(length(btrim(j->>'receipt_ref')),0) not between 1 and 100)) then raise exception 'manual_reference_required';end if;
  v_bus:=(p_data->>'bus')::numeric;v_delivery:=(p_data->>'delivery')::numeric;v_advance:=(p_data->>'advance')::numeric;
  if v_bus is null or v_delivery is null or v_advance is null or v_bus not between 0 and 9999999999.99 or v_delivery not between 0 and 9999999999.99 then raise exception 'invalid_amount';end if;
  if (select count(*) from jsonb_array_elements(inv) j where nullif(j->>'order_id','') is not null)<>(select count(distinct j->>'order_id') from jsonb_array_elements(inv) j where nullif(j->>'order_id','') is not null) then raise exception 'duplicate_invoice';end if;
  if exists(select 1 from jsonb_array_elements(inv) j where nullif(j->>'id','') is not null and not exists(select 1 from public.dp_invoices i where i.id=(j->>'id')::uuid and i.trip_id=t.id and i.order_id is not distinct from nullif(j->>'order_id','')::uuid)) then raise exception 'invalid_existing_invoice';end if;
  select revision into v_revision from public.dp_trips where id=t.id for update;
  if not found then
   if t.account_saved then raise exception 'account_inconsistent';end if;
   perform public.dp_record_trip_v2(t.id,t.partner_id,t.business_date,t.pickup_name,t.pickup_phone,v_bus,v_delivery,inv,p_actor,v_advance);
  else
   if v_revision is distinct from (p_data->>'revision')::bigint then raise exception 'account_changed';end if;
   select jsonb_agg(jsonb_build_object('id',i.id,'amount',(j->>'amount')::numeric)) into oldinv from public.dp_invoices i join jsonb_array_elements(inv) j on j->>'id'=i.id::text where i.trip_id=t.id;
   if (select count(*) from public.dp_invoices where trip_id=t.id)<>coalesce(jsonb_array_length(oldinv),0) then raise exception 'existing_invoice_missing';end if;
   perform public.dp_edit_trip_v2(t.id,t.partner_id,t.business_date,v_revision,t.pickup_name,t.pickup_phone,v_bus,v_delivery,oldinv,'تعديل حساب الرحلة',p_actor,v_advance,coalesce((select jsonb_agg(j) from jsonb_array_elements(inv) j where nullif(j->>'id','') is null),'[]'::jsonb));
  end if;
  update public.dp_trips set service_area_id=t.service_area_id where id=t.id;
  for it in select value from jsonb_array_elements(inv) where nullif(value->>'order_id','') is null and nullif(value->>'id','') is null loop
   v_ref:=t.business_date::text||':'||lower(regexp_replace(btrim(it->>'manual_store'),'\s+',' ','g'))||':'||lower(btrim(it->>'receipt_ref'));
   select id into v_inv_id from public.dp_invoices where trip_id=t.id and order_id is null and manual_store=btrim(it->>'manual_store') and amount=(it->>'amount')::numeric and zone_receipt_key is null and not exists(select 1 from jsonb_array_elements(coalesce(oldinv,'[]'::jsonb)) j where j->>'id'=dp_invoices.id::text) order by id limit 1;
   if v_inv_id is null then raise exception 'manual_invoice_not_found';end if;update public.dp_invoices set zone_receipt_key=v_ref where id=v_inv_id;
  end loop;
  update now.operations_trips set account_saved=true,account_draft=null,draft_revision=draft_revision+1 where id=t.id;
 elsif p_action='issue' then
  oid:=(p_data->>'order_id')::uuid;
  if not exists(select 1 from now.operations_trip_orders where trip_id=t.id and order_id=oid) or coalesce(length(btrim(p_data->>'description')),0) not between 5 and 1000 then raise exception 'invalid_issue';end if;
  insert into now.operations_issues(order_id,opened_by,category,description) values(oid,p_actor,'logistics',btrim(p_data->>'description'));
 else raise exception 'invalid_action';end if;
 update now.operations_trips set updated_at=now() where id=t.id;
 insert into now.operations_trip_events(trip_id,actor_id,action,detail) values(t.id,p_actor,p_action,case when p_action='account' then jsonb_build_object('revision',(select revision from public.dp_trips where id=t.id)) else p_data end);
 return t.id;
end;$fn$;


commit;