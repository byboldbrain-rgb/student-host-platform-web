alter table now.operations_staff add column if not exists additional_service_area_ids uuid[] not null default '{}'::uuid[];
create or replace function now.guard_operations_additional_areas() returns trigger language plpgsql set search_path=pg_catalog,now as $$
begin
 if new.role<>'zone_operations_controller' and cardinality(new.additional_service_area_ids)>0 then raise exception 'additional_areas_controller_only'; end if;
 if array_position(new.additional_service_area_ids,null::uuid) is not null or new.service_area_id=any(new.additional_service_area_ids) or cardinality(new.additional_service_area_ids)<>(select count(distinct x.id) from unnest(new.additional_service_area_ids) x(id)) or exists(select 1 from unnest(new.additional_service_area_ids) x(id) where not exists(select 1 from now.service_areas a where a.id=x.id)) then raise exception 'invalid_additional_areas'; end if;
 if tg_op='UPDATE' then
  if exists(select 1 from now.operations_trips t where t.controller_id=old.user_id and t.state in ('waiting','collecting','handoff','received') and t.service_area_id=any(old.additional_service_area_ids) and not (t.service_area_id=any(new.additional_service_area_ids)) and t.service_area_id is distinct from new.service_area_id) then raise exception 'operations_staff_has_open_work'; end if;
  if exists(select 1 from now.operations_work w join now.orders o on o.id=w.order_id where w.controller_id=old.user_id and o.status not in ('delivered','cancelled') and o.service_area_id=any(old.additional_service_area_ids) and not (o.service_area_id=any(new.additional_service_area_ids)) and o.service_area_id is distinct from new.service_area_id) then raise exception 'operations_staff_has_open_work'; end if;
 end if;
 return new;
end $$;
revoke execute on function now.guard_operations_additional_areas() from public,anon,authenticated;
create trigger guard_operations_additional_areas before insert or update of role,service_area_id,additional_service_area_ids on now.operations_staff for each row execute function now.guard_operations_additional_areas();
create or replace function now.operations_effective_area(p_actor uuid,p_primary uuid,p_role text,p_additional uuid[]) returns uuid language plpgsql stable set search_path=pg_catalog,now as $$
declare v_scope text:=nullif(current_setting('now.operations_area_scope',true),''); v_area uuid;
begin
 if v_scope is null then return p_primary; end if;
 v_area:=v_scope::uuid;
 if p_primary is distinct from v_area and (p_role<>'zone_operations_controller' or not coalesce(v_area=any(p_additional),false)) then raise exception 'zone_access_denied' using errcode='42501';end if;
 if not exists(select 1 from now.service_areas a join now.cities c on c.id=a.city_id where a.id=v_area and a.is_active and c.is_active) then raise exception 'zone_not_active' using errcode='42501';end if;
 return v_area;
