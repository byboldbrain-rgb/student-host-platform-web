begin;
create table now.zone_push_subscriptions(
 endpoint text primary key check(length(endpoint)<=2048),
 user_id uuid not null references auth.users(id) on delete cascade,
 p256dh text not null,auth text not null,
 updated_at timestamptz not null default now()
);
create index zone_push_subscriptions_user_idx on now.zone_push_subscriptions(user_id);
alter table now.zone_push_subscriptions enable row level security;
revoke all on now.zone_push_subscriptions from public,anon,authenticated;
grant select,insert,update,delete on now.zone_push_subscriptions to service_role;
create table now.zone_push_events(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null unique references now.orders(id),
 created_at timestamptz not null default now(),
 claimed_at timestamptz,
 sent_count integer,
 failed_count integer
);
alter table now.zone_push_events enable row level security;
revoke all on now.zone_push_events from public,anon,authenticated;
grant select,insert,update on now.zone_push_events to service_role;
create function now.queue_zone_order_push() returns trigger language plpgsql security invoker set search_path='' as $fn$
declare event_id uuid;
begin
 if new.stage<>'restaurant_confirmed' then return new;end if;
 if tg_op='UPDATE' and old.stage=new.stage then return new;end if;
 if not exists(select 1 from now.orders o join now.operations_staff s on s.service_area_id=o.service_area_id join now.zone_push_subscriptions p on p.user_id=s.user_id where o.id=new.order_id and o.payment_status='paid' and o.status='preparing' and s.role='zone_operations_controller' and s.is_active and s.archived_at is null) then return new;end if;
 insert into now.zone_push_events(order_id) values(new.order_id) on conflict(order_id) do nothing returning id into event_id;
 if event_id is not null then
  perform net.http_post(url:='https://www.navienty.com/api/operations/zone-push',body:=jsonb_build_object('event_id',event_id),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=10000);
 end if;
 return new;
exception when others then
 raise warning 'zone push enqueue failed (SQLSTATE %)',sqlstate;
 return new;
end;$fn$;
revoke all on function now.queue_zone_order_push() from public,anon,authenticated;
grant execute on function now.queue_zone_order_push() to service_role;
create trigger queue_zone_order_push after insert or update of stage on now.operations_work for each row execute function now.queue_zone_order_push();
commit;