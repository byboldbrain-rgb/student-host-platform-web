begin;
alter table now.operations_staff add column archived_at timestamptz;
alter table now.operations_staff add constraint operations_staff_archived_inactive check (archived_at is null or not is_active);
create function now.guard_operations_staff_assignment() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if (new.role is distinct from old.role or new.service_area_id is distinct from old.service_area_id or (new.archived_at is not null and old.archived_at is null)) and exists(
  select 1 from now.operations_work w join now.orders o on o.id=w.order_id
  where o.status not in ('delivered','cancelled') and
   ((w.agent_id=old.user_id and w.stage in ('new','customer_confirmed','payment_verified')) or
    (w.controller_id=old.user_id and w.stage<>'delivered'))
 ) then raise exception 'operations_staff_has_open_work';end if;
 return new;
end;$$;
revoke all on function now.guard_operations_staff_assignment() from public,anon,authenticated;
create trigger guard_operations_staff_assignment before update on now.operations_staff for each row execute function now.guard_operations_staff_assignment();
commit;