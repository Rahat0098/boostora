-- Phase 4C prerequisite (additive): ensure pgcrypto/extensions.digest is available
-- for request_deposit_v2 SHA-256 fingerprinting (Migration 009).
--
-- Safety goals:
-- - Additive and transactional.
-- - Never drop, relocate, or modify an existing extension automatically.
-- - Do not assume CREATE EXTENSION IF NOT EXISTS relocates an existing extension.
-- - Fail clearly when safe installation cannot be guaranteed.

begin;

do $$
declare
  v_ext_schema text;
  v_ext_version text;
  v_digest_regprocedure oid;
  v_owner_has_execute boolean;
  v_current_role text := current_user;
begin
  -- Inspect existing pgcrypto installation (if any) without modifying it.
  select n.nspname, e.extversion
    into v_ext_schema, v_ext_version
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  if v_ext_schema is null then
    -- pgcrypto is not installed. Safe additive install is only attempted in the
    -- expected Supabase "extensions" schema.
    if not exists (select 1 from pg_namespace where nspname = 'extensions') then
      raise exception using
        errcode = '55000',
        message = 'Cannot install pgcrypto for deposit fingerprinting: schema "extensions" does not exist.',
        detail = 'Migration 009 requires extensions.digest(bytea,text). This migration refuses to guess an alternative schema.',
        hint = 'Create/verify the Supabase "extensions" schema and required privileges, then rerun migrations.';
    end if;

    execute 'create extension if not exists pgcrypto with schema extensions';

    select n.nspname, e.extversion
      into v_ext_schema, v_ext_version
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pgcrypto';
  end if;

  if v_ext_schema is distinct from 'extensions' then
    raise exception using
      errcode = '55000',
      message = 'pgcrypto is installed in an unsupported schema for Migration 009 fingerprinting.',
      detail = format(
        'Found pgcrypto in schema "%s" (version %s). Required schema is "extensions". Automatic relocation/drop/modify is intentionally not attempted.',
        v_ext_schema,
        coalesce(v_ext_version, 'unknown')
      ),
      hint = 'Manually reconcile extension placement in a controlled maintenance window, then rerun migrations. Do not relocate automatically.';
  end if;

  -- Verify the exact required function signature exists in the extensions schema.
  v_digest_regprocedure := to_regprocedure('extensions.digest(bytea,text)');
  if v_digest_regprocedure is null then
    raise exception using
      errcode = '55000',
      message = 'Required function signature extensions.digest(bytea,text) was not found.',
      detail = format('pgcrypto is present in schema "%s" (version %s), but the exact signature required by Migration 009 is unavailable.', v_ext_schema, coalesce(v_ext_version, 'unknown')),
      hint = 'Verify pgcrypto installation/signature in the target Supabase environment before creating Migration 009.';
  end if;

  -- Verify the current migration role (and intended SECURITY DEFINER function owner)
  -- can execute the required digest signature.
  v_owner_has_execute := has_function_privilege(v_current_role, 'extensions.digest(bytea,text)', 'EXECUTE');
  if not coalesce(v_owner_has_execute, false) then
    raise exception using
      errcode = '42501',
      message = 'Current migration role lacks EXECUTE on extensions.digest(bytea,text).',
      detail = format('current_user=%s has no EXECUTE privilege on extensions.digest(bytea,text).', v_current_role),
      hint = 'Grant EXECUTE on the required function to the trusted migration/function-owner role before Migration 009.';
  end if;

  raise notice 'pgcrypto prerequisite OK: schema=%, version=%, digest_signature=%, execute_role=%',
    v_ext_schema,
    coalesce(v_ext_version, 'unknown'),
    v_digest_regprocedure::text,
    v_current_role;
end
$$;

commit;
