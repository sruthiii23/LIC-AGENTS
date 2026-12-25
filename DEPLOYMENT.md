# LeadTrack – Deployment Guide (Supabase Cloud + Vercel)

## 1. Create Supabase Cloud Project
1. Sign in to https://supabase.com and create a new PostgreSQL project.
2. Open **SQL Editor** and execute the migrations in exact order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_rpc_functions.sql`
3. Run `supabase/seed.sql` to populate the 8 default stages, 5 products, and 5 lead sources.
4. In **Authentication → Providers**, disable public email sign-ups (`Allow new users to sign up` = OFF).
5. Create initial users via **Authentication → Users** (or Admin Edge Function) and insert matching rows into `profiles`, `development_officers`, and `agents`.

## 2. Configure Environment Variables
Copy `.env.example` to `.env.local`:
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
VITE_APP_NAME=LeadTrack
```
> **Security Rule:** Never expose the `service_role` key in any frontend file or `VITE_*` variable.

## 3. Deploy to Vercel
1. Push the repository to GitHub.
2. Import the repository in Vercel.
3. Framework preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`.
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel **Project Settings → Environment Variables**.
5. Add a `vercel.json` rewrite (included in this repo) so React Router routes resolve properly on refresh.
6. Deploy and verify HTTPS, PWA installation prompt on Android Chrome, and RLS isolation tests across all three roles.
