-- Data API entry points below are intentionally role-scoped. No role receives
-- access to the private intent records, which store digests only.
create schema admin_recovery_private;
revoke all on schema admin_recovery_private from public, anon, authenticated, service_role;

create table admin_recovery_private.intents (
  operation_id uuid primary key references public.membership_admin_operations (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  membership_id uuid not null references public.tenant_memberships (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  token_digest text unique check (token_digest ~ '^[0-9a-f]{64}$'),
  prepared_at timestamptz not null,
  accepted_at timestamptz,
  expires_at timestamptz,
  superseded_at timestamptz,
  confirmation_digest text check (confirmation_digest ~ '^[0-9a-f]{64}$'),
  confirmation_reserved_at timestamptz,
  session_id uuid,
  form_digest text unique check (form_digest ~ '^[0-9a-f]{64}$'),
  form_expires_at timestamptz,
  save_digest text check (save_digest ~ '^[0-9a-f]{64}$'),
  check ((session_id is null) = (form_digest is null)),
  check ((session_id is null) = (form_expires_at is null)),
  check ((session_id is null) = (token_digest is not null)),
  check ((confirmation_digest is null) = (confirmation_reserved_at is null)),
  check ((accepted_at is null) = (expires_at is null)),
  check (expires_at = accepted_at + interval '1 hour')
);
alter table admin_recovery_private.intents enable row level security;
revoke all on admin_recovery_private.intents from public, anon, authenticated, service_role;
create index admin_recovery_intents_user on admin_recovery_private.intents (user_id, prepared_at);

-- Only the existing server-side admin adapter issues a capability. The exact
-- pending audit operation and the issuing admin's active role are rechecked.
create function public.admin_prepare_password_recovery(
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
    where i.user_id = v_target and i.prepared_at < v_now - interval '24 hours';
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
revoke all on function public.admin_prepare_password_recovery(uuid, uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_prepare_password_recovery(uuid, uuid, uuid, uuid, text) to service_role;

-- A controller calls this only after its own successful native recovery
-- response. This is acknowledgment, not proof of delivery or token issuance.
create function public.admin_acknowledge_password_recovery(p_operation_id uuid, p_token_digest text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_target uuid;
  v_current timestamptz;
  v_now timestamptz;
begin
  select i.user_id into v_target from admin_recovery_private.intents i where i.operation_id = p_operation_id;
  if not found then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_target::text, 1));
  select i.accepted_at into v_current from admin_recovery_private.intents i
    join public.membership_admin_operations op on op.id = i.operation_id
    where i.operation_id = p_operation_id and i.token_digest = p_token_digest
      and i.superseded_at is null and op.action = 'reset' and op.outcome in ('pending','succeeded','uncertain')
    for update of i;
  if not found then return false; end if;
  if v_current is not null then return true; end if;
  v_now := clock_timestamp();
  update admin_recovery_private.intents i set superseded_at = v_now
    where i.user_id = v_target and i.operation_id <> p_operation_id
      and i.accepted_at is not null and i.superseded_at is null;
  update admin_recovery_private.intents set accepted_at = v_now, expires_at = v_now + interval '1 hour'
    where operation_id = p_operation_id;
  return true;
end;
$$;
revoke all on function public.admin_acknowledge_password_recovery(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_acknowledge_password_recovery(uuid, text) to service_role;

-- A same-origin receiver can reserve one confirmation by opaque context.
-- No user data, native token, or service credential crosses this interface.
create function public.admin_password_recovery_confirmation(
  p_action text, p_token_digest text, p_confirmation_digest text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_intent admin_recovery_private.intents;
  v_outcome text;
  v_reserved_at timestamptz;
begin
  if p_action is null or p_action not in ('reserve', 'release')
    or p_token_digest is null or p_token_digest !~ '^[0-9a-f]{64}$'
    or p_confirmation_digest is null or p_confirmation_digest !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;
  select i.* into v_intent from admin_recovery_private.intents i
    where i.token_digest = p_token_digest and i.superseded_at is null and i.session_id is null
    for update;
  if not found then return 'invalid'; end if;
  if v_intent.accepted_at is null then
    select op.outcome into v_outcome from public.membership_admin_operations op where op.id = v_intent.operation_id;
    if p_action = 'reserve' and v_outcome = 'pending'
      and v_intent.prepared_at > clock_timestamp() - interval '5 minutes' then return 'pending'; end if;
    return 'invalid';
  end if;
  if v_intent.expires_at <= clock_timestamp() then return 'invalid'; end if;
  if p_action = 'release' and v_intent.confirmation_digest = p_confirmation_digest then
    update admin_recovery_private.intents set confirmation_digest = null, confirmation_reserved_at = null
      where operation_id = v_intent.operation_id;
    return 'released';
  end if;
  if p_action = 'reserve' and v_intent.confirmation_digest is null then
    if not exists (select 1 from public.tenant_memberships m
      where m.id = v_intent.membership_id and m.tenant_id = v_intent.tenant_id
        and m.user_id = v_intent.user_id and m.status = 'active') then return 'invalid'; end if;
    v_reserved_at := clock_timestamp();
    if v_reserved_at >= v_intent.expires_at then return 'invalid'; end if;
    update admin_recovery_private.intents set confirmation_digest = p_confirmation_digest, confirmation_reserved_at = v_reserved_at
      where operation_id = v_intent.operation_id;
    return 'reserved';
  end if;
  return 'invalid';
end;
$$;
revoke all on function public.admin_password_recovery_confirmation(text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_password_recovery_confirmation(text, text, text) to service_role;

-- The signed claims are correlated with a current provider session and the
-- confirmed Auth user. OTP AMR alone does not distinguish an implicit recovery
-- link from other GoTrue email OTP flows.
create function admin_recovery_private.otp_session()
returns table (user_id uuid, session_id uuid)
language sql stable set search_path = '' as $$
  select s.user_id, s.id
  from auth.sessions s
  join auth.users u on u.id = s.user_id and u.email_confirmed_at is not null
  where s.user_id = auth.uid() and s.id::text = auth.jwt() ->> 'session_id'
    and coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'false'
    and coalesce((auth.jwt() -> 'amr') @> '[{"method":"otp"}]'::jsonb, false);
$$;
revoke all on function admin_recovery_private.otp_session() from public, anon, authenticated, service_role;

-- A single row lock linearizes claim and save reservation. A failed save may
-- release only its own reservation. An uncertain save stays consumed.
create function public.admin_password_recovery_transition(
  p_action text, p_secret text, p_form_digest text default null, p_save_secret text default null,
  p_confirmation_digest text default null
) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_auth record;
  v_intent admin_recovery_private.intents;
  v_digest text;
  v_save_digest text;
  v_now timestamptz;
begin
  if p_action is null or p_action not in ('claim', 'read', 'begin', 'retry')
    or p_secret is null or p_secret !~ '^[0-9a-f]{64}$' then return null; end if;
  if p_action = 'claim' and (p_form_digest is null or p_form_digest !~ '^[0-9a-f]{64}$'
     or p_confirmation_digest is null or p_confirmation_digest !~ '^[0-9a-f]{64}$') then return null; end if;
  if p_action in ('begin','retry') then
    if p_save_secret is null or p_save_secret !~ '^[0-9a-f]{64}$' then return null; end if;
    v_save_digest := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_save_secret, 'UTF8')), 'hex');
  end if;
  select * into v_auth from admin_recovery_private.otp_session();
  if not found then return null; end if;
  v_digest := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8')), 'hex');
  if p_action = 'claim' then
    select * into v_intent from admin_recovery_private.intents
      where token_digest = v_digest and user_id = v_auth.user_id and session_id is null
        and confirmation_digest = p_confirmation_digest and superseded_at is null
      for update;
  else
    select * into v_intent from admin_recovery_private.intents
      where form_digest = v_digest and user_id = v_auth.user_id and session_id = v_auth.session_id
        and superseded_at is null
      for update;
  end if;
  if not found then return null; end if;

  v_now := clock_timestamp();
  if v_intent.accepted_at is null then return null; end if;
  if p_action = 'claim' then
    -- Reserve before the app deadline, but let native verification decide the
    -- email deadline. A successful response may reach this transaction later.
    if v_intent.confirmation_reserved_at >= v_intent.expires_at
      or v_intent.confirmation_reserved_at <= v_now - interval '1 minute' then return null; end if;
  elsif v_intent.form_expires_at <= v_now then return null; end if;
  perform 1 from public.tenant_memberships m
    where m.id = v_intent.membership_id and m.tenant_id = v_intent.tenant_id
      and m.user_id = v_auth.user_id and m.status = 'active'
    for share;
  if not found then return null; end if;
  v_now := clock_timestamp();

  if p_action = 'claim' then
    if v_intent.confirmation_reserved_at <= v_now - interval '1 minute' then return null; end if;
    update admin_recovery_private.intents
      set session_id = v_auth.session_id, form_digest = p_form_digest, form_expires_at = v_now + interval '1 hour',
        token_digest = null, confirmation_digest = null, confirmation_reserved_at = null
      where operation_id = v_intent.operation_id returning form_expires_at into v_intent.form_expires_at;
  elsif p_action = 'retry' then
    if v_intent.form_expires_at <= v_now or v_intent.save_digest is distinct from v_save_digest then return null; end if;
    update admin_recovery_private.intents set save_digest = null where operation_id = v_intent.operation_id;
  else
    if v_intent.form_expires_at <= v_now or v_intent.save_digest is not null then return null; end if;
    if p_action = 'begin' then
      update admin_recovery_private.intents set save_digest = v_save_digest where operation_id = v_intent.operation_id;
    end if;
  end if;
  return v_intent.form_expires_at;
end;
$$;
revoke all on function public.admin_password_recovery_transition(text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_password_recovery_transition(text, text, text, text, text) to authenticated;
