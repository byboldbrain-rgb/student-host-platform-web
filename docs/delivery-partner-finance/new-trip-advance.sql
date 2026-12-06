-- Record initial rider cash in the same transaction as trip and invoice creation.
begin;
create function public.dp_record_trip_v2(p_id uuid,p_partner uuid,p_date date,p_name text,p_phone text,p_bus numeric,p_delivery numeric,p_invoices jsonb,p_actor uuid,p_advance numeric)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_gross numeric;
begin
 if p_advance is null or p_advance not between 0 and 9999999999.99 or round(p_advance,2)<>p_advance then raise exception 'Invalid rider advance'; end if;
 v_id:=public.dp_record_trip(p_id,p_partner,p_date,p_name,p_phone,p_bus,p_delivery,p_invoices,p_actor);
 select coalesce(sum(amount),0)+p_bus+p_delivery into v_gross from public.dp_invoices where trip_id=v_id and partner_id=p_partner;
 if p_advance>v_gross then raise exception 'Advance exceeds trip expenses'; end if;
 update public.dp_trips set rider_advance=p_advance where id=v_id and partner_id=p_partner and business_date=p_date;
 return v_id;
end $$;
revoke all on function public.dp_record_trip_v2(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid,numeric) from public,anon,authenticated;
grant execute on function public.dp_record_trip_v2(uuid,uuid,date,text,text,numeric,numeric,jsonb,uuid,numeric) to service_role;
commit;
