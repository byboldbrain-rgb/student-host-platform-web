-- Draft: separate staff identities, narrow service-role RPCs, no broad admin permissions.
begin;
create table now.operations_staff (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('order_management_agent','zone_operations_controller')),
 service_area_id uuid references now.service_areas(id),
 display_name text not null,
 is_active boolean not null default true,
 updated_at timestamptz not null default now(),
 check ((role='order_management_agent' and service_area_id is null) or
        (role='zone_operations_controller' and service_area_id is not null))
);
create table now.operations_work (
 order_id uuid primary key references now.orders(id) on delete cascade,
 stage text not null default 'new' check(stage in ('new','customer_confirmed','payment_verified','restaurant_confirmed','accepted','dispatch_requested','rider_assigned','picked_up','microbus_departed','local_rider_notified','zone_received','out_for_delivery','delivered')),
 agent_id uuid references auth.users(id),
 controller_id uuid references auth.users(id),
 bank_reference text,
 prep_eta timestamptz,
 batch_code text,
 pickup_name text,
 pickup_phone text,
 driver_phone text,
 vehicle_number text,
 departed_at timestamptz,
 local_rider_phone text,
 updated_at timestamptz not null default now()
);
create table now.operations_events (
 id bigint generated always as identity primary key,
 order_id uuid not null references now.orders(id) on delete cascade,
 actor_id uuid not null,
 action text not null,
 detail jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create table now.operations_issues (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references now.orders(id) on delete cascade,
 opened_by uuid not null,
 category text not null check(category in ('complaint','refund_request','logistics')),
 description text not null,
 status text not null default 'open' check(status in ('open','resolved')),
 resolution text,
 resolved_by uuid,
 created_at timestamptz not null default now()
);
create index operations_staff_area_idx on now.operations_staff(service_area_id);
create index operations_events_order_idx on now.operations_events(order_id,created_at);
create index operations_issues_order_idx on now.operations_issues(order_id,status);
alter table now.operations_staff enable row level security;
alter table now.operations_work enable row level security;
alter table now.operations_events enable row level security;
alter table now.operations_issues enable row level security;
revoke all on now.operations_staff,now.operations_work,now.operations_events,now.operations_issues from public,anon,authenticated;
grant select,insert,update on now.operations_staff,now.operations_work,now.operations_issues to service_role;
grant select,insert on now.operations_events to service_role;
grant usage,select on sequence now.operations_events_id_seq to service_role;

-- The web server supplies the authenticated user ID, never a browser-supplied ID.
-- SECURITY INVOKER and EXECUTE service_role only. Do not grant these to staff tokens.
create function now.operations_apply(p_actor uuid,p_order uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare
 s now.operations_staff%rowtype; o now.orders%rowtype; w now.operations_work%rowtype;
 next_stage text; expected text; note text; mins integer; old_status text; new_status text; proof_id uuid; issue_id uuid; op_stage text;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active for share;
 if not found then raise exception 'operations_access_denied' using errcode='42501'; end if;
 select * into o from now.orders where id=p_order for update;
 if not found or (s.role='zone_operations_controller' and o.service_area_id is distinct from s.service_area_id) then
  raise exception 'operations_order_not_found' using errcode='42501';
 end if;
 select * into w from now.operations_work where order_id=p_order for update;
 if s.role='zone_operations_controller' and (not found or w.stage in ('new','customer_confirmed','payment_verified')) then
  raise exception 'operations_handoff_required' using errcode='42501';
 end if;
 if p_action='open_issue' then
  note:=trim(coalesce(p_data->>'description',''));
  if length(note) not between 5 and 1000 then raise exception 'issue_description_required'; end if;
  if (s.role='order_management_agent' and coalesce(p_data->>'category','') not in ('complaint','refund_request')) or
     (s.role='zone_operations_controller' and coalesce(p_data->>'category','') <> 'logistics') then raise exception 'issue_role_forbidden';end if;
  insert into now.operations_issues(order_id,opened_by,category,description) values(p_order,p_actor,p_data->>'category',note);
 elsif p_action='resolve_issue' then
  note:=trim(coalesce(p_data->>'description',''));
  if length(note) not between 5 and 1000 then raise exception 'resolution_required';end if;
  issue_id:=(p_data->>'issue_id')::uuid;
  update now.operations_issues set status='resolved',resolution=note,resolved_by=p_actor
   where id=issue_id and order_id=p_order and status='open' and
     ((s.role='order_management_agent' and category='complaint') or (s.role='zone_operations_controller' and category='logistics'));
  if not found then raise exception 'issue_not_found_or_refund_requires_admin';end if;
 else
  if o.status in ('cancelled','delivered') then raise exception 'order_closed';end if;
  select stage into op_stage from public.fleet_order_ops where order_id=p_order;
  if op_stage is not null and op_stage not in ('new') then raise exception 'active_fleet_workflow_requires_reconciliation';end if;
  if w.order_id is null then
   insert into now.operations_work(order_id) values(p_order) returning * into w;
  end if;
  expected:=case p_action when 'customer_confirm' then 'new' when 'verify_payment' then 'customer_confirmed'
    when 'restaurant_confirm' then 'payment_verified' when 'accept' then 'restaurant_confirmed'
    when 'dispatch' then 'accepted' when 'assign_rider' then 'dispatch_requested'
    when 'pickup' then 'rider_assigned' when 'microbus' then 'picked_up'
    when 'notify_local' then 'microbus_departed' when 'receive' then 'local_rider_notified'
    when 'out_for_delivery' then 'zone_received' when 'deliver' then 'out_for_delivery' else null end;
  if expected is null or w.stage<>expected then raise exception 'invalid_or_stale_stage';end if;
  if (s.role='order_management_agent') <> (p_action in ('customer_confirm','verify_payment','restaurant_confirm')) then raise exception 'action_role_forbidden';end if;
  if s.role='order_management_agent' and w.agent_id is not null and w.agent_id<>p_actor then raise exception 'order_owned_by_another_agent';end if;
  if s.role='zone_operations_controller' and w.controller_id is not null and w.controller_id<>p_actor then raise exception 'order_owned_by_another_controller';end if;
  next_stage:=case p_action when 'customer_confirm' then 'customer_confirmed' when 'verify_payment' then 'payment_verified'
    when 'restaurant_confirm' then 'restaurant_confirmed' when 'accept' then 'accepted' when 'dispatch' then 'dispatch_requested'
    when 'assign_rider' then 'rider_assigned' when 'pickup' then 'picked_up' when 'microbus' then 'microbus_departed'
    when 'notify_local' then 'local_rider_notified' when 'receive' then 'zone_received' when 'out_for_delivery' then 'out_for_delivery' else 'delivered' end;
  old_status:=o.status;
  if p_action='verify_payment' then
   note:=trim(coalesce(p_data->>'bank_reference',''));
   if p_data->>'actual_received' is distinct from 'true' or length(note) not between 3 and 100 then raise exception 'actual_payment_and_reference_required';end if;
   if o.payment_status not in ('pending','awaiting_payment','paid') then raise exception 'payment_requires_finance_review';end if;
   if o.payment_status <> 'paid' then
    if o.order_group_id is not null then raise exception 'group_payment_requires_existing_review';end if;
    if o.payment_proof_required then
     select id into proof_id from now.order_payment_proofs where order_id=p_order and status='submitted' order by submitted_at desc nulls last limit 1 for update;
     if proof_id is null then raise exception 'submitted_payment_proof_required';end if;
     update now.order_payment_proofs set status='approved',reviewed_at=now(),reviewed_by_user_id=p_actor,review_note=note,updated_at=now() where id=proof_id;
    end if;
    update now.orders set payment_status='paid',payment_proof_id=coalesce(proof_id,payment_proof_id) where id=p_order;
   end if;
   update now.operations_work set bank_reference=note where order_id=p_order;
  elsif p_action='restaurant_confirm' then
   if o.payment_status<>'paid' then raise exception 'verified_payment_required';end if;
   mins:=(p_data->>'prep_minutes')::integer;
   if mins is null or mins not between 1 and 180 then raise exception 'prep_minutes_required';end if;
   if o.status not in ('waiting_confirmation','confirmed','preparing') then raise exception 'order_requires_existing_admin_review';end if;
   if o.status='waiting_confirmation' then
    update now.orders set status='confirmed',confirmed_at=coalesce(confirmed_at,now()) where id=p_order;
    insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference)
     values(p_order,'waiting_confirmation','confirmed','Customer and payment verified','admin',p_actor,'operations_agent');
   end if;
   if o.status in ('waiting_confirmation','confirmed') then
    update now.orders set status='preparing',preparing_at=coalesce(preparing_at,now()) where id=p_order;
    insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference)
     values(p_order,'confirmed','preparing','Restaurant accepted','admin',p_actor,'operations_agent');
   end if;
   update now.operations_work set prep_eta=now()+make_interval(mins=>mins) where order_id=p_order;
  elsif p_action='dispatch' then
   if o.payment_status<>'paid' then raise exception 'verified_payment_required';end if;
   if length(trim(coalesce(p_data->>'batch_code',''))) > 60 then raise exception 'invalid_batch_code';end if;
   update now.operations_work set batch_code=nullif(trim(p_data->>'batch_code'),'') where order_id=p_order;
  elsif p_action='assign_rider' then
   if length(trim(coalesce(p_data->>'pickup_name',''))) not between 2 and 100 or coalesce(p_data->>'pickup_phone','') !~ '^\+?[0-9]{10,15}$' then raise exception 'pickup_contact_required';end if;
   update now.operations_work set pickup_name=trim(p_data->>'pickup_name'),pickup_phone=p_data->>'pickup_phone' where order_id=p_order;
  elsif p_action='microbus' then
   if coalesce(p_data->>'driver_phone','') !~ '^\+?[0-9]{10,15}$' or length(trim(coalesce(p_data->>'vehicle_number',''))) not between 1 and 40 then raise exception 'driver_and_vehicle_required';end if;
   update now.operations_work set driver_phone=p_data->>'driver_phone',vehicle_number=trim(p_data->>'vehicle_number'),departed_at=now() where order_id=p_order;
  elsif p_action='notify_local' then
   if coalesce(p_data->>'local_rider_phone','') !~ '^\+?[0-9]{10,15}$' then raise exception 'local_rider_contact_required';end if;
   update now.operations_work set local_rider_phone=p_data->>'local_rider_phone' where order_id=p_order;
  elsif p_action in ('out_for_delivery','deliver') then
   if o.payment_status<>'paid' then raise exception 'verified_payment_required';end if;
   if p_action='out_for_delivery' and o.status='preparing' then new_status:='out_for_delivery';
   elsif p_action='deliver' and o.status='out_for_delivery' then new_status:='delivered';
   else raise exception 'source_status_changed';end if;
   update now.orders set status=new_status,
    out_for_delivery_at=case when new_status='out_for_delivery' then coalesce(out_for_delivery_at,now()) else out_for_delivery_at end,
    delivered_at=case when new_status='delivered' then coalesce(delivered_at,now()) else delivered_at end where id=p_order;
   insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference)
    values(p_order,old_status,new_status,'Zone controller confirmed physical handoff','admin',p_actor,'zone_operations_controller');
  end if;
  update now.operations_work set stage=next_stage,updated_at=now(),
   agent_id=case when s.role='order_management_agent' then p_actor else agent_id end,
   controller_id=case when s.role='zone_operations_controller' then p_actor else controller_id end
   where order_id=p_order;
 end if;
 insert into now.operations_events(order_id,actor_id,action,detail) values(p_order,p_actor,p_action,jsonb_build_object('stage',coalesce(next_stage,w.stage)));
end;$$;
revoke all on function now.operations_apply(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function now.operations_apply(uuid,uuid,text,jsonb) to service_role;
commit;
