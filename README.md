# Minicloud

Personal file storage using Next.js and Supabase Auth and Storage. Sign in with email
and password. Sessions stay in memory, so refreshing the page requires a new login.
Image, video and audio previews use five-minute bearer links. Anyone with a copied
link can use it until expiry, even after logout. Downloads use the authenticated API.

## Before deploying Phase 1

The old shared password was public. Retire it and change it anywhere it was reused.
A code deployment alone cannot secure the old bucket. Treat earlier uploads as
potentially exposed. Review access logs and back up objects through an administrator
account. Never place service-role or secret keys in the frontend.

1. In a dedicated Supabase project, disable public signup and anonymous sign-in.
   Review existing accounts, enable email/password login and create the intended
   confirmed user in the Auth dashboard. Every regular account gets its own folder.
2. In Storage, create or edit the **minicloud** bucket. Turn Public off and set a
   bucket file size limit of 50 MiB (52,428,800 bytes) or less. Keep it private.
   For an existing installation, remove the old permissive object grants immediately
   after reviewing which buckets they cover. The old guide named them Public read,
   Public upload and Public delete. Public URLs may have been cached.
3. Run [private-storage.sql](supabase/private-storage.sql) in the SQL editor as an
   administrator. It aborts if bucket settings are unsafe. It does not move or
   delete objects. Restrictive policies constrain even overlapping permissive
   policies for this bucket. Only non-anonymous owners can list, read, upload
   and delete their own objects. Updates are blocked.
4. Copy .env.example to .env.local. Set NEXT_PUBLIC_SUPABASE_URL to the project
   HTTPS URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to its publishable or legacy anon
   key. Configure the same values on Vercel and rebuild.
5. Use Node.js 22 or 24. Run `npm ci`, `npm test`, `npm run build` and
   `npm start` (or `npm run dev` for development).

## Verify before cutover

In staging, upload a disposable file as user A. Confirm preview, download and
delete work. Check that a signed URL expires and that a public URL cannot
retrieve it. With a separate user B and again signed out, verify that listing,
downloading, signing and deleting A's object are denied. Verify the server rejects
oversized files. The automated tests use embedded PostgreSQL with simulated
Supabase claims. They do not exercise the hosted Storage API.

## Existing files and rollback

Root-level files from the shared app have no verified account mapping and are
hidden. An administrator should verify ownership, export via the Storage API and
re-upload through the correct account. Compare content and counts before any
cleanup. If rollout fails, take the app offline, keep the bucket private and
retain the restrictive policies and backups. Never restore the public grants.
