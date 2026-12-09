begin;
-- Quote stored child totals; the original checkout remains historical.
create function now.operations_group_intake_quote(p_actor uuid,p_order uuid) returns jsonb
language plpgsql security invoker set search_path='' as $fn$
declare o now.orders%rowtype;g now.order_groups%rowtype;items jsonb;v_due numeric;v_active numeric;v_cancelled numeric;v_fees numeric;v_collect boolean;v_snapshot text;
begin
 if not exists(select 1 from public.admin_users where id=p_actor and role='super_admin' and is_active) then raise exception 'operations_access_denied' using errcode='42501';end if;
 select * into o from now.orders where id=p_order;
 if not found then raise exception 'order_not_found';end if;
 if o.order_group_id is null then return null;end if;
 if o.status not in ('awaiting_whatsapp_send','waiting_confirmation','confirmed','preparing') or o.payment_status not in ('pending','awaiting_payment','paid') then raise exception 'order_requires_existing_admin_review';end if;
 select * into g from now.order_groups where id=o.order_group_id;
 if not found then raise exception 'group_payment_review_required';end if;
 v_collect:=o.payment_status<>'paid';
 if exists(select 1 from now.orders x where x.order_group_id=g.id and coalesce(x.driver_tip_amount,0)<>0) then raise exception 'group_tip_review_required';end if;
 if v_collect then
  if exists(select 1 from now.orders x where x.order_group_id=g.id and (x.currency_code is distinct from o.currency_code or x.payment_method_id is distinct from o.payment_method_id or (x.status='cancelled' and x.payment_status not in ('pending','awaiting_payment')) or (x.status<>'cancelled' and x.payment_status not in ('pending','awaiting_payment','paid')) or (x.status<>'cancelled' and x.payment_status<>'paid' and x.status not in ('awaiting_whatsapp_send','waiting_confirmation','confirmed','preparing')) or (x.status<>'cancelled' and x.payment_status<>'paid' and exists(select 1 from public.fleet_order_ops f where f.order_id=x.id and f.stage<>'new')))) then raise exception 'group_payment_review_required';end if;
  if exists(select 1 from now.orders x where x.order_group_id=g.id and x.status<>'cancelled' and x.payment_status<>'paid' and x.payment_proof_required and not exists(select 1 from now.order_payment_proofs p where p.order_id=x.id and p.status='submitted' and p.amount_snapshot=x.total_amount and p.currency_code_snapshot=x.currency_code)) then raise exception 'submitted_payment_proof_required';end if;
 end if;
 select coalesce(sum(x.total_amount) filter(where x.status<>'cancelled'),0),coalesce(sum(x.total_amount) filter(where x.status='cancelled'),0),coalesce(sum(greatest(coalesce(x.delivery_fee,0)-case when x.voucher_discount_target_snapshot='delivery_fee' then coalesce(x.voucher_discount_amount,0) else 0 end,0)+coalesce(x.payment_processing_fee,0)) filter(where x.status='cancelled'),0),coalesce(sum(x.total_amount) filter(where x.status<>'cancelled' and x.payment_status<>'paid'),0),
 jsonb_agg(jsonb_build_object('id',x.id,'code',x.order_code,'store',x.store_name_ar_snapshot,'status',x.status,'payment_status',x.payment_status,'amount',x.total_amount,'currency',x.currency_code,'method',x.payment_method_id,'proof_required',x.payment_proof_required,'proof_id',x.payment_proof_id,'updated_at',x.updated_at) order by x.id)
 into v_active,v_cancelled,v_fees,v_due,items from now.orders x where x.order_group_id=g.id;
 if v_collect and (v_active+v_cancelled<>g.total_amount or v_due<0) then raise exception 'group_totals_require_review';end if;
 v_snapshot:=md5(jsonb_build_object('group',g.id,'total',g.total_amount,'order',o.id,'items',items,'collect',v_collect)::text);
 return jsonb_build_object('fingerprint',v_snapshot,'group_code',g.group_code,'items',items,'active_total',v_active,'cancelled_total',v_cancelled,'excluded_fees',v_fees,'due',case when v_collect then v_due else 0 end,'collect',v_collect,'currency',o.currency_code);
