-- Additive migration. Apply after disposable SQL verification, before deploying the UI.
begin;
alter table public.dp_trips add column revision bigint not null default 0 check(revision>=0);
create table public.dp_trip_edits(
 id uuid primary key default gen_random_uuid(),
 trip_id uuid not null references public.dp_trips(id),
 revision bigint not null,
 actor_id uuid not null references auth.users(id),
 edited_at timestamptz not null default now(),
 reason text not null check(length(trim(reason)) between 1 and 300),
 before_values jsonb not null,
 after_values jsonb not null,
 unique(trip_id,revision)
);
alter table public.dp_trip_edits enable row level security;
revoke all on public.dp_trip_edits from public,anon,authenticated,service_role;
grant select,insert on public.dp_trip_edits to service_role;

create function public.dp_editable_trips(p_partner uuid,p_date date)
returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object(
 'id',t.id,'revision',t.revision,'rider_id',r.id,'name',r.name,'phone',r.phone,
 'created_at',t.created_at,'bus_fee',t.bus_fee,'delivery_fee',t.delivery_fee,
 'invoices',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'code',o.order_code,'store',o.store_name_ar_snapshot,'amount',i.amount) order by i.id)
 from public.dp_invoices i join now.orders o on o.id=i.order_id where i.trip_id=t.id),'[]'::jsonb)
) order by t.created_at),'[]'::jsonb)
from public.dp_trips t
join public.dp_days d on d.partner_id=t.partner_id and d.business_date=t.business_date
join public.dp_riders r on r.id=t.rider_id and r.partner_id=t.partner_id
where t.partner_id=p_partner and t.business_date=p_date and d.closed_at is null;
$$;
revoke all on function public.dp_editable_trips(uuid,date) from public,anon,authenticated;
grant execute on function public.dp_editable_trips(uuid,date) to service_role;

create function public.dp_edit_trip(p_trip uuid,p_partner uuid,p_date date,p_revision bigint,p_name text,p_phone text,p_bus numeric,p_delivery numeric,p_invoices jsonb,p_reason text,p_actor uuid)
returns bigint language plpgsql security invoker set search_path='' as $$
declare
 v_closed timestamptz; v_trip public.dp_trips%rowtype; v_rider uuid; v_rider_name text;
 v_before jsonb; v_after jsonb; v_count integer; v_invoice jsonb; v_amount numeric;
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
 update public.dp_trips set rider_id=v_rider,bus_fee=p_bus,delivery_fee=p_delivery,revision=revision+1 where id=p_trip and partner_id=p_partner;
 select value into v_after from jsonb_array_elements(public.dp_editable_trips(p_partner,p_date)) where value->>'id'=p_trip::text;
 insert into public.dp_trip_edits(trip_id,revision,actor_id,reason,before_values,after_values)
 values(p_trip,p_revision+1,p_actor,trim(p_reason),v_before,v_after);
 return p_revision+1;
end $$;
revoke all on function public.dp_edit_trip(uuid,uuid,date,bigint,text,text,numeric,numeric,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.dp_edit_trip(uuid,uuid,date,bigint,text,text,numeric,numeric,jsonb,text,uuid) to service_role;
commit;
