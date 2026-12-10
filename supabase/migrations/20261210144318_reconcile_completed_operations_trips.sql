create table if not exists now.operations_trip_reconciliation_audit (
 id bigint generated always as identity primary key,
 trip_id uuid not null references now.operations_trips(id),
 previous_state text not null,
 reconciled_at timestamptz not null default now(),
 source text not null,
 order_count integer not null
);
alter table now.operations_trip_reconciliation_audit enable row level security;
revoke all on now.operations_trip_reconciliation_audit from public, anon, authenticated;
create or replace function now.reconcile_delivered_operations_trips(p_trip uuid default null, p_source text default 'scheduled')
returns integer language plpgsql set search_path to '' as $$
declare v_count integer;
begin
 with eligible as materialized (
  select t.id,t.state from now.operations_trips t
  where (p_trip is null or t.id=p_trip)
   and t.state in ('waiting','collecting','handoff','received')
   and exists(select 1 from now.operations_trip_orders x where x.trip_id=t.id)
   and not exists(select 1 from now.operations_trip_orders x left join now.orders o on o.id=x.order_id where x.trip_id=t.id and (o.status is distinct from 'delivered' or o.payment_status is distinct from 'paid'))
  for update of t skip locked
 ), changed as (
  update now.operations_trips t set state='completed',updated_at=now()
  from eligible e where t.id=e.id and t.state=e.state
  and exists(select 1 from now.operations_trip_orders x where x.trip_id=t.id)
  and not exists(select 1 from now.operations_trip_orders x left join now.orders o on o.id=x.order_id where x.trip_id=t.id and (o.status is distinct from 'delivered' or o.payment_status is distinct from 'paid'))
  returning t.id,e.state
 )
 insert into now.operations_trip_reconciliation_audit(trip_id,previous_state,source,order_count)
 select c.id,c.state,p_source,(select count(*) from now.operations_trip_orders x where x.trip_id=c.id) from changed c;
 get diagnostics v_count = row_count;
 return v_count;
end; $$;
revoke all on function now.reconcile_delivered_operations_trips(uuid,text) from public,anon,authenticated,service_role;
create or replace function now.sync_operations_order_state_trigger()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_trip uuid;
begin
 perform now.sync_operations_order_state(new.id);
 if new.status='delivered' and new.payment_status='paid' and (old.status is distinct from new.status or old.payment_status is distinct from new.payment_status) then
  select x.trip_id into v_trip from now.operations_trip_orders x where x.order_id=new.id;
  if v_trip is not null then
   perform now.reconcile_delivered_operations_trips(v_trip,'order_update');
  end if;
 end if;
 return new;
end; $$;
revoke all on function now.sync_operations_order_state_trigger() from public,anon,authenticated,service_role;
select now.reconcile_delivered_operations_trips(null,'initial_repair');
select cron.schedule('now_reconcile_delivered_trips','* * * * *',$job$select now.reconcile_delivered_operations_trips(null,'scheduled');$job$);
