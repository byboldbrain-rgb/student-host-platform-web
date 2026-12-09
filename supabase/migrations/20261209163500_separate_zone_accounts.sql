begin;
-- One transaction for the fixed form: create/add orders, optional rider assignment and invoice draft.
create function now.trip_save_zone_form(p_actor uuid,p_trip uuid,p_data jsonb) returns uuid
language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype;t now.operations_trips%rowtype;ids uuid[];new_ids uuid[];v_data jsonb;v_lines jsonb;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));
 if jsonb_typeof(p_data->'invoices') is distinct from 'array' or jsonb_array_length(p_data->'invoices') not between 1 and 30 then raise exception 'invalid_invoices';end if;
 select array_agg(distinct (j->>'order_id')::uuid order by (j->>'order_id')::uuid) into ids from jsonb_array_elements(p_data->'invoices') j where nullif(j->>'order_id','') is not null;
 if coalesce(cardinality(ids),0)<1 then raise exception 'missing_invoice';end if;
 if (select count(*) from jsonb_array_elements(p_data->'invoices') j where nullif(j->>'order_id','') is not null)<>cardinality(ids) then raise exception 'duplicate_invoice';end if;
 if p_data->>'new'='true' then
  perform now.trip_operation(p_actor,'create',p_trip,jsonb_build_object('partner_id',p_data->>'partner_id','orders',to_jsonb(ids)));
 else
  select * into t from now.operations_trips where id=p_trip and service_area_id=s.service_area_id for update;
  if not found or t.state not in ('waiting','collecting') or t.account_saved then raise exception 'trip_not_open';end if;
  if t.draft_revision is distinct from (p_data->>'draft_revision')::bigint then raise exception 'account_changed';end if;
  if exists(select 1 from now.operations_trip_orders l where l.trip_id=p_trip and not(l.order_id=any(ids))) then raise exception 'missing_invoice';end if;
  select array_agg(x) into new_ids from unnest(ids) x where not exists(select 1 from now.operations_trip_orders l where l.trip_id=p_trip and l.order_id=x);
  if coalesce(cardinality(new_ids),0)>0 then perform now.trip_operation(p_actor,'add',p_trip,jsonb_build_object('orders',to_jsonb(new_ids)));end if;
 end if;
 select * into t from now.operations_trips where id=p_trip for update;
 -- Preserve an already saved pending invoice if a new row has no amount, or reject a stale conflicting amount.
 if exists(select 1 from jsonb_array_elements(p_data->'invoices') j join lateral (select value from jsonb_array_elements(coalesce(t.account_draft->'invoices','[]'::jsonb)) where value->>'order_id'=j->>'order_id' limit 1) a on true where (p_data->>'new'='true' or (j->>'order_id')::uuid=any(coalesce(new_ids,'{}'::uuid[]))) and nullif(j->>'amount','') is not null and nullif(a.value->>'amount','') is not null and (j->>'amount')::numeric<>(a.value->>'amount')::numeric) then raise exception 'account_changed';end if;
 select jsonb_agg(case when nullif(j->>'order_id','') is not null and (p_data->>'new'='true' or (j->>'order_id')::uuid=any(coalesce(new_ids,'{}'::uuid[]))) and nullif(j->>'amount','') is null and nullif(a.value->>'amount','') is not null then jsonb_set(j,'{amount}',a.value->'amount') else j end order by idx) into v_lines from jsonb_array_elements(p_data->'invoices') with ordinality j(j,idx) left join lateral(select value from jsonb_array_elements(coalesce(t.account_draft->'invoices','[]'::jsonb)) where value->>'order_id'=j->>'order_id' limit 1) a on true;
 v_data:=jsonb_build_object('invoices',v_lines,'bus',p_data->>'bus','delivery',p_data->>'delivery','advance',p_data->>'advance','draft_revision',t.draft_revision,'pickup_name',p_data->>'pickup_name','pickup_phone',p_data->>'pickup_phone');
 perform now.trip_save_account_editor(p_actor,p_trip,v_data);
 return p_trip;
end;$fn$;
revoke all on function now.trip_save_zone_form(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function now.trip_save_zone_form(uuid,uuid,jsonb) to service_role;

create function now.trip_complete_pickup(p_actor uuid,p_trip uuid,p_data jsonb) returns uuid
language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype;t now.operations_trips%rowtype;v_rider uuid;v_count integer;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));
 select * into t from now.operations_trips where id=p_trip and service_area_id=s.service_area_id for update;
 if not found or t.state<>'collecting' then raise exception 'trip_not_collecting';end if;
 select count(*) into v_count from now.operations_staff where role='zone_delivery_rider' and service_area_id=s.service_area_id and is_active and archived_at is null;
 if v_count=0 then raise exception 'no_local_rider';end if;
 v_rider:=nullif(p_data->>'local_rider_id','')::uuid;
 if v_rider is null and v_count=1 then select user_id into v_rider from now.operations_staff where role='zone_delivery_rider' and service_area_id=s.service_area_id and is_active and archived_at is null;end if;
 if v_rider is null then raise exception 'invalid_local_rider';end if;
 perform 1 from now.operations_staff where user_id=v_rider and role='zone_delivery_rider' and service_area_id=s.service_area_id and is_active and archived_at is null for share;
 if not found then raise exception 'invalid_local_rider';end if;
 perform now.trip_operation(p_actor,'handoff',p_trip,jsonb_build_object('driver_phone',p_data->>'driver_phone','local_rider_id',v_rider));
 return p_trip;
end;$fn$;
revoke all on function now.trip_complete_pickup(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function now.trip_complete_pickup(uuid,uuid,jsonb) to service_role;
commit;