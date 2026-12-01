# Daystar Connect API

The Node.js API for Daystar Connect. Vercel serves versioned endpoints through
catch-all functions for root, auth, and admin routes under `api/v1/`.

## Local development

```powershell
npm run dev
```

The API listens on port `3000` by default. Copy `.env.example` to `.env` to
override the port or configure CORS and Supabase; the npm start/dev scripts
load that file when it exists. Set the Supabase publishable/anon key in `.env`
for sign-in and the service-role key for server-side database features. Run
the tests with:

```powershell
npm test
```

Without Supabase configuration, local business submissions are stored in
`data/business-submissions.json`. Dashboard and directory sample data is in
`data/`.

## API routes

- `GET /api/v1/health`
- `GET /api/v1/dashboard`
- `GET /api/v1/businesses` with optional `search` and `category` query values
- `POST /api/v1/business-submissions`
- `GET /api/v1/content?type=sermon|sunday_school|devotional|announcement`
- `GET /api/v1/live-stream` and `GET /api/v1/advertisements`
- Admin-only member search/profile updates at `/api/v1/admin/members`
- Admin-only department and membership management at `/api/v1/admin/departments`
- Admin-only parish advert management at `/api/v1/admin/ads`
- Admin-only content publishing at `/api/v1/admin/content`
- Admin-only live stream settings at `/api/v1/admin/live-stream`

Production business submissions require a Supabase-authenticated member
bearer token and configured database storage. The frontend is a separate
repository and must use this API's base URL.

## Vercel and Supabase

Use the repository root as the Vercel project root. Configure
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and
`CORS_ORIGINS` in the Vercel environment. `CORS_ORIGINS` should contain the
deployed frontend origin. Enable phone/password sign-in in Supabase Auth.
Keep the service-role key on the server; never put it in frontend environment
variables.

Apply `supabase/main.sql` to create the database objects, then run
`supabase/admin_login_grants.sql` to expose `main` to PostgREST, reapply the app
grants, and activate the designated admin profile. If the project-level API
settings override the database role setting, also add `main` under
**Project Settings → API → Exposed schemas**. New Auth users receive a member
profile automatically. Accounts are provisioned in Supabase Auth; assign
`worker` or `admin` in `main.user_profiles` after verifying the account. The
designated administrator ID `984d3145-f7d1-445c-ab98-ff089a09c595` is granted
the admin role by `supabase/main.sql`; applying that script updates an existing
profile or assigns the role when that Auth user is created later.

After the first two SQL scripts, apply `supabase/admin_management.sql` to add
parish adverts, published content, departments and positions, and live stream
settings. All admin management routes require a verified active admin session
and the backend service-role key. Department Head and Executive are positions
inside a department; they do not grant global account privileges. YouTube and
public Facebook streams can be embedded; Instagram Live is presented as an
external link because Instagram does not provide a dependable public live
iframe embed.

Authenticated users can read only their own profile. The backend service role
has access to the application tables; only it can execute the business-advert
review function. After applying the SQL, verify the designated admin profile:

```sql
select
  (select id from main.user_profiles
   where id = '984d3145-f7d1-445c-ab98-ff089a09c595') as admin_id,
  (select role from main.user_profiles
   where id = '984d3145-f7d1-445c-ab98-ff089a09c595') as role,
  (select status from main.user_profiles
   where id = '984d3145-f7d1-445c-ab98-ff089a09c595') as status,
  has_schema_privilege('authenticated', 'main', 'USAGE') as authenticated_schema_usage,
  has_table_privilege('authenticated', 'main.user_profiles', 'SELECT') as profile_select_grant;
```

The result should show `admin`, `active`, and both grant checks as `true`. The
matching account must also exist in Supabase Auth with phone/email password
sign-in enabled.

The Vercel configuration includes the backend's JSON data files in its API
functions.
