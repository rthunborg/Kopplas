-- ADR-B010: an expiring read-only pairing operation on the existing RPC.
-- Apply against the effective function after all request/recovery amendments.
-- CREATE OR REPLACE below preserves the existing owners, grants and attributes.
do $migration$
declare
  v_reader text;
  v_rpc text;
  v_before text;
  v_after text;
  v_reader_owner oid;
  v_reader_acl aclitem[];
  v_rpc_owner oid;
  v_rpc_acl aclitem[];
begin
  select pg_get_functiondef(p.oid), p.proowner, p.proacl
    into v_reader, v_reader_owner, v_reader_acl
    from pg_proc p where p.oid='public.provisioning_attestation_secret(text)'::regprocedure;
  select pg_get_functiondef(p.oid), p.proowner, p.proacl
    into v_rpc, v_rpc_owner, v_rpc_acl
    from pg_proc p where p.oid='public.provision_tenant(text,jsonb)'::regprocedure;
  if v_reader_owner is distinct from 'postgres'::regrole::oid
     or v_rpc_owner is distinct from 'provisioning_function_owner'::regrole::oid then
    raise exception 'provisioning pairing function ownership changed';
  end if;
  v_reader := replace(v_reader, E'\r\n', E'\n');
  v_rpc := replace(v_rpc, E'\r\n', E'\n');

  -- The reserved selector contains ':' and cannot be a valid ordinary key ID.
  -- Diagnostic callers may read the current name only, with the same ACL.
  v_before := $old$where ds.name in (
    'tenant_provisioning_attestation_' || p_key_id,
    'tenant_provisioning_attestation_previous_' || p_key_id
  )$old$;
  v_after := $new$where (
    left(p_key_id,16) = 'pairing-current:'
    and substring(p_key_id from 17) ~ '^[A-Za-z0-9_-]{1,64}$'
    and ds.name = 'tenant_provisioning_attestation_' || substring(p_key_id from 17)
  ) or (
    left(p_key_id,16) <> 'pairing-current:'
    and ds.name in (
      'tenant_provisioning_attestation_' || p_key_id,
      'tenant_provisioning_attestation_previous_' || p_key_id
    )
  )$new$;
  if (length(v_reader)-length(replace(v_reader,v_before,'')))/length(v_before) <> 1 then
    raise exception 'provisioning pairing current reader seam changed';
  end if;
  execute replace(v_reader,v_before,v_after);

  -- Insert before the original closed action allow-list. The original actor
  -- parsing, every original action, and every later patch remain intact.
  v_before := $old$  if v_actor is null
     or not public.is_platform_operator()
     or p_action not in ('provision','reconcile','reserve_dispatch','record_requested','record_unknown','record_failed') then$old$;
  v_after := $new$  if p_action = 'verify_signer_pairing' then
    declare
      v_proof jsonb := p_request->'proof';
      v_pair_signature text := p_request->>'signature';
      v_pair_key text;
      v_pair_secret text;
      v_pair_payload bytea := ''::bytea;
      v_field text;
      v_pair_issued timestamptz;
      v_pair_expires timestamptz;
      v_case_start timestamptz;
      v_case_end timestamptz;
      v_pair_matched boolean := false;
    begin
      if v_actor is null or not public.is_platform_operator()
         or jsonb_typeof(p_request) is distinct from 'object'
         or jsonb_typeof(v_proof) is distinct from 'object' then
        raise exception 'provisioning denied' using errcode='42501';
      end if;
      if (select count(*) from jsonb_object_keys(p_request)) <> 2
         or not (p_request ?& array['proof','signature'])
         or (select count(*) from jsonb_object_keys(v_proof)) <> 14
         or not (v_proof ?& array['domain','action','actorUserId','caseId','projectRef',
           'vercelProjectId','deploymentId','gitSha','environment','keyId',
           'caseNotBefore','caseExpiresAt','issuedAt','expiresAt'])
         or exists(select 1 from jsonb_each(v_proof) e where jsonb_typeof(e.value) <> 'string')
         or jsonb_typeof(p_request->'signature') is distinct from 'string'
         or v_pair_signature !~ '^[0-9a-f]{64}$' then
        raise exception 'provisioning denied' using errcode='42501';
      end if;
      if v_proof->>'domain' is distinct from 'kopplas.provisioning.signer-pairing.v1'
         or v_proof->>'action' is distinct from p_action
         or v_proof->>'actorUserId' is distinct from v_actor::text
         or v_proof->>'caseId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
         or v_proof->>'projectRef' !~ '^[a-z]{20}$'
         or v_proof->>'vercelProjectId' !~ '^prj_[A-Za-z0-9]+$'
         or v_proof->>'deploymentId' !~ '^dpl_[A-Za-z0-9]+$'
         or v_proof->>'gitSha' !~ '^[0-9a-f]{40}$'
         or v_proof->>'environment' not in ('production','preview')
         or v_proof->>'keyId' !~ '^[A-Za-z0-9_-]{1,64}$' then
        raise exception 'provisioning denied' using errcode='42501';
      end if;
      v_pair_issued := (v_proof->>'issuedAt')::timestamptz;
      v_pair_expires := (v_proof->>'expiresAt')::timestamptz;
      v_case_start := (v_proof->>'caseNotBefore')::timestamptz;
      v_case_end := (v_proof->>'caseExpiresAt')::timestamptz;
      if v_case_end <= v_case_start or v_case_end > v_case_start + interval '30 minutes'
         or statement_timestamp() < v_case_start or statement_timestamp() >= v_case_end
         or v_pair_issued < v_case_start or v_pair_issued > statement_timestamp() + interval '5 seconds'
         or v_pair_issued < statement_timestamp() - interval '2 minutes'
         or v_pair_expires <= statement_timestamp() or v_pair_expires <= v_pair_issued
         or v_pair_expires > v_pair_issued + interval '2 minutes' or v_pair_expires > v_case_end then
        raise exception 'provisioning denied' using errcode='42501';
      end if;
      foreach v_field in array array[
        v_proof->>'domain',v_proof->>'action',v_proof->>'actorUserId',v_proof->>'caseId',
        v_proof->>'projectRef',v_proof->>'vercelProjectId',v_proof->>'deploymentId',v_proof->>'gitSha',
        v_proof->>'environment',v_proof->>'keyId',v_proof->>'caseNotBefore',v_proof->>'caseExpiresAt',
        v_proof->>'issuedAt',v_proof->>'expiresAt'
      ] loop
        v_pair_payload := v_pair_payload || convert_to(octet_length(convert_to(v_field,'UTF8'))::text || ':' || v_field,'UTF8');
      end loop;
      v_pair_key := v_proof->>'keyId';
      v_pair_secret := public.provisioning_attestation_secret('pairing-current:' || v_pair_key);
      if v_pair_secret is not null and octet_length(convert_to(v_pair_secret,'UTF8')) >= 32 then
        v_pair_matched := v_pair_signature = encode(extensions.hmac(v_pair_payload,convert_to(v_pair_secret,'UTF8'),'sha256'),'hex');
      end if;
      return jsonb_build_object(
        'matched',v_pair_matched,'caseId',v_proof->>'caseId','projectRef',v_proof->>'projectRef',
        'vercelProjectId',v_proof->>'vercelProjectId','deploymentId',v_proof->>'deploymentId',
        'gitSha',v_proof->>'gitSha','environment',v_proof->>'environment','keyId',v_pair_key,
        'caseNotBefore',v_proof->>'caseNotBefore','caseExpiresAt',v_proof->>'caseExpiresAt'
      );
    exception when others then
      raise exception 'provisioning denied' using errcode='42501';
    end;
  end if;

  if v_actor is null
     or not public.is_platform_operator()
     or p_action not in ('provision','reconcile','reserve_dispatch','record_requested','record_unknown','record_failed') then$new$;
  if (length(v_rpc)-length(replace(v_rpc,v_before,'')))/length(v_before) <> 1 then
    raise exception 'provisioning pairing RPC action seam changed';
  end if;
  execute replace(v_rpc,v_before,v_after);
  if exists(select 1 from pg_proc p where p.oid='public.provisioning_attestation_secret(text)'::regprocedure
      and (p.proowner is distinct from v_reader_owner or p.proacl is distinct from v_reader_acl))
     or exists(select 1 from pg_proc p where p.oid='public.provision_tenant(text,jsonb)'::regprocedure
      and (p.proowner is distinct from v_rpc_owner or p.proacl is distinct from v_rpc_acl)) then
    raise exception 'provisioning pairing owner or grants changed';
  end if;
end $migration$;
