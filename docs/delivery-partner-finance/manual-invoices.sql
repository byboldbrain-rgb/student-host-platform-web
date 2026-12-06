-- Additive backwards-compatible migration; existing order IDs remain unique and linked.
begin;
alter table public.dp_invoices alter column order_id drop not null;
alter table public.dp_invoices add column manual_store text;
alter table public.dp_invoices add constraint dp_invoice_source_check check (
 (order_id is not null and manual_store is null) or
 (order_id is null and manual_store is not null and length(trim(manual_store)) between 1 and 120)
);
create or replace function public.dp_record_trip(p_id uuid,p_partner uuid,p_date date,p_name text,p_phone text,p_bus numeric,p_delivery numeric,p_invoices jsonb,p_actor uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_rider uuid; v_closed timestamptz; v_invoice jsonb; v_order uuid; v_store text; v_amount numeric;
begin
 if p_invoices is null or jsonb_typeof(p_invoices) <> 'array' then raise exception 'Invalid invoices'; end if;
 if jsonb_array_length(p_invoices) not between 1 and 30 then raise exception 'Invalid invoice count'; end if;
 if p_bus is null or p_delivery is null or p_bus<0 or p_delivery<0 or round(p_bus,2)<>p_bus or round(p_delivery,2)<>p_delivery then raise exception 'Invalid fees'; end if;
 if length(trim(p_name))=0 or p_phone !~ '^[0-9]{11}$' then raise exception 'Invalid rider'; end if;
 insert into public.dp_days(partner_id,business_date) values(p_partner,p_date) on conflict do nothing;
 select closed_at into v_closed from public.dp_days where partner_id=p_partner and business_date=p_date for update;
 if v_closed is not null then raise exception 'Day closed'; end if;
 insert into public.dp_riders(partner_id,name,phone) values(p_partner,trim(p_name),p_phone) on conflict(partner_id,phone) do update set phone=excluded.phone returning id into v_rider;
 insert into public.dp_trips(id,partner_id,rider_id,business_date,bus_fee,delivery_fee,created_by) values(p_id,p_partner,v_rider,p_date,p_bus,p_delivery,p_actor);
 for v_invoice in select value from jsonb_array_elements(p_invoices) loop
  v_amount:=(v_invoice->>'amount')::numeric;
  v_order:=nullif(v_invoice->>'order_id','')::uuid;
  v_store:=nullif(trim(v_invoice->>'manual_store'),'');
  if v_amount is null or v_amount not between 0 and 9999999999.99 or round(v_amount,2)<>v_amount then raise exception 'Invalid invoice'; end if;
  if (v_order is null) = (v_store is null) or length(v_store)>120 then raise exception 'Invoice must be linked or manual'; end if;
  insert into public.dp_invoices(trip_id,partner_id,order_id,manual_store,amount) values(p_id,p_partner,v_order,v_store,v_amount);
 end loop;
 return p_id;
end $$;
create or replace function public.dp_report(p_partner uuid,p_date date) returns jsonb language sql stable security invoker set search_path='' as $$
with trips as (
 select t.id,t.rider_id,r.name,r.phone,t.created_at,t.bus_fee,t.delivery_fee,
 coalesce((select sum(i.amount) from public.dp_invoices i where i.trip_id=t.id),0) restaurant,
 coalesce((select jsonb_agg(jsonb_build_object('code',coalesce(o.order_code,'MANUAL-'||i.id::text),'store',coalesce(o.store_name_ar_snapshot,i.manual_store),'amount',i.amount,'manual',i.order_id is null) order by coalesce(o.order_code,i.id::text)) from public.dp_invoices i left join now.orders o on o.id=i.order_id where i.trip_id=t.id),'[]'::jsonb) invoices
 from public.dp_trips t join public.dp_riders r on r.id=t.rider_id where t.partner_id=p_partner and t.business_date=p_date
), riders as (
 select rider_id,name,phone,sum(restaurant) restaurant,sum(bus_fee) bus_fee,sum(delivery_fee) delivery_fee,count(*) trips from trips group by rider_id,name,phone
)
select jsonb_build_object('trips',coalesce((select jsonb_agg(to_jsonb(t) order by created_at) from trips t),'[]'::jsonb),'riders',coalesce((select jsonb_agg(to_jsonb(r) order by name) from riders r),'[]'::jsonb),'restaurant',coalesce((select sum(restaurant) from trips),0),'bus_fee',coalesce((select sum(bus_fee) from trips),0),'delivery_fee',coalesce((select sum(delivery_fee) from trips),0),'paid',coalesce((select sum(amount) from public.dp_payments where partner_id=p_partner and business_date=p_date),0),'closed_at',(select closed_at from public.dp_days where partner_id=p_partner and business_date=p_date));
$$;
create or replace function public.dp_editable_trips(p_partner uuid,p_date date)
returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object(
 'id',t.id,'revision',t.revision,'rider_id',r.id,'name',r.name,'phone',r.phone,
 'created_at',t.created_at,'bus_fee',t.bus_fee,'delivery_fee',t.delivery_fee,
 'invoices',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'code',coalesce(o.order_code,'MANUAL-'||i.id::text),'store',coalesce(o.store_name_ar_snapshot,i.manual_store),'amount',i.amount,'manual',i.order_id is null) order by i.id)
 from public.dp_invoices i left join now.orders o on o.id=i.order_id where i.trip_id=t.id),'[]'::jsonb)
) order by t.created_at),'[]'::jsonb)
from public.dp_trips t
join public.dp_days d on d.partner_id=t.partner_id and d.business_date=t.business_date
join public.dp_riders r on r.id=t.rider_id and r.partner_id=t.partner_id
where t.partner_id=p_partner and t.business_date=p_date and d.closed_at is null;
$$;
revoke all on function public.dp_record_trip(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid), public.dp_report(uuid,date), public.dp_editable_trips(uuid,date) from public,anon,authenticated;
grant execute on function public.dp_record_trip(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid), public.dp_report(uuid,date), public.dp_editable_trips(uuid,date) to service_role;
commit;
