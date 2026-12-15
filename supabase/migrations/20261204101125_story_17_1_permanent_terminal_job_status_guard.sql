-- Story 17.1 prerequisite: done and cancelled job statuses are permanent.
-- Protect status updates from every ordinary writer without changing other fields,
-- existing access checks, same-status updates, or historical completion facts.
create function public.job_status_terminal_guard_internal()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if old.status in ('done', 'cancelled')
     and new.status is distinct from old.status then
    raise exception 'JOB_TERMINAL_STATUS_IMMUTABLE' using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function public.job_status_terminal_guard_internal()
  from public, anon, authenticated, service_role;

create trigger jobs_status_terminal_guard
  before update of status on public.jobs
  for each row execute function public.job_status_terminal_guard_internal();

create or replace function public.update_job_with_audit(
 p_tenant_id uuid,p_actor_user_id uuid,p_correlation_id uuid,p_job_id uuid,p_patch jsonb,p_occurred_at timestamptz
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_old_status text; v_new_status text; v_start date; v_end date;
begin
 perform public.story_11_2_assert_job_roles(p_tenant_id,p_actor_user_id);
 if p_correlation_id is null or p_job_id is null or p_patch is null or jsonb_typeof(p_patch)<>'object' or p_patch='{}'::jsonb
    or (p_patch-array['title','status','planned_start_date','planned_end_date'])<>'{}'::jsonb
    or (p_patch?'title' and jsonb_typeof(p_patch->'title') not in ('string','null'))
    or (p_patch?'title' and jsonb_typeof(p_patch->'title')='string' and (btrim(p_patch->>'title')='' or length(p_patch->>'title')>256))
    or (p_patch?'status' and (jsonb_typeof(p_patch->'status')<>'string' or p_patch->>'status' not in ('created','in_progress','done','cancelled')))
    or (p_patch?'planned_start_date' and (jsonb_typeof(p_patch->'planned_start_date') not in ('string','null') or (jsonb_typeof(p_patch->'planned_start_date')='string' and (p_patch->>'planned_start_date') !~ '^\d{4}-\d{2}-\d{2}$')))
    or (p_patch?'planned_end_date' and (jsonb_typeof(p_patch->'planned_end_date') not in ('string','null') or (jsonb_typeof(p_patch->'planned_end_date')='string' and (p_patch->>'planned_end_date') !~ '^\d{4}-\d{2}-\d{2}$'))) then
  raise exception 'invalid job patch' using errcode='23514';
 end if;
 select status, case when p_patch?'planned_start_date' then nullif(p_patch->>'planned_start_date','')::date else planned_start_date end,
        case when p_patch?'planned_end_date' then nullif(p_patch->>'planned_end_date','')::date else planned_end_date end
   into v_old_status,v_start,v_end from public.jobs where tenant_id=p_tenant_id and id=p_job_id for update;
 if not found then raise exception 'job target missing' using errcode='42501'; end if;
 perform public.story_11_2_assert_job_roles(p_tenant_id,p_actor_user_id);
 if v_start is not null and v_end is not null and v_end<v_start then raise exception 'invalid job patch' using errcode='23514'; end if;
 update public.jobs j set title=case when p_patch?'title' then nullif(btrim(p_patch->>'title'),'') else j.title end,
  status=case when p_patch?'status' then p_patch->>'status' else j.status end,
  planned_start_date=case when p_patch?'planned_start_date' then nullif(p_patch->>'planned_start_date','')::date else j.planned_start_date end,
  planned_end_date=case when p_patch?'planned_end_date' then nullif(p_patch->>'planned_end_date','')::date else j.planned_end_date end
  where j.tenant_id=p_tenant_id and j.id=p_job_id returning id,status into v_id,v_new_status;
 if v_new_status is distinct from v_old_status then insert into public.job_events(tenant_id,job_id,event_type,occurred_at) values(p_tenant_id,v_id,v_new_status,statement_timestamp()); end if;
 perform public.story_11_2_record_audit_event_internal(p_tenant_id,p_actor_user_id,'job.update','job.updated','job',v_id,p_correlation_id,'{}'::jsonb);
 return v_id;
end; $$;
