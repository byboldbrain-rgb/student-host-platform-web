begin;
-- Explicit human attestation: this does not initiate a payment or contact a restaurant.
create function now.operations_confirm_intake(p_actor uuid,p_order uuid,p_expected_status text,p_prep_minutes integer default null,p_bank_reference text default null)
returns void language plpgsql security invoker set search_path='' as $$
declare s now.operations_staff%rowtype; o now.orders%rowtype; w now.operations_work%rowtype; is_super boolean; proof_id uuid; ref text; previous_status text;
begin
 select exists(select 1 from public.admin_users where id=p_actor and role='super_admin' and is_active) into is_super;
 if not is_super then
  select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null for share;
  if not found or s.role<>'order_management_agent' then raise exception 'operations_access_denied' using errcode='42501';end if;
 end if;
 select * into o from now.orders where id=p_order for update;
 if not found then raise exception 'order_not_found';end if;
 if o.status is distinct from p_expected_status then raise exception 'invalid_or_stale_stage';end if;
 if o.status not in ('awaiting_whatsapp_send','waiting_confirmation','confirmed','preparing') then raise exception 'order_requires_existing_admin_review';end if;
 if o.payment_status not in ('pending','awaiting_payment','paid') then raise exception 'payment_requires_finance_review';end if;
 if exists(select 1 from public.fleet_order_ops f where f.order_id=p_order and f.stage<>'new') then raise exception 'active_fleet_workflow_requires_reconciliation';end if;
 select * into w from now.operations_work where order_id=p_order for update;
 if found and w.stage not in ('new','customer_confirmed','payment_verified') then raise exception 'order_already_handed_off';end if;
 if not is_super and w.agent_id is not null and w.agent_id<>p_actor then raise exception 'order_owned_by_another_agent';end if;
 if p_prep_minutes is not null and p_prep_minutes not between 1 and 180 then raise exception 'invalid_prep_minutes';end if;
 ref:=nullif(btrim(coalesce(p_bank_reference,'')),'');
 if length(ref)>100 then raise exception 'invalid_payment_reference';end if;
 if o.payment_status<>'paid' then
  if o.order_group_id is not null then raise exception 'group_payment_requires_existing_review';end if;
  if o.payment_proof_required then
   select id into proof_id from now.order_payment_proofs where order_id=p_order and status='submitted' order by submitted_at desc nulls last limit 1 for update;
   if proof_id is null then raise exception 'submitted_payment_proof_required';end if;
   update now.order_payment_proofs set status='approved',reviewed_at=now(),reviewed_by_user_id=p_actor,review_note='Employee attested actual receipt of payment',updated_at=now() where id=proof_id;
  end if;
  update now.orders set payment_status='paid',payment_proof_id=coalesce(proof_id,payment_proof_id) where id=p_order;
  insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference)
   values(p_order,o.status,o.status,'تم الإقرار باستلام المبلغ فعليًا بواسطة الموظف','admin',p_actor,'operations_intake_payment');
 end if;
 previous_status:=o.status;
 if o.status in ('awaiting_whatsapp_send','waiting_confirmation') then
  update now.orders set status='confirmed',confirmed_at=coalesce(confirmed_at,now()) where id=p_order;
  insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference)
   values(p_order,previous_status,'confirmed','تم تأكيد العميل واستلام الدفع','admin',p_actor,'operations_intake_confirm');
  previous_status:='confirmed';
 end if;
 if previous_status='confirmed' then
  update now.orders set status='preparing',preparing_at=coalesce(preparing_at,now()) where id=p_order;
  insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference)
   values(p_order,'confirmed','preparing','تم تأكيد قبول المطعم وتحويل الطلب للمنطقة','admin',p_actor,'operations_intake_restaurant');
 else
  insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference)
   values(p_order,previous_status,previous_status,'تم تأكيد قبول المطعم وتحويل الطلب للمنطقة','admin',p_actor,'operations_intake_restaurant');
 end if;
 insert into now.operations_work(order_id,stage,agent_id,prep_eta,bank_reference)
 values(p_order,'restaurant_confirmed',p_actor,case when p_prep_minutes is not null then now()+make_interval(mins=>p_prep_minutes) end,ref)
 on conflict(order_id) do update set stage='restaurant_confirmed',agent_id=coalesce(now.operations_work.agent_id,excluded.agent_id),prep_eta=coalesce(excluded.prep_eta,now.operations_work.prep_eta),bank_reference=coalesce(excluded.bank_reference,now.operations_work.bank_reference),updated_at=now();
 insert into now.operations_events(order_id,actor_id,action,detail) values(p_order,p_actor,'confirm_intake',jsonb_build_object('customer_confirmed',true,'actual_payment_attested',true,'restaurant_accepted',true,'prep_minutes',p_prep_minutes,'previous_payment_status',o.payment_status,'previous_status',o.status));
end;$$;
revoke all on function now.operations_confirm_intake(uuid,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function now.operations_confirm_intake(uuid,uuid,text,integer,text) to service_role;
commit;