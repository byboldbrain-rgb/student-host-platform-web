begin;
alter table now.operations_trips add column account_draft jsonb;
create function now.trip_save_draft(p_actor uuid,p_trip uuid,p_data jsonb) returns void language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype;t now.operations_trips%rowtype;j jsonb;k text;v text;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 select * into t from now.operations_trips where id=p_trip and service_area_id=s.service_area_id for update;
 if not found or t.state not in ('handoff','received','completed') or t.account_saved then raise exception 'draft_not_available';end if;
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
 if exists(select 1 from now.operations_trip_orders x where x.trip_id=t.id and not exists(select 1 from jsonb_array_elements(p_data->'invoices') j where j->>'order_id'=x.order_id::text)) then raise exception 'missing_invoice';end if;
 update now.operations_trips set account_draft=p_data,updated_at=now() where id=t.id;
 insert into now.operations_trip_events(trip_id,actor_id,action) values(t.id,p_actor,'account_draft');
end;$fn$;
revoke all on function now.trip_save_draft(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function now.trip_save_draft(uuid,uuid,jsonb) to service_role;
create function now.guard_trip_staff_assignment() returns trigger language plpgsql set search_path='' as $fn$
begin
 if (new.role is distinct from old.role or new.service_area_id is distinct from old.service_area_id or (new.archived_at is not null and old.archived_at is null)) and exists(select 1 from now.operations_trips t where (t.local_rider_id=old.user_id and t.state in ('handoff','received')) or (t.controller_id=old.user_id and t.state in ('waiting','collecting'))) then raise exception 'operations_staff_has_open_work';end if;
 return new;
end;$fn$;
create trigger guard_trip_staff_assignment before update on now.operations_staff for each row execute function now.guard_trip_staff_assignment();
create or replace function now.guard_trip_invoice() returns trigger language plpgsql set search_path='' as $fn$
begin
 if new.order_id is not null and (exists(select 1 from now.operations_trip_orders x where x.order_id=new.order_id and x.trip_id<>new.trip_id) or (exists(select 1 from now.operations_trips t where t.id=new.trip_id) and not exists(select 1 from now.operations_trip_orders x where x.order_id=new.order_id and x.trip_id=new.trip_id))) then raise exception 'use_trip_accounting';end if;
 return new;
end;$fn$;
commit;