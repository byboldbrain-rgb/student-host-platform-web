begin;
create function now.trip_split(p_actor uuid,p_source uuid,p_new uuid,p_order uuid,p_physical boolean) returns uuid
language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype; t now.operations_trips%rowtype; v_date date;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));
 select * into t from now.operations_trips where id=p_source and service_area_id=s.service_area_id for update;
 if not found or t.state not in ('waiting','collecting') then raise exception 'trip_not_open';end if;
 if not exists(select 1 from now.operations_trip_orders where trip_id=p_source and order_id=p_order) then raise exception 'order_not_in_trip';end if;
 if p_new is null or p_new=p_source then raise exception 'invalid_trip';end if;
 v_date:=(now() at time zone 'Africa/Cairo')::date;
 insert into public.dp_days(partner_id,business_date) values(t.partner_id,v_date) on conflict do nothing;
 perform 1 from public.dp_days where partner_id=t.partner_id and business_date=v_date and closed_at is null for update;
 if not found then raise exception 'day_closed';end if;
 insert into now.operations_trips(id,service_area_id,partner_id,business_date,controller_id) values(p_new,s.service_area_id,t.partner_id,v_date,p_actor);
 perform now.trip_operation(p_actor,'move',p_new,jsonb_build_object('orders',jsonb_build_array(p_order),'physical_confirmed',coalesce(p_physical,false)));
 insert into now.operations_trip_events(trip_id,actor_id,action,detail) values(p_new,p_actor,'split_from',jsonb_build_object('source',p_source,'order_id',p_order));
 return p_new;
end;$fn$;
revoke all on function now.trip_split(uuid,uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function now.trip_split(uuid,uuid,uuid,uuid,boolean) to service_role;
commit;