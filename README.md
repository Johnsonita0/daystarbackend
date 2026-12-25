# Daystar Connect API

The Node.js API for Daystar Connect. Vercel rewrites every `/api/v1` request
through one serverless function, which dispatches requests to the matching API
route.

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
- `GET /api/v1/realtime/config` for the public Supabase Realtime connection settings
- `GET /api/v1/dashboard`
- `GET /api/v1/businesses` with optional `search` and `category` query values
- `POST /api/v1/business-submissions`
- `POST /api/v1/member-applications` for the public application-only form
- `GET /api/v1/content?type=sermon|sunday_school|devotional|announcement`
- `GET /api/v1/live-stream` and `GET /api/v1/advertisements`
- `GET /api/v1/landing-content` and `POST /api/v1/visitor-plans`
- Admin-only member search, account creation, and profile updates at `/api/v1/admin/members`
- Admin-only member password and lock PIN updates at `/api/v1/admin/members/:id/password` and `/api/v1/admin/members/:id/pin`; password updates require a new password at the member’s next sign-in, and PINs are salted and hashed
- Admin-only landing page editing, image uploads, visit planner responses, replies, and archiving
- Admin-only CSV member account import at `/api/v1/admin/members/import`
- Admin-only application review at `/api/v1/admin/member-applications`
- Admin-only signed sermon uploads at `/api/v1/admin/sermon-upload`
- First-login password setup at `/api/v1/auth/change-password`
- Member profile photos and private personal galleries at `/api/v1/profile`
- Signed-in member and worker ID card details at `/api/v1/profile/id-card`
- Signed-in in-app notifications at `/api/v1/notifications`
- Media department service photos and member saves at `/api/v1/service-photos`
- Admin-only department and membership management at `/api/v1/admin/departments`
- Worker weekly Evangelism reports, admin review, contact actions, and CSV/PDF exports
- Admin birthday SMS settings and manual messages; member SMS opt-in preferences
- Signed-in birthday discussions at `/api/v1/birthdays/:celebrantId/community`, with comments, replies, reactions, and recent comments
- Signed-in private department and interest-group chat rooms at `/api/v1/community/rooms`; administrators assign Men, Women, and Youth group membership and page through group rosters
- Administrator and department-head chat moderation, with department-room access following department membership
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

Configure `PAYSTACK_SECRET_KEY` in the backend to enable bank-list lookup and
live account-name verification for the Offering accounts feature. Apply
`supabase/offering_accounts.sql` after the existing migrations. Only
administrators can add or hide Offering accounts; Paystack must resolve both
the account number and account name before an account is published.

Apply `supabase/main.sql`, then run `supabase/admin_login_grants.sql` and
`supabase/admin_management.sql` in the Supabase SQL Editor. Ensure `main` is
also listed under **Project Settings → API → Exposed schemas**. The first
migration makes non-admin profiles pending by default without changing
existing active profiles; the management migration adds membership
applications, first-login password flags, sermon metadata, photo galleries,
and Storage buckets with image and media size limits.

After applying `admin_management.sql` and `department_operations.sql`, run
`supabase/department_head_assignment.sql` to enable safe Head appointments and
replacement. Run `supabase/community_chats.sql` to create private chat rooms;
department rooms follow department memberships, while administrators manually
assign members to Men, Women, and Teenagers & Youth rooms. After applying all
feature migrations, including `community_chats.sql`, run
`supabase/app_realtime.sql` to broadcast data-change notifications to connected
clients. The broadcast contains table names and operation types only; clients
reload changed data through the authenticated API. Re-run the realtime script
after adding new tables to the `main` schema.

To persist birthday comment/reply and chat notifications for each recipient,
run `supabase/app_notifications.sql` after `supabase/app_realtime.sql`. The
in-app bell loads and marks notifications through the authenticated API; direct
anonymous and authenticated table access remains disabled. Apply
`supabase/push_notifications.sql` and configure the Web Push VAPID environment
variables as well to deliver the same events to opted-in devices. The
notifications migration installs its own realtime trigger; no further realtime
script run is needed for this table.

Before deploying the worker-ID, landing-page editor, and visit-planner features,
run `supabase/feature_updates.sql` in the Supabase SQL Editor after the existing
migrations. It adds worker IDs, landing content storage, visitor requests and
reply tracking, and the public `landing-media` bucket. This migration must be
applied before deploying code that reads `user_profiles.worker_id`.

