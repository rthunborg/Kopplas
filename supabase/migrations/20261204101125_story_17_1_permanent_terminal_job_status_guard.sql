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
