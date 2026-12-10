create table if not exists now.rider_push_events(
 id uuid primary key default gen_random_uuid(),
 trip_id uuid not null references now.operations_trips(id),
 rider_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 claimed_at timestamptz,
 sent_count integer,
 failed_count integer,
 unique(trip_id,rider_id)
);
alter table now.rider_push_events enable row level security;
revoke all on now.rider_push_events from public,anon,authenticated;
grant select,insert,update on now.rider_push_events to service_role;
create or replace function now.queue_rider_trip_push()
returns trigger language plpgsql set search_path to '' as $$
declare v_event uuid;
begin
 if new.state not in ('handoff','received') or new.local_rider_id is null then return new; end if;
 if tg_op='UPDATE' and old.local_rider_id is not distinct from new.local_rider_id and old.state in ('handoff','received') then return new; end if;
 if not exists(select 1 from now.operations_staff s join now.zone_push_subscriptions p on p.user_id=s.user_id where s.user_id=new.local_rider_id and s.role='zone_delivery_rider' and s.service_area_id=new.service_area_id and s.is_active and s.archived_at is null) then return new; end if;
 insert into now.rider_push_events(trip_id,rider_id) values(new.id,new.local_rider_id) on conflict(trip_id,rider_id) do nothing returning id into v_event;
 if v_event is not null then
  perform net.http_post(url:='https://www.navienty.com/api/operations/zone-push',body:=jsonb_build_object('rider_event_id',v_event),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=10000);
 end if;
 return new;
exception when others then
 raise warning 'rider push enqueue failed (SQLSTATE %)',sqlstate;
 return new;
end; $$;
revoke all on function now.queue_rider_trip_push() from public,anon,authenticated;
drop trigger if exists queue_rider_trip_push on now.operations_trips;
create trigger queue_rider_trip_push after insert or update of state,local_rider_id on now.operations_trips for each row execute function now.queue_rider_trip_push();
