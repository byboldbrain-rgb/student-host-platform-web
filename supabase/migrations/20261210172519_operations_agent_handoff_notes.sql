alter table now.operations_work add column if not exists agent_note text;
alter table now.operations_work add constraint operations_work_agent_note_length check (agent_note is null or char_length(agent_note)<=1000);
create or replace function now.operations_confirm_intake_with_notes(p_actor uuid,p_order uuid,p_expected_status text,p_prep_minutes integer,p_bank_reference text,p_agent_note text)
returns void language plpgsql set search_path to '' as $$
declare v_note text:=nullif(btrim(coalesce(p_agent_note,'')),'');
begin
 if char_length(v_note)>1000 then raise exception 'agent_note_too_long'; end if;
 perform now.operations_confirm_intake(p_actor,p_order,p_expected_status,p_prep_minutes,p_bank_reference);
 if v_note is not null then
  update now.operations_work set agent_note=v_note where order_id=p_order;
 end if;
end; $$;
revoke all on function now.operations_confirm_intake_with_notes(uuid,uuid,text,integer,text,text) from public,anon,authenticated;
grant execute on function now.operations_confirm_intake_with_notes(uuid,uuid,text,integer,text,text) to service_role;
