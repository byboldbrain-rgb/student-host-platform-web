-- Additive migration; cash already received by a rider is credited once against this trip.
begin;
alter table public.dp_trips add column rider_advance numeric(12,2) not null default 0 check(rider_advance>=0);
create or replace function public.dp_report(p_partner uuid,p_date date) returns jsonb language sql stable security invoker set search_path='' as $$
with trips as (
 select t.id,t.rider_id,r.name,r.phone,t.created_at,t.bus_fee,t.delivery_fee,t.rider_advance,
 coalesce((select sum(i.amount) from public.dp_invoices i where i.trip_id=t.id),0) restaurant,
 coalesce((select jsonb_agg(jsonb_build_object('code',coalesce(o.order_code,'MANUAL-'||i.id::text),'store',coalesce(o.store_name_ar_snapshot,i.manual_store),'amount',i.amount,'manual',i.order_id is null) order by coalesce(o.order_code,i.id::text)) from public.dp_invoices i left join now.orders o on o.id=i.order_id where i.trip_id=t.id),'[]'::jsonb) invoices
 from public.dp_trips t join public.dp_riders r on r.id=t.rider_id where t.partner_id=p_partner and t.business_date=p_date
), riders as (
 select rider_id,name,phone,sum(restaurant) restaurant,sum(bus_fee) bus_fee,sum(delivery_fee) delivery_fee,sum(rider_advance) rider_advance,count(*) trips from trips group by rider_id,name,phone
)
select jsonb_build_object('trips',coalesce((select jsonb_agg(to_jsonb(t) order by created_at) from trips t),'[]'::jsonb),'riders',coalesce((select jsonb_agg(to_jsonb(r) order by name) from riders r),'[]'::jsonb),'restaurant',coalesce((select sum(restaurant) from trips),0),'bus_fee',coalesce((select sum(bus_fee) from trips),0),'delivery_fee',coalesce((select sum(delivery_fee) from trips),0),'rider_advance',coalesce((select sum(rider_advance) from trips),0),'paid',coalesce((select sum(amount) from public.dp_payments where partner_id=p_partner and business_date=p_date),0),'closed_at',(select closed_at from public.dp_days where partner_id=p_partner and business_date=p_date));
$$;
create or replace function public.dp_editable_trips(p_partner uuid,p_date date)
returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object(
 'id',t.id,'revision',t.revision,'rider_id',r.id,'name',r.name,'phone',r.phone,
 'created_at',t.created_at,'bus_fee',t.bus_fee,'delivery_fee',t.delivery_fee,'rider_advance',t.rider_advance,
 'invoices',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'code',coalesce(o.order_code,'MANUAL-'||i.id::text),'store',coalesce(o.store_name_ar_snapshot,i.manual_store),'amount',i.amount,'manual',i.order_id is null) order by i.id)
 from public.dp_invoices i left join now.orders o on o.id=i.order_id where i.trip_id=t.id),'[]'::jsonb)
) order by t.created_at),'[]'::jsonb)
from public.dp_trips t
join public.dp_days d on d.partner_id=t.partner_id and d.business_date=t.business_date
join public.dp_riders r on r.id=t.rider_id and r.partner_id=t.partner_id
where t.partner_id=p_partner and t.business_date=p_date and d.closed_at is null;
$$;
create or replace function public.dp_edit_trip_v2(p_trip uuid,p_partner uuid,p_date date,p_revision bigint,p_name text,p_phone text,p_bus numeric,p_delivery numeric,p_invoices jsonb,p_reason text,p_actor uuid,p_advance numeric,p_new_invoices jsonb)
returns bigint language plpgsql security invoker set search_path='' as $$
declare
 v_closed timestamptz; v_trip public.dp_trips%rowtype; v_rider uuid; v_rider_name text;
 v_before jsonb; v_after jsonb; v_count integer; v_invoice jsonb; v_amount numeric; v_order uuid; v_store text; v_advance numeric; v_gross numeric;
