begin;
create table now.pending_order_invoices(
 order_id uuid primary key references now.orders(id),amount numeric(12,2) not null check(amount>=0),actor_id uuid not null references auth.users(id),created_at timestamptz not null default now()
);
alter table now.pending_order_invoices enable row level security;
revoke all on now.pending_order_invoices from public,anon,authenticated;
grant select,insert,delete on now.pending_order_invoices to service_role;

create function now.record_confirmed_invoice(p_actor uuid,p_order uuid,p_amount numeric) returns void language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype;o now.orders%rowtype;t now.operations_trips%rowtype;v_lines jsonb;v_draft jsonb;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));
 select * into o from now.orders where id=p_order for update;
 if not found or o.service_area_id is distinct from s.service_area_id or o.payment_status<>'paid' or o.status not in ('confirmed','preparing','out_for_delivery','delivered') then raise exception 'order_not_ready';end if;
 if p_amount is null or p_amount<0 or p_amount>9999999999.99 or round(p_amount,2)<>p_amount then raise exception 'invalid_amount';end if;
 if exists(select 1 from public.dp_invoices where order_id=p_order) or exists(select 1 from now.pending_order_invoices where order_id=p_order) then raise exception 'order_already_accounted';end if;
 if exists(select 1 from public.fleet_order_ops where order_id=p_order and stage<>'new') then raise exception 'fleet_accounting_requires_admin';end if;
 select tr.* into t from now.operations_trip_orders l join now.operations_trips tr on tr.id=l.trip_id where l.order_id=p_order for update of tr;
 if found then
  if t.service_area_id<>s.service_area_id or t.account_saved or t.state='cancelled' then raise exception 'order_already_accounted';end if;
  perform 1 from public.dp_days where partner_id=t.partner_id and business_date=t.business_date and closed_at is null for update;
  if not found then raise exception 'day_closed';end if;
  if exists(select 1 from jsonb_array_elements(coalesce(t.account_draft->'invoices','[]'::jsonb)) j where j->>'order_id'=p_order::text and nullif(j->>'amount','') is not null) then raise exception 'order_already_accounted';end if;
  select coalesce(jsonb_agg(case when x.order_id=p_order then jsonb_build_object('order_id',x.order_id,'amount',p_amount::text) else coalesce(j.line,jsonb_build_object('order_id',x.order_id,'amount','')) end order by x.added_at),'[]'::jsonb) into v_lines from now.operations_trip_orders x left join lateral(select value line from jsonb_array_elements(coalesce(t.account_draft->'invoices','[]'::jsonb)) where value->>'order_id'=x.order_id::text limit 1) j on true where x.trip_id=t.id;
  v_lines:=v_lines||coalesce((select jsonb_agg(value) from jsonb_array_elements(coalesce(t.account_draft->'invoices','[]'::jsonb)) where nullif(value->>'order_id','') is null),'[]'::jsonb);
  if jsonb_array_length(v_lines)>30 then raise exception 'too_many_invoices';end if;
  v_draft:=jsonb_set(coalesce(t.account_draft,jsonb_build_object('bus','','delivery','','advance','0')),'{invoices}',v_lines);
  update now.operations_trips set account_draft=v_draft,draft_revision=draft_revision+1,updated_at=now() where id=t.id;
  insert into now.operations_trip_events(trip_id,actor_id,action,detail) values(t.id,p_actor,'account_draft',jsonb_build_object('before',t.account_draft,'after',v_draft));
 else
  -- Do not create a financial trip or remove a confirmed order from dispatch.
  if o.status not in ('confirmed','preparing') then raise exception 'legacy_account_required';end if;
  insert into now.pending_order_invoices(order_id,amount,actor_id) values(p_order,p_amount,p_actor);
 end if;
 insert into now.operations_events(order_id,actor_id,action,detail) values(p_order,p_actor,'invoice_draft_recorded',jsonb_build_object('amount',p_amount,'trip_id',t.id));
end;$fn$;
revoke all on function now.record_confirmed_invoice(uuid,uuid,numeric) from public,anon,authenticated;
grant execute on function now.record_confirmed_invoice(uuid,uuid,numeric) to service_role;
create function now.zz_attach_pending_invoice() returns trigger language plpgsql security invoker set search_path='' as $fn$
declare p now.pending_order_invoices%rowtype;t now.operations_trips%rowtype;v_lines jsonb;v_draft jsonb;
begin
 select * into p from now.pending_order_invoices where order_id=new.order_id for update;
 if not found then return new;end if;
 select * into t from now.operations_trips where id=new.trip_id for update;
 if t.account_saved then raise exception 'order_already_accounted';end if;
 select coalesce(jsonb_agg(case when x.order_id=new.order_id then jsonb_build_object('order_id',x.order_id,'amount',p.amount::text) else coalesce(j.line,jsonb_build_object('order_id',x.order_id,'amount','')) end order by x.added_at),'[]'::jsonb) into v_lines from now.operations_trip_orders x left join lateral(select value line from jsonb_array_elements(coalesce(t.account_draft->'invoices','[]'::jsonb)) where value->>'order_id'=x.order_id::text limit 1) j on true where x.trip_id=t.id;
 v_lines:=v_lines||coalesce((select jsonb_agg(value) from jsonb_array_elements(coalesce(t.account_draft->'invoices','[]'::jsonb)) where nullif(value->>'order_id','') is null),'[]'::jsonb);
 if jsonb_array_length(v_lines)>30 then raise exception 'too_many_invoices';end if;
 v_draft:=jsonb_set(coalesce(t.account_draft,jsonb_build_object('bus','','delivery','','advance','0')),'{invoices}',v_lines);
 update now.operations_trips set account_draft=v_draft,draft_revision=draft_revision+1 where id=t.id;
 delete from now.pending_order_invoices where order_id=new.order_id;
 insert into now.operations_trip_events(trip_id,actor_id,action,detail) values(t.id,p.actor_id,'attach_pending_invoice',jsonb_build_object('order_id',new.order_id,'amount',p.amount));
 return new;
end;$fn$;
revoke all on function now.zz_attach_pending_invoice() from public,anon,authenticated;
grant execute on function now.zz_attach_pending_invoice() to service_role;
create trigger zz_attach_pending_invoice after insert on now.operations_trip_orders for each row execute function now.zz_attach_pending_invoice();
create function now.guard_pending_invoice_post() returns trigger language plpgsql security invoker set search_path='' as $fn$
begin
 if new.order_id is not null and exists(select 1 from now.pending_order_invoices where order_id=new.order_id) then raise exception 'pending_invoice_requires_trip';end if;return new;
end;$fn$;
revoke all on function now.guard_pending_invoice_post() from public,anon,authenticated;
grant execute on function now.guard_pending_invoice_post() to service_role;
create trigger guard_pending_invoice_post before insert or update of order_id on public.dp_invoices for each row execute function now.guard_pending_invoice_post();
commit;