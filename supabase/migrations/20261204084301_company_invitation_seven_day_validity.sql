-- Forward-only application invitation policy. Existing rows/ACLs/Auth expiry remain unchanged.
-- Old app ABI hint is accepted; only a genuinely fresh upgraded issue is discriminated.
-- One atomic catalogue amendment; drift refuses instead of copying old authority bodies.
do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('public.admin_prepare_membership_invitation(uuid,text,text[],uuid,text,timestamptz)'::regprocedure) into v_definition;
  v_definition := replace(v_definition, E'\r\n', E'\n');

  -- ordinary finite compatibility hint
  v_old := $before$or nullif(p_token_hash, '') is null or p_expiry <= statement_timestamp() then$before$;
  v_new := $after$or nullif(p_token_hash, '') is null or p_expiry is null or not isfinite(p_expiry)
     or p_expiry <= statement_timestamp() then$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 1 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  -- ordinary post replay database issue
  v_old := $before$  -- A resend makes the previous attempt terminal before inserting the replacement.$before$;
  v_new := $after$  -- The compatibility hint never controls the effective lifetime. Replays return above.
  p_expiry := clock_timestamp() + interval '168 hours';
  -- A resend makes the previous attempt terminal before inserting the replacement.$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 2 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  -- fresh ordinary authoritative policy response
  v_old := $before$return jsonb_build_object('membershipId', v_membership_id, 'outcome', 'pending', 'fresh', true);$before$;
  v_new := $after$return jsonb_build_object('membershipId', v_membership_id, 'outcome', 'pending', 'fresh', true,
    'invitationPolicy','seven_day_v1',
    'expiresAt',to_char(p_expiry at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 3 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;

  select pg_get_functiondef('public.provision_tenant(text,jsonb)'::regprocedure) into v_definition;
  v_definition := replace(v_definition, E'\r\n', E'\n');

  -- first admin single deadline variable
  v_old := $before$  v_expected_outcome text; v_operation_action text; v_is_renewal boolean := false;$before$;
  v_new := $after$  v_expected_outcome text; v_operation_action text; v_is_renewal boolean := false;
  v_invitation_expires_at timestamptz;$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 4 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  -- first admin initial issue clock
  v_old := $before$    insert into public.tenant_memberships(tenant_id,role,status,invited_email,invited_at,invitation_expires_at)$before$;
  v_new := $after$    v_invitation_expires_at := clock_timestamp() + interval '168 hours';
    insert into public.tenant_memberships(tenant_id,role,status,invited_email,invited_at,invitation_expires_at)$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 5 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  -- first admin initial membership deadline
  v_old := $before$values(v_tenant,'tenant_admin','invited',v_att->>'firstAdminEmail',statement_timestamp(),statement_timestamp()+interval '24 hours') returning id into v_membership;$before$;
  v_new := $after$values(v_tenant,'tenant_admin','invited',v_att->>'firstAdminEmail',statement_timestamp(),v_invitation_expires_at) returning id into v_membership;$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 6 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  -- first admin explicit initial invitation deadline
  v_old := $before$insert into public.tenant_provisioning_invites(tenant_id,membership_id,token_hash,normalized_email,role)
      values(v_tenant,v_membership,'',v_att->>'firstAdminEmail','tenant_admin');$before$;
  v_new := $after$insert into public.tenant_provisioning_invites(tenant_id,membership_id,token_hash,normalized_email,role,expires_at)
      values(v_tenant,v_membership,'',v_att->>'firstAdminEmail','tenant_admin',v_invitation_expires_at);$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 7 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  -- expiry authority after blocking locks
  v_old := $before$if v_invite.dispatch_generation >= 3 or v_invite.expires_at <= statement_timestamp()
       or v_membership_row.invitation_expires_at <= statement_timestamp() or v_membership_row.status = 'expired' then$before$;
  v_new := $after$if v_invite.dispatch_generation >= 3 or v_invite.expires_at <= clock_timestamp()
       or v_membership_row.invitation_expires_at <= clock_timestamp() or v_membership_row.status = 'expired' then$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 8 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  -- each fresh accepted dispatch lifetime
  v_old := $before$    -- Membership and capability expiry belong to the same new invitation generation.
    -- Existing pending-reservation guard runs before renewal; provider work remains post-commit.
    if v_is_renewal then
      v_invite.expires_at := statement_timestamp() + interval '24 hours';
      update public.tenant_memberships set invitation_expires_at=v_invite.expires_at,status='invited'
        where id=v_invite.membership_id and tenant_id=v_tenant;
      update public.tenant_provisioning_invites set expires_at=v_invite.expires_at where tenant_id=v_tenant;
    end if;
    v_reservation := gen_random_uuid();$before$;
  v_new := $after$    -- Only a fresh authorized dispatch reaches here; guards and renewal approval precede it.
    -- The committed issue clock is shared by membership, invite and new operation.
    -- Provider failure/uncertainty never restores the old token or restarts this clock.
    v_invite.expires_at := clock_timestamp() + interval '168 hours';
    update public.tenant_memberships set invitation_expires_at=v_invite.expires_at,status='invited'
      where id=v_invite.membership_id and tenant_id=v_tenant;
    update public.tenant_provisioning_invites set expires_at=v_invite.expires_at where tenant_id=v_tenant;
    v_reservation := gen_random_uuid();$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 9 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  -- fresh first admin authoritative policy response
  v_old := $before$'baselineContentHash',v_att->>'baselineContentHash','approvalGeneration',(v_att->>'approvalGeneration')::integer);$before$;
  v_new := $after$'baselineContentHash',v_att->>'baselineContentHash','approvalGeneration',(v_att->>'approvalGeneration')::integer,
      'invitationPolicy','seven_day_v1');$after$;
  if (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old) <> 1 then
    raise exception '168-hour invitation seam 10 changed';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;

  -- Future default metadata only; never backfill or restore an old invitation.
  alter table public.tenant_provisioning_invites
    alter column expires_at set default (clock_timestamp() + interval '168 hours');
