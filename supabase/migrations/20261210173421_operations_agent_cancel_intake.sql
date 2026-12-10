CREATE OR REPLACE FUNCTION now.operations_cancel_intake(p_actor uuid, p_order uuid, p_expected_status text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare o now.orders%rowtype; w now.operations_work%rowtype; reason text:=btrim(coalesce(p_reason,''));
begin
 if not exists(select 1 from now.operations_staff where user_id=p_actor and role='order_management_agent' and is_active and archived_at is null for share) then raise exception 'operations_access_denied' using errcode='42501'; end if;
 if char_length(reason) not between 3 and 500 then raise exception 'cancellation_reason_required';end if;
 select * into o from now.orders where id=p_order for update;
 if not found then raise exception 'order_not_found';end if;
 if o.status is distinct from p_expected_status then raise exception 'invalid_or_stale_stage';end if;
 if o.status not in ('awaiting_whatsapp_send','waiting_confirmation','confirmed','preparing') then raise exception 'order_requires_existing_admin_review';end if;
 select * into w from now.operations_work where order_id=p_order for update;
 if found and (w.stage not in ('new','customer_confirmed','payment_verified') or (w.agent_id is not null and w.agent_id<>p_actor)) then raise exception 'order_already_handed_off_or_owned';end if;
 if exists(select 1 from now.operations_trip_orders where order_id=p_order) or exists(select 1 from public.fleet_order_ops where order_id=p_order and stage<>'new') or exists(select 1 from public.dp_invoices where order_id=p_order) or exists(select 1 from now.pending_order_invoices where order_id=p_order) then raise exception 'order_requires_existing_admin_review';end if;
 if o.payment_status not in ('pending','awaiting_payment') or o.payment_proof_id is not null or o.order_group_id is not null or exists(select 1 from now.order_payment_proofs where order_id=p_order) then raise exception 'cancellation_requires_finance_review';end if;
 update now.orders set status='cancelled',cancelled_at=coalesce(cancelled_at,now()),cancellation_reason=reason where id=p_order;
 insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference) values(p_order,o.status,'cancelled',reason,'admin',p_actor,'operations_intake_cancel');
 insert into now.operations_events(order_id,actor_id,action,detail) values(p_order,p_actor,'cancel_intake',jsonb_build_object('reason',reason,'previous_status',o.status));
end; $function$;
revoke all on function now.operations_cancel_intake(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function now.operations_cancel_intake(uuid,uuid,text,text) to service_role;