begin
 if p_reason is null or length(trim(p_reason)) not between 1 and 300 then raise exception 'Reason required'; end if;
 if p_name is null or length(trim(p_name)) not between 1 and 100 or p_phone is null or p_phone !~ '^01[0-9]{9}$' then raise exception 'Invalid rider'; end if;
 if p_bus is null or p_delivery is null or p_bus not between 0 and 9999999999.99 or p_delivery not between 0 and 9999999999.99 or round(p_bus,2)<>p_bus or round(p_delivery,2)<>p_delivery then raise exception 'Invalid fees'; end if;
 if p_invoices is null or jsonb_typeof(p_invoices) <> 'array' then raise exception 'Invalid invoices'; end if;
 if jsonb_array_length(p_invoices) not between 1 and 30 then raise exception 'Invalid invoice count'; end if;
 -- Same day lock as entry, closure and payment: an edit cannot race a closing operation.
 select closed_at into v_closed from public.dp_days where partner_id=p_partner and business_date=p_date for update;
 if not found or v_closed is not null then raise exception 'Day missing or closed'; end if;
 select * into v_trip from public.dp_trips where id=p_trip and partner_id=p_partner and business_date=p_date for update;
 if not found or p_revision is null or v_trip.revision<>p_revision then raise exception 'Trip missing or changed'; end if;
 select count(*) into v_count from public.dp_invoices where trip_id=p_trip and partner_id=p_partner;
 if v_count<>jsonb_array_length(p_invoices) or v_count<>(select count(distinct (v->>'id')::uuid) from jsonb_array_elements(p_invoices) v) then raise exception 'Invoice set mismatch'; end if;
 if exists(select 1 from jsonb_array_elements(p_invoices) v where not exists(select 1 from public.dp_invoices i where i.id=(v->>'id')::uuid and i.trip_id=p_trip and i.partner_id=p_partner)) then raise exception 'Invoice set mismatch'; end if;
 if p_new_invoices is null or jsonb_typeof(p_new_invoices)<>'array' then raise exception 'Invalid additions'; end if;
 if v_count+jsonb_array_length(p_new_invoices)>30 then raise exception 'Too many invoices'; end if;
 v_advance:=coalesce(p_advance,v_trip.rider_advance);
 if v_advance not between 0 and 9999999999.99 or round(v_advance,2)<>v_advance then raise exception 'Invalid rider advance'; end if;
 if v_advance>0 and v_trip.rider_advance>0 and p_phone<>(select phone from public.dp_riders where id=v_trip.rider_id) then raise exception 'Cannot transfer recorded rider advance to another rider'; end if;
 select value into v_before from jsonb_array_elements(public.dp_editable_trips(p_partner,p_date)) where value->>'id'=p_trip::text;
 -- Reassign this trip, never silently rename a shared rider or rewrite other days.
 insert into public.dp_riders(partner_id,name,phone) values(p_partner,trim(p_name),p_phone)
 on conflict(partner_id,phone) do update set phone=excluded.phone returning id,name into v_rider,v_rider_name;
 if v_rider_name<>trim(p_name) then raise exception 'Phone belongs to a different rider name'; end if;
 for v_invoice in select value from jsonb_array_elements(p_invoices) loop
   v_amount:=(v_invoice->>'amount')::numeric;
   if v_amount is null or v_amount not between 0 and 9999999999.99 or round(v_amount,2)<>v_amount then raise exception 'Invalid invoice amount'; end if;
   update public.dp_invoices set amount=v_amount where id=(v_invoice->>'id')::uuid and trip_id=p_trip and partner_id=p_partner;
 end loop;
 for v_invoice in select value from jsonb_array_elements(p_new_invoices) loop
   v_amount:=(v_invoice->>'amount')::numeric;
   v_order:=nullif(v_invoice->>'order_id','')::uuid;
   v_store:=nullif(trim(v_invoice->>'manual_store'),'');
   if v_amount is null or v_amount not between 0 and 9999999999.99 or round(v_amount,2)<>v_amount then raise exception 'Invalid invoice amount'; end if;
   if (v_order is null)=(v_store is null) or length(v_store)>120 then raise exception 'Invalid invoice source'; end if;
   insert into public.dp_invoices(trip_id,partner_id,order_id,manual_store,amount) values(p_trip,p_partner,v_order,v_store,v_amount);
 end loop;
 select coalesce(sum(amount),0)+p_bus+p_delivery into v_gross from public.dp_invoices where trip_id=p_trip and partner_id=p_partner;
 if v_advance>v_gross then raise exception 'Advance exceeds trip expenses'; end if;
 update public.dp_trips set rider_advance=v_advance,rider_id=v_rider,bus_fee=p_bus,delivery_fee=p_delivery,revision=revision+1 where id=p_trip and partner_id=p_partner;
 select value into v_after from jsonb_array_elements(public.dp_editable_trips(p_partner,p_date)) where value->>'id'=p_trip::text;
 insert into public.dp_trip_edits(trip_id,revision,actor_id,reason,before_values,after_values)
 values(p_trip,p_revision+1,p_actor,trim(p_reason),v_before,v_after);
 return p_revision+1;
end $$;
create or replace function public.dp_edit_trip(p_trip uuid,p_partner uuid,p_date date,p_revision bigint,p_name text,p_phone text,p_bus numeric,p_delivery numeric,p_invoices jsonb,p_reason text,p_actor uuid)
returns bigint language sql security invoker set search_path='' as $$
select public.dp_edit_trip_v2(p_trip,p_partner,p_date,p_revision,p_name,p_phone,p_bus,p_delivery,p_invoices,p_reason,p_actor,null,'[]'::jsonb);
$$;
create or replace function public.dp_record_payment(p_partner uuid,p_date date,p_amount numeric,p_reference text,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare v_closed timestamptz; v_due numeric; v_paid numeric;
begin
 select closed_at into v_closed from public.dp_days where partner_id=p_partner and business_date=p_date for update;
 if not found or v_closed is null then raise exception 'Close day first'; end if;
 if p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount or length(trim(p_reference))=0 then raise exception 'Invalid payment'; end if;
 select coalesce(sum(bus_fee+delivery_fee-rider_advance),0) into v_due from public.dp_trips where partner_id=p_partner and business_date=p_date;
 select v_due+coalesce(sum(i.amount),0) into v_due from public.dp_invoices i join public.dp_trips t on t.id=i.trip_id where t.partner_id=p_partner and t.business_date=p_date;
 select coalesce(sum(amount),0) into v_paid from public.dp_payments where partner_id=p_partner and business_date=p_date;
 if p_amount>v_due-v_paid then raise exception 'Payment exceeds balance'; end if;
 insert into public.dp_payments(partner_id,business_date,amount,reference,created_by) values(p_partner,p_date,p_amount,trim(p_reference),p_actor);
end $$;
revoke all on function public.dp_edit_trip_v2(uuid,uuid,date,bigint,text,text,numeric,numeric,jsonb,text,uuid,numeric,jsonb) from public,anon,authenticated;
grant execute on function public.dp_edit_trip_v2(uuid,uuid,date,bigint,text,text,numeric,numeric,jsonb,text,uuid,numeric,jsonb) to service_role;
commit;
