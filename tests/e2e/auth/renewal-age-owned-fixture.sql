-- PRIVATE TEST FIXTURE TEMPLATE ONLY. Not a migration or production command.
-- Install/call only through one already admitted isolated adminSession transaction.
-- Runtime/source/owner binding and assertLocalStack must pass BEFORE this template.
-- Roll back unless requireFixtureAgingProof accepts the exact returned object.
create function pg_temp.age_owned_recovery_fixture(
  p_tenant uuid, p_user uuid, p_member uuid, p_operation uuid, p_actor uuid,
  p_marker uuid, p_intent_digest text, p_native_token_hash text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_user auth.users%rowtype;
  v_member public.tenant_memberships%rowtype;
  v_operation public.membership_admin_operations%rowtype;
  v_intent admin_recovery_private.intents%rowtype;
  v_new_user auth.users%rowtype;
  v_new_intent admin_recovery_private.intents%rowtype;
  v_user_json jsonb;
  v_intent_json jsonb;
  v_roles jsonb;
  v_sessions jsonb;
  v_audit jsonb;
  v_other_users jsonb;
  v_other_intents jsonb;
  v_n integer;
  v_user_rows integer;
  v_intent_rows integer;
  v_proof jsonb;
begin
  if pg_catalog.current_setting('kopplas_test.recovery_owned_isolated', true) is distinct from 'on'
    or p_intent_digest !~ '^[a-f0-9]{64}$' or p_native_token_hash !~ '^[a-f0-9]{56}$'
    or p_intent_digest is null or p_native_token_hash is null or p_tenant is null or p_user is null
    or p_member is null or p_operation is null or p_actor is null or p_marker is null or p_user = p_actor then
    raise exception 'RENEWAL_FIXTURE_REFUSED';
  end if;
  -- The case is a sole fixture owner in a fresh stack, never a shared/prod dataset.
  select count(*) into v_n from auth.users;
  if v_n > 32 then raise exception 'RENEWAL_FIXTURE_REFUSED'; end if;
  select count(*) into v_n from admin_recovery_private.intents;
  if v_n > 32 then raise exception 'RENEWAL_FIXTURE_REFUSED'; end if;

  select * into strict v_user from auth.users where id=p_user for update;
  select * into strict v_member from public.tenant_memberships where id=p_member for update;
  select * into strict v_operation from public.membership_admin_operations where id=p_operation for update;
  select * into strict v_intent from admin_recovery_private.intents where operation_id=p_operation for update;
  if lower(v_user.email) is distinct from 'era-password-admin-reset-20261207@example.test'
    or v_user.raw_app_meta_data->>'kopplas_renewal_fixture' is distinct from p_marker::text
    or v_user.email_confirmed_at is null or coalesce(v_user.encrypted_password,'') = ''
    or v_user.recovery_token is distinct from p_native_token_hash
    or v_user.recovery_sent_at is null or v_user.recovery_sent_at > v_now
    or v_user.recovery_sent_at < v_now - interval '5 minutes'
    or v_member.tenant_id <> p_tenant or v_member.user_id <> p_user
    or v_member.role <> 'tenant_admin' or v_member.status <> 'active'
    or lower(v_member.invited_email) is distinct from 'era-password-admin-reset-20261207@example.test'
    or v_operation.actor_user_id <> p_actor or v_operation.tenant_id <> p_tenant
    or v_operation.membership_id <> p_member or v_operation.action <> 'reset'
    or v_operation.outcome <> 'succeeded' or v_operation.superseded_at is not null
    or v_intent.tenant_id <> p_tenant or v_intent.membership_id <> p_member or v_intent.user_id <> p_user
    or v_intent.token_digest is distinct from p_intent_digest
    or v_intent.superseded_at is not null or v_intent.session_id is not null
    or v_intent.confirmation_digest is not null or v_intent.accepted_at is null
    or v_intent.accepted_at > v_now or v_intent.accepted_at < v_now - interval '5 minutes'
    or v_intent.expires_at is distinct from v_intent.accepted_at + interval '1 hour' then
    raise exception 'RENEWAL_FIXTURE_REFUSED';
  end if;
  if (select count(*) from public.tenant_memberships where user_id=p_user and status='active') <> 1
    or not exists(select 1 from public.tenant_memberships
      where tenant_id=p_tenant and user_id=p_actor and status='active' and role='tenant_admin')
    or (select array_agg(role order by role) from public.membership_roles where membership_id=p_member)
      is distinct from array['tenant_admin']::text[] then
    raise exception 'RENEWAL_FIXTURE_REFUSED';
  end if;

  -- Secrets are compared inside PostgreSQL only. No raw row/hash/token is returned.
  v_user_json := to_jsonb(v_user);
  v_intent_json := to_jsonb(v_intent);
  select coalesce(jsonb_agg(to_jsonb(r) order by r.role),'[]'::jsonb) into v_roles
    from public.membership_roles r where r.membership_id=p_member;
  select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb) into v_sessions
    from auth.sessions s where s.user_id=p_user;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.id),'[]'::jsonb) into v_audit
    from public.audit_events a where a.tenant_id=p_tenant;
  select coalesce(jsonb_agg(to_jsonb(u) order by u.id),'[]'::jsonb) into v_other_users
    from auth.users u where u.id<>p_user;
  select coalesce(jsonb_agg(to_jsonb(i) order by i.operation_id),'[]'::jsonb) into v_other_intents
    from admin_recovery_private.intents i where i.operation_id<>p_operation;

  update auth.users set recovery_sent_at=recovery_sent_at - interval '2 hours' where id=p_user;
  get diagnostics v_user_rows = row_count;
  -- Both fields shift together: the existing one-hour table CHECK stays enforced.
  update admin_recovery_private.intents
    set accepted_at=accepted_at - interval '2 hours', expires_at=expires_at - interval '2 hours'
    where operation_id=p_operation and user_id=p_user and tenant_id=p_tenant and membership_id=p_member
      and token_digest=p_intent_digest;
  get diagnostics v_intent_rows = row_count;
  select * into strict v_new_user from auth.users where id=p_user;
  select * into strict v_new_intent from admin_recovery_private.intents where operation_id=p_operation;

  v_proof := jsonb_build_object(
    'kind','RENEWAL_OWNED_EXPIRY_FIXTURE','ageSeconds',7200,'otpSeconds',3600,
    'userRows',v_user_rows,'intentRows',v_intent_rows,
    'status',public.admin_password_recovery_link_status(p_intent_digest),
    'targetUnique',v_user_rows=1 and v_intent_rows=1,
    'nativeTokenSlotMatchesAndPreserved',v_new_user.recovery_token=p_native_token_hash,
    'providerDeadlineElapsed',v_new_user.recovery_sent_at + interval '1 hour' < v_now - interval '30 seconds',
    'appShortDeadlineElapsed',v_new_intent.expires_at < v_now - interval '30 seconds',
    'guidanceStillWithin24Hours',v_new_intent.accepted_at + interval '24 hours' > v_now + interval '21 hours',
    'intentOneHourConstraintPreserved',v_new_intent.expires_at=v_new_intent.accepted_at + interval '1 hour',
    'onlyPermittedTimestampsChanged',
      (to_jsonb(v_new_user)-'recovery_sent_at')=(v_user_json-'recovery_sent_at')
      and (to_jsonb(v_new_intent)-array['accepted_at','expires_at'])=(v_intent_json-array['accepted_at','expires_at'])
      and v_new_user.recovery_sent_at=v_user.recovery_sent_at - interval '2 hours'
      and v_new_intent.accepted_at=v_intent.accepted_at - interval '2 hours'
      and v_new_intent.expires_at=v_intent.expires_at - interval '2 hours',
    'membershipAndRolesPreserved',
      (select to_jsonb(m)=to_jsonb(v_member) from public.tenant_memberships m where m.id=p_member)
      and (select coalesce(jsonb_agg(to_jsonb(r) order by r.role),'[]'::jsonb)=v_roles
        from public.membership_roles r where r.membership_id=p_member),
    'sessionsPreserved',(select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb)=v_sessions
      from auth.sessions s where s.user_id=p_user),
    'operationPreserved',
      (select to_jsonb(o)=to_jsonb(v_operation) from public.membership_admin_operations o where o.id=p_operation)
      and (select coalesce(jsonb_agg(to_jsonb(a) order by a.id),'[]'::jsonb)=v_audit
        from public.audit_events a where a.tenant_id=p_tenant),
    'unrelatedUsersAndIntentsPreserved',
      (select coalesce(jsonb_agg(to_jsonb(u) order by u.id),'[]'::jsonb)=v_other_users from auth.users u where u.id<>p_user)
      and (select coalesce(jsonb_agg(to_jsonb(i) order by i.operation_id),'[]'::jsonb)=v_other_intents
        from admin_recovery_private.intents i where i.operation_id<>p_operation));
  if v_proof->>'status' is distinct from 'SHORT_EXPIRED_PUBLIC_RECOVERY'
    or exists(select 1 from jsonb_each(v_proof) e where e.key=any(array[
      'targetUnique','nativeTokenSlotMatchesAndPreserved','providerDeadlineElapsed','appShortDeadlineElapsed',
      'guidanceStillWithin24Hours','intentOneHourConstraintPreserved','onlyPermittedTimestampsChanged',
      'membershipAndRolesPreserved','sessionsPreserved','operationPreserved','unrelatedUsersAndIntentsPreserved'])
      and e.value is distinct from 'true'::jsonb)
    or v_user_rows<>1 or v_intent_rows<>1 then raise exception 'RENEWAL_FIXTURE_REFUSED'; end if;
  return v_proof;
end;
$$;