end $$;
revoke execute on function now.operations_effective_area(uuid,uuid,text,uuid[]) from public,anon,authenticated;
grant execute on function now.operations_effective_area(uuid,uuid,text,uuid[]) to service_role;
-- Keep every existing primary-area RPC contract; scoped wrapper sets a transaction-local area.
do $patch$
declare r record; d text; anchor text:='perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));'; replacement text;
begin
 replacement:='s.service_area_id:=now.operations_effective_area(p_actor,s.service_area_id,s.role,s.additional_service_area_ids);'||chr(10)||' '||anchor;
 for r in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='now' and p.proname in ('trip_operation','trip_manage','trip_split','trip_complete_pickup','trip_save_draft','save_unassigned_invoice_drafts','record_confirmed_invoice','trip_save_account_editor','trip_save_zone_form') loop
  d:=pg_get_functiondef(r.oid);
  if strpos(d,anchor)=0 or (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 then raise exception 'unexpected_function_shape:%',r.proname; end if;
  execute replace(d,anchor,replacement);
 end loop;
end $patch$;
create or replace function now.trip_action_in_area(p_actor uuid,p_area uuid,p_action text,p_trip text,p_data jsonb) returns void language plpgsql set search_path=pg_catalog,now as $$
declare s now.operations_staff%rowtype; v_prior text:=coalesce(current_setting('now.operations_area_scope',true),'');
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role in ('zone_operations_controller','zone_delivery_rider') for share;
 if not found or p_area is null or (s.role='zone_delivery_rider' and (p_area is distinct from s.service_area_id or p_action not in ('receive','deliver','issue'))) or (s.role='zone_operations_controller' and p_area is distinct from s.service_area_id and not coalesce(p_area=any(s.additional_service_area_ids),false)) then raise exception 'zone_access_denied' using errcode='42501'; end if;
 perform set_config('now.operations_area_scope',p_area::text,true);
 perform now.operations_effective_area(p_actor,s.service_area_id,s.role,s.additional_service_area_ids);
 if p_action='pending_invoices' then perform now.save_unassigned_invoice_drafts(p_actor,p_data->'invoices');
 elsif p_action='complete_pickup' then perform now.trip_complete_pickup(p_actor,p_trip::uuid,p_data);
 elsif p_action in ('manage_move','manage_return','manage_replace') then perform now.trip_manage(p_actor,p_trip::uuid,substr(p_action,8),p_data);
 elsif p_action='split' then perform now.trip_split(p_actor,p_trip::uuid,(p_data->>'new_trip')::uuid,(p_data->>'order_id')::uuid,coalesce((p_data->>'physical_confirmed')::boolean,false));
 elsif p_action='draft' then perform now.trip_save_draft(p_actor,p_trip::uuid,p_data);
 elsif p_action in ('create','add','move','assign','handoff','receive','deliver','account','post_invoice','issue') then perform now.trip_operation(p_actor,p_action,p_trip::uuid,p_data);
 else raise exception 'invalid_action';end if;
 perform set_config('now.operations_area_scope',v_prior,true);
end $$;
revoke execute on function now.trip_action_in_area(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function now.trip_action_in_area(uuid,uuid,text,text,jsonb) to service_role;
create or replace function now.guard_trip_order_area() returns trigger language plpgsql set search_path=pg_catalog,now as $$
begin
 if not exists(select 1 from now.operations_trips t join now.orders o on o.id=new.order_id and o.service_area_id=t.service_area_id where t.id=new.trip_id) then raise exception 'trip_order_area_mismatch' using errcode='42501';end if;
 return new;
end $$;
revoke execute on function now.guard_trip_order_area() from public,anon,authenticated;
create trigger guard_trip_order_area before insert or update of trip_id,order_id on now.operations_trip_orders for each row execute function now.guard_trip_order_area();
-- Extend the existing controller-push trigger only, preserving all other trigger behavior.
do $patch$
declare d text; anchor text:='join now.operations_staff s on s.service_area_id=o.service_area_id';
begin
 select pg_get_functiondef('now.queue_zone_order_push()'::regprocedure) into d;
 if strpos(d,anchor)=0 then raise exception 'unexpected_push_function_shape';end if;
 execute replace(d,anchor,'join now.operations_staff s on (s.service_area_id=o.service_area_id or o.service_area_id=any(s.additional_service_area_ids))');
end $patch$;
update now.service_areas set minibus_pickup_latitude=27.086191,minibus_pickup_longitude=31.097969 where code='el-hadaba' and minibus_pickup_latitude is null and minibus_pickup_longitude is null;
update now.operations_staff s set additional_service_area_ids=array(select distinct x.id from unnest(s.additional_service_area_ids||array[a.id]) x(id)),updated_at=now() from now.service_areas a where a.code='new-assiut' and s.role='zone_operations_controller' and s.is_active and s.archived_at is null and s.service_area_id=(select id from now.service_areas where code='el-hadaba') and (select count(*) from now.operations_staff z where z.role='zone_operations_controller' and z.is_active and z.archived_at is null)=1;
