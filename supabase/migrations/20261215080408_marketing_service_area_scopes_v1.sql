alter table now.vouchers add column if not exists service_area_ids uuid[] not null default '{}'::uuid[];
create or replace function now.validate_voucher_area_scope() returns trigger language plpgsql set search_path = pg_catalog, now as $$
begin
 if array_position(new.service_area_ids,null::uuid) is not null or exists(select 1 from unnest(new.service_area_ids) x(id) where not exists(select 1 from now.service_areas a where a.id=x.id)) then raise exception 'invalid_voucher_service_area'; end if;
 return new;
end $$;
revoke execute on function now.validate_voucher_area_scope() from public, anon, authenticated;
create trigger voucher_validate_area_scope before insert or update of service_area_ids on now.vouchers for each row execute function now.validate_voucher_area_scope();
create or replace function now.enforce_order_voucher_area_scope() returns trigger language plpgsql set search_path = pg_catalog, now as $$
declare v_areas uuid[]; v_resolved uuid;
begin
 if new.voucher_id is null then return new; end if;
 if tg_op='UPDATE' then
   if new.voucher_id is not distinct from old.voucher_id and new.service_area_id is not distinct from old.service_area_id and new.delivery_latitude is not distinct from old.delivery_latitude and new.delivery_longitude is not distinct from old.delivery_longitude then return new; end if;
 end if;
 select v.service_area_ids into v_areas from now.vouchers v where v.id=new.voucher_id;
 if coalesce(cardinality(v_areas),0)=0 then return new; end if;
 v_resolved:=now.resolve_service_area_id(new.delivery_latitude::double precision,new.delivery_longitude::double precision);
 if new.service_area_id is null or v_resolved is distinct from new.service_area_id or not (new.service_area_id=any(v_areas)) or not exists(select 1 from now.service_areas a join now.cities c on c.id=a.city_id where a.id=new.service_area_id and a.is_active and c.is_active) then
   raise exception using errcode='22023',message='voucher_not_available_in_service_area';
 end if;
 return new;
end $$;
revoke execute on function now.enforce_order_voucher_area_scope() from public, anon, authenticated;
create trigger orders_enforce_voucher_area_scope before insert or update of voucher_id,service_area_id,delivery_latitude,delivery_longitude on now.orders for each row execute function now.enforce_order_voucher_area_scope();
create or replace function now.set_home_banner_area_scope(p_banner_id uuid,p_service_area_ids uuid[]) returns void language plpgsql set search_path=pg_catalog,now as $$
begin
 if p_service_area_ids is null or array_position(p_service_area_ids,null::uuid) is not null or exists(select 1 from unnest(p_service_area_ids) x(id) where not exists(select 1 from now.service_areas a where a.id=x.id)) then raise exception 'invalid_banner_service_area'; end if;
 perform 1 from now.home_banners where id=p_banner_id for update;
 if not found then raise exception 'banner_not_found'; end if;
 delete from now.home_banner_service_areas where banner_id=p_banner_id;
 insert into now.home_banner_service_areas(banner_id,service_area_id) select p_banner_id,x.id from (select distinct unnest(p_service_area_ids) id)x;
end $$;
revoke execute on function now.set_home_banner_area_scope(uuid,uuid[]) from public,anon,authenticated;
grant execute on function now.set_home_banner_area_scope(uuid,uuid[]) to service_role;
create or replace function now.enqueue_admin_customer_campaign_by_area(p_title text,p_body text,p_url text,p_category text,p_platform text,p_service_area_ids uuid[]) returns jsonb language plpgsql set search_path=pg_catalog,now as $$
declare v_campaign_id uuid:=gen_random_uuid(); v_queued integer; v_start timestamptz:=date_trunc('day',now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo'; v_end timestamptz:=((now() at time zone 'Africa/Cairo')::date+1)::timestamp at time zone 'Africa/Cairo';
begin
 if nullif(btrim(p_title),'') is null or length(p_title)>100 or nullif(btrim(p_body),'') is null or length(p_body)>220 or p_category is null or p_category not in ('general','offers') or (p_platform is not null and p_platform not in ('ios','android')) or p_url is null or p_url not in ('/','/category/restaurants','/category/supermarket','/category/bookstore','/category/personal-care','/category/laundry','/category/request-anything','/orders','/account') then raise exception 'invalid_campaign'; end if;
 if p_service_area_ids is null or array_position(p_service_area_ids,null::uuid) is not null or exists(select 1 from unnest(p_service_area_ids) x(id) where not exists(select 1 from now.service_areas a join now.cities c on c.id=a.city_id where a.id=x.id and a.is_active and c.is_active)) then raise exception 'invalid_or_inactive_campaign_area'; end if;
 perform pg_advisory_xact_lock(hashtext('now.admin.area.campaign'));
 with push_users as (select distinct user_id from now.customer_push_subscriptions where is_active and user_id is not null and (p_platform is null or platform=p_platform)),
 targets as (
 select u.user_id,latest.service_area_id from push_users u
 left join lateral (select o.service_area_id from now.orders o where o.user_id=u.user_id and o.status='delivered' and o.service_area_id is not null order by o.created_at desc,o.id desc limit 1) latest on true
 cross join lateral now.get_customer_notification_delivery_policy(u.user_id,'offers') pol
 where (cardinality(p_service_area_ids)=0 or latest.service_area_id=any(p_service_area_ids))
 and pol.enabled and (pol.defer_until is null or pol.defer_until<=now())
 and not exists(select 1 from now.customer_notification_preferences f where f.user_id=u.user_id and f.marketing_opted_out_at is not null and (f.marketing_consent_at is null or f.marketing_opted_out_at>=f.marketing_consent_at))
 and not exists(select 1 from now.orders o where o.user_id=u.user_id and o.created_at>=v_start and o.created_at<v_end)
 and (select count(*) from now.customer_notification_outbox x where x.user_id=u.user_id and x.resource_type='campaign' and ((x.created_at>=v_start and x.created_at<v_end) or (x.sent_at>=v_start and x.sent_at<v_end))) < case when latest.service_area_id is not null then 3 else 2 end
 and not exists(select 1 from now.customer_notification_outbox x where x.user_id=u.user_id and x.resource_type='campaign' and (greatest(x.created_at,x.sent_at)>=now()-interval '3 hours' or x.status in ('pending','processing') or (x.status='failed' and x.attempt_count<6)))
 )
 insert into now.customer_notification_outbox(user_id,resource_type,resource_id,event_key,title,body,data,status,attempt_count,next_attempt_at,channel_id,notification_category,campaign_id,template_key)
 select user_id,'campaign',gen_random_uuid(),'admin_manual_campaign',btrim(p_title),btrim(p_body),jsonb_build_object('type','navigation','url',p_url,'source','admin_dashboard','campaignId',v_campaign_id::text,'targetServiceAreaIds',p_service_area_ids),'pending',0,now(),p_category,p_category,v_campaign_id::text,'admin_manual_campaign' from targets;
 get diagnostics v_queued=row_count;
 return jsonb_build_object('campaign_id',v_campaign_id::text,'queued_count',v_queued);
end $$;
revoke execute on function now.enqueue_admin_customer_campaign_by_area(text,text,text,text,text,uuid[]) from public,anon,authenticated;
grant execute on function now.enqueue_admin_customer_campaign_by_area(text,text,text,text,text,uuid[]) to service_role;