end $migration$;
-- Recipient-only metadata, never acceptance or renewal. Managed Auth ownership
-- cannot be delegated by this migration login. Reuse the established acceptance
-- owner without creating a role, policy, or table/schema grant.
create function public.read_current_membership_invitation(
  p_membership_id uuid, p_token_hash text
) returns jsonb
language sql volatile security definer set search_path = ''
as $reader$
  select jsonb_build_object(
    'deadline', to_char(m.invitation_expires_at at time zone 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'status', case when m.status = 'expired'
        or m.invitation_expires_at <= clock_timestamp()
      then 'expired' else 'current' end
  )
  from auth.users u
  join public.tenant_memberships m
    on m.id = p_membership_id
   and m.status in ('invited', 'expired')
   and lower(trim(m.invited_email)) = lower(trim(u.email))
  join lateral (
    -- Latest unsuperseded issuance BEFORE comparing hash/outcome. An older
    -- matching hash cannot win over a pending/failed replacement.
    -- Equal latest timestamps are ambiguous, never UUID-ordered.
    select o.tenant_id, o.outcome, o.invitation_token_hash,
      count(*) over (partition by o.created_at) as same_issue_time_count
    from public.membership_admin_operations o
    where o.membership_id = m.id
      and o.action in ('invite', 'resend')
      and o.superseded_at is null
    order by o.created_at desc
    limit 1
  ) latest on latest.tenant_id = m.tenant_id
    and latest.same_issue_time_count = 1
    and latest.outcome in ('succeeded', 'uncertain')
    and latest.invitation_token_hash = p_token_hash
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
    and nullif(trim(u.email), '') is not null
    and p_token_hash ~ '^[0-9a-f]{64}$'
    and m.invitation_expires_at is not null
    and isfinite(m.invitation_expires_at);
$reader$;
revoke all on function public.read_current_membership_invitation(uuid, text)
  from public, anon, authenticated, service_role;
alter function public.read_current_membership_invitation(uuid, text)
  owner to postgres;
grant execute on function public.read_current_membership_invitation(uuid, text)
  to authenticated;