end;$fn$;
revoke all on function now.operations_group_intake_quote(uuid,uuid) from public,anon,authenticated;
grant execute on function now.operations_group_intake_quote(uuid,uuid) to service_role;

create function now.operations_confirm_intake_reviewed(p_actor uuid,p_order uuid,p_expected_status text,p_fingerprint text,p_received numeric,p_excluded_ack boolean) returns void
language plpgsql security invoker set search_path='' as $fn$
declare o now.orders%rowtype;x now.orders%rowtype;v_group uuid;q jsonb;v_proof uuid;v_due numeric;
begin
 if not exists(select 1 from public.admin_users where id=p_actor and role='super_admin' and is_active) then raise exception 'operations_access_denied' using errcode='42501';end if;
 select order_group_id into v_group from now.orders where id=p_order;
 if not found then raise exception 'order_not_found';end if;
 if v_group is null then
  perform now.operations_confirm_intake(p_actor,p_order,p_expected_status,null,null);return;
 end if;
 -- Lock group and all child orders in deterministic order before recalculating.
 perform 1 from now.order_groups where id=v_group for update;
 perform 1 from now.orders where order_group_id=v_group order by id for update;
 select * into o from now.orders where id=p_order;
 if o.order_group_id is distinct from v_group or o.status is distinct from p_expected_status then raise exception 'invalid_or_stale_stage';end if;
 q:=now.operations_group_intake_quote(p_actor,p_order);
 if q is null or q->>'fingerprint' is distinct from p_fingerprint then raise exception 'group_quote_changed';end if;
 v_due:=(q->>'due')::numeric;
 if p_received is distinct from v_due then raise exception 'group_received_amount_mismatch';end if;
 if (q->>'collect')::boolean then
  if (q->>'excluded_fees')::numeric>0 and p_excluded_ack is distinct from true then raise exception 'group_excluded_fees_ack_required';end if;
  for x in select * from now.orders where order_group_id=v_group and status<>'cancelled' and payment_status in ('pending','awaiting_payment') order by id loop
   v_proof:=null;
   if x.payment_proof_required then
    select id into v_proof from now.order_payment_proofs where order_id=x.id and status='submitted' and amount_snapshot=x.total_amount and currency_code_snapshot=x.currency_code order by submitted_at desc nulls last,id limit 1 for update;
    if v_proof is null then raise exception 'submitted_payment_proof_required';end if;
    update now.order_payment_proofs set status='approved',reviewed_at=now(),reviewed_by_user_id=p_actor,review_note='Actual group payment attested after amount review',updated_at=now() where id=v_proof;
   end if;
   update now.orders set payment_status='paid',payment_proof_id=coalesce(v_proof,payment_proof_id) where id=x.id;
   if (select total_amount from now.orders where id=x.id) is distinct from x.total_amount then raise exception 'group_totals_require_review';end if;
   insert into now.order_status_history(order_id,old_status,new_status,note,changed_by_type,changed_by_user_id,actor_reference) values(x.id,x.status,x.status,'تم الإقرار باستلام الدفع الفعلي للمجموعة بعد مراجعة المبلغ','admin',p_actor,'operations_group_payment');
   insert into now.operations_events(order_id,actor_id,action,detail) values(x.id,p_actor,'group_payment_attested',jsonb_build_object('group_id',v_group,'actual_received',v_due,'allocated_amount',x.total_amount,'excluded_cancelled_total',q->'cancelled_total','excluded_fees',q->'excluded_fees','selected_order',p_order));
  end loop;
 end if;
 -- Restaurant acceptance is individual; siblings retain their current order statuses.
 perform now.operations_confirm_intake(p_actor,p_order,p_expected_status,null,null);
end;$fn$;
revoke all on function now.operations_confirm_intake_reviewed(uuid,uuid,text,text,numeric,boolean) from public,anon,authenticated;
grant execute on function now.operations_confirm_intake_reviewed(uuid,uuid,text,text,numeric,boolean) to service_role;
commit;