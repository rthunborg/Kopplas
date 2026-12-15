-- Prospective only. Allocate a supported forward version before materialization.
-- Status is informational only and never reserves, confirms, or sends a link.
create function public.admin_password_recovery_link_status(p_intent_digest text)
returns text
language sql stable security definer set search_path = '' as $$
  with status_clock as materialized (select pg_catalog.clock_timestamp() as checked_at)
  select coalesce((
    select case
      when i.accepted_at is null then
        case when op.outcome = 'pending' and i.prepared_at > c.checked_at - interval '5 minutes'
          then 'PENDING' else 'UNAVAILABLE' end
      when c.checked_at < i.expires_at then 'SHORT'
      when c.checked_at < i.accepted_at + interval '24 hours' then 'SHORT_EXPIRED_PUBLIC_RECOVERY'
      else 'ORIGINAL_GUIDANCE_EXPIRED'
      end
    from admin_recovery_private.intents i
    join public.membership_admin_operations op on op.id = i.operation_id
      and op.tenant_id = i.tenant_id and op.membership_id = i.membership_id
    join public.tenant_memberships m on m.id = i.membership_id
      and m.tenant_id = i.tenant_id and m.user_id = i.user_id and m.status = 'active'
    cross join status_clock c
    where pg_catalog.length(p_intent_digest) = 64 and p_intent_digest ~ '^[0-9a-f]{64}$' and i.token_digest = p_intent_digest
      and i.superseded_at is null and i.session_id is null and i.confirmation_digest is null
      and op.action = 'reset' and op.superseded_at is null and op.outcome in ('pending','succeeded','uncertain')
  ), 'UNAVAILABLE');
$$;
revoke all on function public.admin_password_recovery_link_status(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_password_recovery_link_status(text) to service_role;

-- Keep the existing five-argument issuer ABI and grants. Only retention changes.
create or replace function public.admin_prepare_password_recovery(
  p_operation_id uuid, p_actor_id uuid, p_tenant_id uuid, p_membership_id uuid, p_token_digest text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_target uuid;
  v_email text;
  v_now timestamptz;
begin
  if p_token_digest is null or p_token_digest !~ '^[0-9a-f]{64}$' then return null; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant_id::text, 0));
  select member.user_id, u.email into v_target, v_email
    from public.membership_admin_operations op
    join public.tenant_memberships member
      on member.id = op.membership_id and member.tenant_id = op.tenant_id and member.status = 'active'
    join auth.users u on u.id = member.user_id
    where op.id = p_operation_id and op.actor_user_id = p_actor_id and op.tenant_id = p_tenant_id
      and op.membership_id = p_membership_id and op.action = 'reset' and op.outcome = 'pending'
      and op.superseded_at is null and op.created_at >= clock_timestamp() - interval '1 hour'
      and exists (
        select 1 from public.tenant_memberships issuer
        where issuer.tenant_id = op.tenant_id and issuer.user_id = op.actor_user_id
          and issuer.status = 'active' and issuer.role = 'tenant_admin'
      )
    for update of op;
  if not found or nullif(trim(v_email), '') is null then return null; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_target::text, 1));
  v_now := clock_timestamp();
  delete from admin_recovery_private.intents i
    where i.user_id = v_target and coalesce(i.accepted_at, i.prepared_at) < v_now - interval '24 hours';
  -- The existing operation reconciliation permits a new ID after uncertainty.
  -- Abandon an orphaned pending attempt after the dispatch recovery deadline.
  update admin_recovery_private.intents i set superseded_at = v_now
    where i.user_id = v_target and i.accepted_at is null and i.superseded_at is null
      and (
        i.prepared_at <= v_now - interval '5 minutes'
        or exists (select 1 from public.membership_admin_operations op
          where op.id = i.operation_id and op.outcome in ('failed','uncertain'))
      );
  if exists (select 1 from admin_recovery_private.intents i
    where i.user_id = v_target and i.accepted_at is null and i.superseded_at is null)
    then return null; end if;
  insert into admin_recovery_private.intents
    (operation_id, tenant_id, membership_id, user_id, token_digest, prepared_at)
  values
    (p_operation_id, p_tenant_id, p_membership_id, v_target, p_token_digest, v_now)
  on conflict (operation_id) do nothing;
  if not found then return null; end if;
  return v_email;
end;
$$;