To enable image attachments on announcements, run
`supabase/announcement_images.sql` after `supabase/feature_updates.sql`. It
updates the parish-content constraint to allow JPEG, PNG, and WebP files from
the existing public `landing-media` bucket.

To enable celebrant-specific birthday discussions, run
`supabase/birthday_community.sql` in the Supabase SQL Editor after
`supabase/main.sql`. Discussion data is accessed through the authenticated
backend using the service role; direct anonymous and authenticated table access
is disabled by row-level security and grants. Then run
`supabase/birthday_reaction_summary.sql`; it aggregates reaction counts in
Postgres so each community read returns a bounded summary instead of thousands
of individual reaction rows.

To enable private birthday reminders, run `supabase/birthdays.sql` after
`supabase/main.sql`. Members and workers can manage their own birthday in
My Profile; administrators can manage member and worker birthdays. Configure
`CRON_SECRET` in Vercel and the backend environment to enable the daily
midnight (Africa/Lagos) branded birthday email. The recipient's profile photo
is included when available. Birthday email delivery uses the existing Resend
configuration; an email address is required. The migration also creates the
delivery log used to prevent duplicate annual messages. The cron calls the
admin birthdays route using the `CRON_SECRET` bearer token.

The birthday migration also adds the separate optional `birthday_photo_url`
field. If `birthdays.sql` was already applied, run the updated migration again
to add this field. Member and worker dashboards show only the celebrant's name,
photo, and day/month; the birth year remains private.

Before deploying the inactivity lock screen, run `supabase/lock_screen_pins.sql`
in the Supabase SQL Editor. It adds the first-login PIN setup flag and the
private PIN hash table. PINs are salted and hashed by the backend; only the
service role can read or update PIN records. The migration must be applied
before users complete first-login password setup.

Before deploying the Senior Pastor and Pastoral Team department features, run
`supabase/pastoral_roles.sql` after
`supabase/admin_management.sql` and `supabase/department_operations.sql`.
The migration adds the Pastoral Team account role, adds the Senior Pastor,
Assistant Pastor, Deacon, Deaconess, Secretary, Financial Secretary, and
Treasurer department positions, creates the Pastoral Team department, and
assigns the active Senior Pastor as Senior Pastor and the active Pastoral Team
account as Assistant Pastor. Re-running it keeps one Pastoral Team department
and one Senior Pastor assignment, preferring the assigned Senior Pastor with a
phone number for the public pastoral contact card.

Before deploying inventory and parish finance, run
`supabase/inventory_finance.sql` after `supabase/pastoral_roles.sql`. It creates
the inventory item, update, requisition, and finance entry tables. Workers
submit inventory updates and requisitions; Senior Pastor and Pastoral Team
accounts review requests with comments. Senior Pastor and Pastoral Team
accounts can also submit requisitions and manage the income/expense report.

Run `supabase/password_setup_links.sql` in the Supabase SQL Editor before
deploying password setup links. Welcome emails contain a single-use link that
expires after three days; only its SHA-256 hash is stored. The privately shared
temporary password continues to work until the member sets a new password.

To enable BulkSMS Nigeria birthday SMS and weekly Evangelism reports, apply
`supabase/birthday_sms.sql` after `supabase/birthdays.sql` and
`supabase/department_operations.sql` after `supabase/admin_management.sql`.
For the annual Christmas and New Year SMS and email campaigns, apply or
re-apply `supabase/seasonal_sms.sql`. It creates idempotency logs for both
channels. The Vercel crons send the configured greeting at midnight WAT on
December 25 and January 1. Seasonal email uses the verified Resend sender and
the shared church-branded template with festive Christmas lights; the admin
Bulk SMS page also previews the unique valid email count and allows a
confirmed send on the campaign date. Each profile with a unique, valid email
address receives one separate message.
The department operations migration adds the editable department menus and
weekly Evangelism report table. To enable department affiliation requests and
Head of Department roster controls, also apply
`supabase/department_affiliation.sql` after `supabase/admin_management.sql`.
Administrators appoint Heads in department management; Heads can review
requests for their department and manage its active worker roster.

