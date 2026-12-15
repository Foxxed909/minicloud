# Minicloud 2.0

Manage files from your phone or desktop. Search, filter, sort, preview, rename,
star, and move files to nested folders. Use **Move** and enter a path such as
**Study/Physics** to create a folder. Trash is recoverable until permanent
deletion. Trashed files still occupy storage. Uploads are limited to 50 MiB per
file. Identical content in active files is skipped using SHA-256.

## Device vault

No account is required. Run the app over HTTPS or localhost. Create a long
unique passphrase and save it somewhere safe. Files and metadata are encrypted
locally with AES-256-GCM using fresh random IVs and a PBKDF2-SHA256 key derived
with 600,000 iterations and a random 16-byte salt. The browser can still see
record counts and approximate sizes. An unlocked device or compromised browser
can expose plaintext. Sessions lock after 15 minutes without input.

**Use Save backup regularly.** Store the encrypted .minicloud archive separately.
To restore, use Restore from backup in an empty browser profile and enter the
original passphrase. Existing vaults cannot be overwritten. There is no password
reset for this mode. Private browsing, browser eviction, clearing storage or
losing your device can erase the only copy. Use the same production hostname
each time. The public app shell supports offline reload after a successful
service worker installation.

Run `npm ci`, `npm run build` and `npm start` with Node 22 or 24.
For tests, run `npm test`, `npx playwright install chromium`, then
`npm run test:e2e`. The cloud browser test runs on a separate mock build
as shown in the check workflow.

## Optional cloud drive

This is a separate storage location. Device vaults never sync automatically.
Cloud objects use Supabase access controls and are readable by the project
administrator. Device vault encryption applies only to local data and backups.

Personal file storage using Next.js and Supabase Auth and Storage. Sign in with email
and password. Cloud sessions persist in browser storage until Lock or 15 minutes of inactivity. On reload the app checks the current user with Supabase before opening the drive. Device keys stay in memory only.
Image, video and audio previews use five-minute bearer links. Anyone with a copied
link can use it until expiry, even after logout. Downloads use the authenticated API.

## Before enabling cloud access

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
4. Run [file-details.sql](supabase/file-details.sql) for private file metadata.
   Copy .env.example to .env.local. Set NEXT_PUBLIC_SUPABASE_URL to the project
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

## Optional single-owner enrollment

For a fresh private project, an alternative to manually creating the account is
to enforce an owner email allowlist in the database before allowing registration.
Keep email confirmation required and anonymous authentication disabled. Verify
the allowlist blocks unrelated addresses and set the Auth site URL to your
production origin. Add the exact HTTPS root URL (including the trailing slash)
to Supabase Auth Redirect URLs. Set `NEXT_PUBLIC_MINICLOUD_SITE_URL` to this
same URL for custom domains. It defaults to `https://minicloud-nine.vercel.app/`.
Only then enable email signup and build with
`NEXT_PUBLIC_MINICLOUD_SETUP=enabled`. This variable displays the setup form.
The database restriction must remain in force independently of the UI.

Choose **Create account**, enter the approved email and a new
password, and confirm the email you requested. Return to the same domain and
sign in. Use **Device** to reopen an existing local vault. Enabling cloud
access never transfers local files.
