begin;
create function now.trip_save_account_editor(p_actor uuid,p_trip uuid,p_data jsonb) returns void
language plpgsql security invoker set search_path='' as $fn$
declare s now.operations_staff%rowtype;t now.operations_trips%rowtype;v_name text;v_phone text;
begin
 select * into s from now.operations_staff where user_id=p_actor and is_active and archived_at is null and role='zone_operations_controller' for share;
 if not found then raise exception 'access_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(s.service_area_id::text,0));
 select * into t from now.operations_trips where id=p_trip and service_area_id=s.service_area_id for update;
 if not found or t.account_saved or t.state='cancelled' then raise exception 'draft_not_available';end if;
 v_name:=btrim(coalesce(p_data->>'pickup_name',''));v_phone:=btrim(coalesce(p_data->>'pickup_phone',''));
 if v_name<>'' or v_phone<>'' then
  if t.state<>'waiting' then raise exception 'account_changed';end if;
  if length(v_name) not between 2 and 100 or v_phone !~ '^01[0-9]{9}$' then raise exception 'invalid_rider';end if;
  perform now.trip_operation(p_actor,'assign',p_trip,jsonb_build_object('name',v_name,'phone',v_phone));
 end if;
 perform now.trip_save_draft(p_actor,p_trip,p_data-'pickup_name'-'pickup_phone');
end;$fn$;
revoke all on function now.trip_save_account_editor(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function now.trip_save_account_editor(uuid,uuid,jsonb) to service_role;
commit;