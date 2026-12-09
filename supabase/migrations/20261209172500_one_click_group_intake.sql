begin;
create function now.operations_confirm_intake_one_click(p_actor uuid,p_order uuid,p_expected_status text) returns void
language plpgsql security invoker set search_path='' as $fn$
declare g uuid;o now.orders%rowtype;q jsonb;
begin
 if not exists(select 1 from public.admin_users where id=p_actor and role='super_admin' and is_active) then raise exception 'operations_access_denied' using errcode='42501';end if;
 select order_group_id into g from now.orders where id=p_order;
 if not found then raise exception 'order_not_found';end if;
 if g is null then
  select * into o from now.orders where id=p_order for update;
  if not found or o.order_group_id is not null or o.status is distinct from p_expected_status then raise exception 'invalid_or_stale_stage';end if;
  perform now.operations_confirm_intake(p_actor,p_order,p_expected_status,null,null);
  return;
 end if;
 perform 1 from now.order_groups where id=g for update;
 if not found then raise exception 'group_payment_review_required';end if;
 perform 1 from now.orders where order_group_id=g order by id for update;
 select * into o from now.orders where id=p_order;
 if not found or o.order_group_id is distinct from g or o.status is distinct from p_expected_status then raise exception 'invalid_or_stale_stage';end if;
 q:=now.operations_group_intake_quote(p_actor,p_order);
 -- The authorized operator's click attests full receipt of the outstanding
 -- non-cancelled order totals and acceptance of the selected restaurant.
 -- Cancelled unpaid items and their fees are excluded by business policy.
 -- Existing ambiguous, refunded, proof-required and stale-state checks remain.
 perform now.operations_confirm_intake_reviewed(p_actor,p_order,p_expected_status,q->>'fingerprint',(q->>'due')::numeric,true);
 insert into now.operations_events(order_id,actor_id,action,detail) values(p_order,p_actor,'one_click_group_intake',jsonb_build_object('group_id',g,'attested_due',q->'due','excluded_cancelled_total',q->'cancelled_total','excluded_fees',q->'excluded_fees','attestation','operator_click','cancelled_fee_policy','exclude_unpaid_cancelled'));
end;$fn$;
revoke all on function now.operations_confirm_intake_one_click(uuid,uuid,text) from public,anon,authenticated;
grant execute on function now.operations_confirm_intake_one_click(uuid,uuid,text) to service_role;
commit;