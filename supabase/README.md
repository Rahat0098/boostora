# Boostora Supabase workspace

This directory contains Boostora-only PostgreSQL migrations and is intended to connect only to Boostora's dedicated Supabase project.

## Migration order

Apply the SQL files in lexical order:

1. `migrations/20261210000100_core_schema.sql` creates the application data model.
2. `migrations/20261210000200_rls_and_access.sql` enables RLS, grants narrow access, and creates safe read views.
3. `migrations/20261210000300_atomic_wallet_and_requests.sql` adds idempotent order, deposit, refund, and request RPCs.
4. `migrations/20261210000400_order_target_validation_and_idempotency.sql` hardens target and replay checks.
5. `migrations/20261210000500_service_platform_target_matching.sql` adds explicit service platform matching.
6. `migrations/20261210000600_provider_campaign_tracking.sql` adds provider mappings, campaign/run tracking, and atomic campaign creation.

Use Supabase CLI migration tracking (`supabase link` then `supabase db push`) as the production deployment path. A manual SQL Editor application must run the files in order; because that does not automatically record CLI migration history, reconcile the migration history before later using `db push`. Do not apply these migrations to another application's Supabase project.

## Manual Supabase configuration

- Create a dedicated Supabase project and set its URL and publishable key in Boostora's ignored `.env.local`.
- Configure Auth email confirmation, allowed redirect URLs, and rate limits for the production domains.
- Bootstrap the first admin only after that admin has signed up: in the Supabase SQL Editor, update that user's `public.profiles.role` to `admin` by their verified auth user UUID. Signup metadata cannot assign staff or admin roles.
- Store each provider credential as a server-side Edge Function secret. `provider_connections.secret_name` stores only the secret's environment-variable name, never its value. Do the same for payment gateway secrets.
- Payment webhooks must authenticate and verify the gateway signature in a server-side function before calling `confirm_deposit`. Never expose a Supabase secret/service-role key or provider/payment credential in a `VITE_` variable.
- Insert provider definitions, connections, and service catalog rows through trusted server-side code or the Supabase SQL Editor. Customer catalog reads use `customer_services`, which omits provider identifiers, provider cost, and provider metadata.
- Deploy `functions/admin-provider-catalog` and `functions/process-provider-run` only after reviewing the adapter and running migration 006 in a disposable database. Add `SUPABASE_URL`, `SUPABASE_ANON_KEY` (or `SUPABASE_PUBLISHABLE_KEY`), and `SUPABASE_SERVICE_ROLE_KEY` as Supabase Edge Function runtime secrets; these values are server-side only.
- Deploy `functions/sync-provider-status` for admin-triggered status refreshes. It accepts up to 100 internal tracking record IDs and currently requests each provider order individually to preserve exact ID/status association.
- For each provider connection, set `secret_name` to the provider-key secret name, configure `authentication_method`, and select a request format only after verifying the provider documentation. The integration rejects `unverified` request formats. For SMMSun, `SMMSUN_API_KEY` is an example secret reference name; configure the actual key only in Edge Function secrets. Set `BOOSTORA_PROVIDER_WORKER_SECRET` for the internal order worker. Never send it to the browser.
- Invoke `process-provider-run` from a trusted scheduler after each run's `scheduled_after_minutes`. Its secret-protected endpoint claims each run once. Timeout or unknown outcomes enter reconciliation and are not automatically resubmitted. No scheduler/cron job is configured by this repository yet.
- Provider connections and mappings must be manually approved and enabled. Importing a provider catalog writes only to the admin-only `provider_catalog_entries` table; it does not publish or map services.
- `refill`, `refill_status`, `cancel`, native drip-feed, and SMMSun request encoding need confirmation against current official provider documentation before enabling. The adapter keeps these capabilities unavailable or marks them unknown rather than claiming support.

All wallet amounts and rates use currency minor units (for example, cents or poisha); rates are stored per 1,000 service units. Wallet balance changes are performed only by security-definer RPCs. Ledger corrections must be new compensating entries.
