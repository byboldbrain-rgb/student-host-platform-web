-- Draft migration: apply only after staging verification.
begin;
create table public.dp_partners(id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name))>0));
create table public.dp_members(partner_id uuid not null references public.dp_partners, user_id uuid not null references auth.users, primary key(partner_id,user_id));
create table public.dp_riders(id uuid primary key default gen_random_uuid(), partner_id uuid not null references public.dp_partners, name text not null, phone text not null, unique(partner_id,phone),unique(partner_id,id));
create table public.dp_days(partner_id uuid not null references public.dp_partners, business_date date not null, closed_at timestamptz, closed_by uuid references auth.users, primary key(partner_id,business_date));
create table public.dp_trips(id uuid primary key default gen_random_uuid(), partner_id uuid not null, rider_id uuid not null, business_date date not null, bus_fee numeric(12,2) not null check(bus_fee>=0), delivery_fee numeric(12,2) not null check(delivery_fee>=0), created_by uuid not null references auth.users, created_at timestamptz not null default now(), foreign key(partner_id,rider_id) references public.dp_riders(partner_id,id),foreign key(partner_id,business_date) references public.dp_days,unique(id,partner_id));
create table public.dp_invoices(id uuid primary key default gen_random_uuid(), trip_id uuid not null, partner_id uuid not null, order_id uuid not null unique references now.orders(id), amount numeric(12,2) not null check(amount>=0), foreign key(trip_id,partner_id) references public.dp_trips(id,partner_id));
create table public.dp_payments(id uuid primary key default gen_random_uuid(), partner_id uuid not null, business_date date not null, amount numeric(12,2) not null check(amount>0), reference text not null, created_by uuid not null references auth.users, created_at timestamptz default now(),foreign key(partner_id,business_date) references public.dp_days,unique(partner_id,reference));
-- Explicitly deny direct client access until authorization and server actions are verified.
do $$ declare t text; begin foreach t in array array['dp_partners','dp_members','dp_riders','dp_days','dp_trips','dp_invoices','dp_payments'] loop execute format('alter table public.%I enable row level security',t); execute format('revoke all on public.%I from public,anon,authenticated',t); execute format('grant select,insert,update on public.%I to service_role',t); end loop; end $$;

-- Atomic trip write; only trusted backend may execute. No client grants.
create function public.dp_record_trip(p_id uuid,p_partner uuid,p_date date,p_name text,p_phone text,p_bus numeric,p_delivery numeric,p_invoices jsonb,p_actor uuid)
returns uuid language plpgsql security invoker set search_path='' as $
declare v_rider uuid; v_closed timestamptz; v_invoice jsonb;
begin
 if jsonb_typeof(p_invoices) <> 'array' or jsonb_array_length(p_invoices)=0 then raise exception 'At least one invoice required'; end if;
 if p_bus is null or p_delivery is null or p_bus<0 or p_delivery<0 or round(p_bus,2)<>p_bus or round(p_delivery,2)<>p_delivery then raise exception 'Invalid fees'; end if;
 if length(trim(p_name))=0 or p_phone !~ '^[0-9]{11} then raise exception 'Invalid rider'; end if;
 insert into public.dp_days(partner_id,business_date) values(p_partner,p_date) on conflict do nothing;
 select closed_at into v_closed from public.dp_days where partner_id=p_partner and business_date=p_date for update;
 if v_closed is not null then raise exception 'Day closed'; end if;
 insert into public.dp_riders(partner_id,name,phone) values(p_partner,trim(p_name),p_phone) on conflict(partner_id,phone) do update set phone=excluded.phone returning id into v_rider;
 insert into public.dp_trips(id,partner_id,rider_id,business_date,bus_fee,delivery_fee,created_by) values(p_id,p_partner,v_rider,p_date,p_bus,p_delivery,p_actor);
 for v_invoice in select value from jsonb_array_elements(p_invoices) loop
  if (v_invoice->>'amount') is null or (v_invoice->>'amount')::numeric<0 or round((v_invoice->>'amount')::numeric,2)<>(v_invoice->>'amount')::numeric then raise exception 'Invalid invoice'; end if;
  insert into public.dp_invoices(trip_id,partner_id,order_id,amount) values(p_id,p_partner,(v_invoice->>'order_id')::uuid,(v_invoice->>'amount')::numeric);
 end loop;
 return p_id;
end $;
revoke all on function public.dp_record_trip(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.dp_record_trip(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid) to service_role;
create function public.dp_report(p_partner uuid,p_date date) returns jsonb language sql stable security invoker set search_path='' as $
with trips as (
 select t.id,t.rider_id,r.name,r.phone,t.created_at,t.bus_fee,t.delivery_fee,
 coalesce((select sum(i.amount) from public.dp_invoices i where i.trip_id=t.id),0) restaurant,
 coalesce((select jsonb_agg(jsonb_build_object('code',o.order_code,'store',o.store_name_ar_snapshot,'amount',i.amount) order by o.order_code) from public.dp_invoices i join now.orders o on o.id=i.order_id where i.trip_id=t.id),'[]'::jsonb) invoices
 from public.dp_trips t join public.dp_riders r on r.id=t.rider_id where t.partner_id=p_partner and t.business_date=p_date
), riders as (
 select rider_id,name,phone,sum(restaurant) restaurant,sum(bus_fee) bus_fee,sum(delivery_fee) delivery_fee,count(*) trips from trips group by rider_id,name,phone
)
select jsonb_build_object('trips',coalesce((select jsonb_agg(to_jsonb(t) order by created_at) from trips t),'[]'::jsonb),'riders',coalesce((select jsonb_agg(to_jsonb(r) order by name) from riders r),'[]'::jsonb),'restaurant',coalesce((select sum(restaurant) from trips),0),'bus_fee',coalesce((select sum(bus_fee) from trips),0),'delivery_fee',coalesce((select sum(delivery_fee) from trips),0),'paid',coalesce((select sum(amount) from public.dp_payments where partner_id=p_partner and business_date=p_date),0),'closed_at',(select closed_at from public.dp_days where partner_id=p_partner and business_date=p_date));
$;
revoke all on function public.dp_report(uuid,date) from public,anon,authenticated;
grant execute on function public.dp_report(uuid,date) to service_role;
create index on public.dp_members(user_id);
create index on public.dp_trips(partner_id,business_date);
create index on public.dp_invoices(trip_id);

commit;
