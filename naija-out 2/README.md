# Naija Out — Stage 2.4 Admin Dashboard

Responsive event-discovery website for Lagos and Abuja, connected to Supabase, with a private administrator dashboard.

## Included
- Existing Naija Out public homepage and event discovery filters.
- Public event feed backed by Supabase.
- Private `/admin.html` sign-in and dashboard.
- Admin role check against `public.profiles` before dashboard access.
- Event overview, search, status filters, create, edit, verify/publish, unpublish and delete actions.
- Nigeria / West Africa Time (WAT, UTC+1) handling for event dates.
- No Supabase secret or service-role key in browser code.

## Supabase setup expected
This frontend uses the existing Naija Out Supabase project and its existing tables:
- `public.events` (primary key `id`)
- `public.profiles` (the signed-in administrator must have `role = 'admin'`)

The authenticated role must have the existing admin-only RLS policies for event insert, select, update and delete. The signed-in user must be able to read their own profile row to confirm their admin role. Public event reads must remain restricted to published and verified events.

The browser uses the Supabase publishable key. Never put a Supabase secret/service-role key in this folder.

## Admin access
After deployment, open:

`https://YOUR-SITE-DOMAIN/admin.html`

Sign in with the authorised Supabase Auth email and password. The dashboard checks the user's profile role and refuses access unless it is `admin`.

New events are saved as `draft` with `pending` verification. Drafts may be saved before an official source URL is available. An administrator must provide a valid official source URL and explicitly confirm that the source and event details have been checked before the dashboard can verify and publish an event. Editing a published event returns it to draft/pending so it can be reviewed again.

## Deploy to Netlify
Upload the contents of the `naija-out` folder (the folder containing `index.html`, `admin.html`, `styles.css`, `script.js`, and `admin.js`) to the existing Naija Out Netlify site. Do not create a new site unless you intentionally want a different domain.

## Security notes
- The admin page is not protected merely because its URL is obscure. Authentication, role checks and Supabase Row Level Security are the actual protections.
- The publishable key is designed for browser use; database permissions and RLS must remain correctly configured.
- Never share or embed a database password, Supabase secret key or service-role key.