Configure `BULKSMSNIGERIA_API_TOKEN` and an approved
`BULKSMSNIGERIA_SENDER_ID` (3 to 11 characters) in the backend environment.
Keep the API token server-side and never add it to frontend configuration.
Set `BULKSMSNIGERIA_SANDBOX=true` to simulate sends without delivering SMS or
charging the wallet; leave it false for production. SMS preference defaults to
enabled for all profiles, and users can turn it off from My Profile. Admins can
edit the automatic birthday message and enable daily messages to active
accounts whose SMS preference is enabled. Admins and pastoral-team users can
also send a one-time bulk message across all roles and statuses to all profiles,
regardless of SMS preference. Christmas and New Year campaign messages also go
to all profiles. The dashboard previews the unique recipient count and requires
confirmation before the provider is called; profiles without a valid phone
number and duplicate numbers are excluded. SMS is sent through the corporate
route. The SMS cron runs daily at 09:00 WAT (08:00 UTC), using the existing
`CRON_SECRET`. Automatic sending remains unavailable until BulkSMS Nigeria is
configured.

All active workers submit one Evangelism report per Monday-start week,
including a no-activity report. Administrators can review reports, follow up
with workers, and export the selected week as PDF or CSV.

Disable public user sign-up in **Authentication → Settings → User Signups**,
while keeping the required email/phone password sign-in providers enabled.
`/register` stores an application only; it does not create an Auth user or
dashboard. An administrator must approve an application or create an account
directly. The backend then creates a Supabase Auth user with a generated
temporary password, activates the profile, and returns that password only to
the authenticated administrator once. The administrator must share it
privately with the member; on first sign-in, the member must choose a new
password before accessing the workspace. Keep `SUPABASE_SERVICE_ROLE_KEY`
private on the backend.

Configure `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` in the backend
environment to send branded account welcome, password-change, visit-planner
reply, birthday, and seasonal emails. All of these application-generated
messages use the shared Resend sender. Set `PUBLIC_APP_URL` to the deployed
frontend origin if it differs from the default. Temporary passwords are never included in email;
admins share them privately through the member credentials workflow. Email
delivery status is shown in the admin UI when sending is unavailable.

To send Supabase Auth messages (including passwordless sign-in codes) through
Resend too, configure a custom SMTP provider in the Supabase project's
Authentication settings: use `smtp.resend.com` as the host, `resend` as the
username, the Resend API key as the SMTP password, and a sender address on the
verified domain. Keep the API key only in Vercel's backend environment and
Supabase's SMTP secret field; do not commit it or put it in frontend settings.

Passwordless sign-in uses Supabase Auth OTP. Configure the Supabase email
template to display `{{ .Token }}` and configure an SMS provider if phone-code
sign-in is required. Workers can sign in with their generated `DSW-` ID, email,
or phone number.

Administrators can copy the `/register` application link from **Members** and
share it with prospective members. For bulk provisioning, upload a CSV with
`displayName,email,phone,role` columns (role is optional and defaults to
`member`), up to 50 rows and 64 KB per file. Each row needs a full name and an
email address or international phone. Valid rows are provisioned with temporary passwords; the admin downloads the
generated credentials CSV and shares each login privately. Worker accounts
include a stable worker ID in the CSV. Failed and skipped rows are listed in
the import report. If Resend is configured, the account holder receives a
branded welcome email without a password.

Sermons may be uploaded directly to Supabase Storage (audio/video, maximum
50 MB) or linked from Google Drive. Google Drive files must be shared with
“Anyone with the link” for playback and downloads to work for members. The
bucket is public so published audio/video can play and download across
devices; do not upload private or restricted recordings. All admin management
routes require a verified active admin session and the backend service-role
key. Department Head and Executive are positions inside a department; they do
not grant global account privileges. YouTube and public Facebook streams can
be embedded; Instagram Live is presented as an external link because Instagram
does not provide a dependable public live iframe embed.

Members can set a profile photo and upload photos to a private personal
gallery. Personal gallery images are served with short-lived signed URLs.
Service photos are published by active members of a department named `Media`
(or an administrator); all active members can save those photos to their
account, where saved items appear in the dashboard carousel. Profile and
service photos are public parish content; private member gallery uploads are
not. The `profile-photos` and `service-gallery` buckets are public; the
`member-gallery` bucket is private. All three accept JPEG, PNG, and WebP files
up to 10 MB per image.

New Auth users receive a profile automatically, but profiles remain pending
until an administrator provisions and activates the account. The designated
administrator ID `984d3145-f7d1-445c-ab98-ff089a09c595` is granted the admin
role by `supabase/main.sql`; applying that script updates an existing profile
or assigns the role when that Auth user is created later.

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
function.
