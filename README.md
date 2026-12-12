# Boostora

An independent React, TypeScript, Vite, and Tailwind CSS application for the Boostora SMM reseller SaaS.

## Local setup

1. Install Node.js and pnpm.
2. Run `pnpm install` in this directory.
3. Create a dedicated Supabase project for Boostora. Do not reuse another application's project.
4. Copy `.env.example` to `.env.local` and enter that project's URL and publishable key.
5. Run `pnpm dev` to start the app.

`VITE_` variables are embedded into browser code. Only use the public Supabase URL and publishable key here. Keep Supabase secret keys and the SMMSun API key in a server-side secret store, such as Supabase Edge Function secrets.

## Production direction

- Customer signup, login, logout, password reset, session restoration, and role-gated routes use Supabase Auth. The profile role is read from `public.profiles`; the auth trigger assigns new accounts the `customer` role. Signup metadata is limited to the display name.
- In Supabase Auth, configure the production Site URL and allow the exact `/login` and `/reset-password` redirect URLs for signup confirmation and password recovery. Configure email confirmation and password policy before enabling production signup.
- Customer and admin route gates improve navigation and fail closed, while database RLS remains the authoritative data-access boundary. Keep RLS enabled on all application tables and do not rely on route guards to protect data.
- Use Supabase Auth and Postgres with Row Level Security for user and reseller data.
- Add schema changes as migrations under `supabase/migrations/`.
- Route provider requests through server-side Edge Functions. The browser must never call SMMSun directly or receive its API key.
- Keep customer balances and order transitions authoritative on the server and in transactional database operations.
