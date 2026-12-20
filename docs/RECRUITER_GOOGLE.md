# Recruiter Google sign-in

The project currently uses synthetic email addresses for username login. The admin-approved Google address is a separate field on the same recruiter account. Supabase manual identity linking preserves the original user ID, password and company. No FastAPI callback or new credentials in Vite are required.

## Deployment gate

Hold production until all checks pass on a hosted staging project with the same Auth configuration.
Run [the read-only preflight](../supabase/tests/recruiter_google_preflight.sql) as the migration role.
Investigate every false result, conflicting trigger or partially applied migration before proceeding.
Metadata checks cannot establish actual Auth behavior or grant permission to modify managed objects.
Compare existing RLS policies and helper definitions against the repository. Never disable RLS or change
Auth table ownership to force installation. These files describe pending migrations. If a prior version
has already run, use a reviewed forward migration instead of reapplying either file.

The password trigger observes changes to the stored password field. It cannot distinguish an
administrator replacement or automatic rehash from a user-initiated change. Never treat the marker
as proof of identity. Check setup on both an existing recruiter and a new recruiter in staging.

## Configure a staging project first

1. Check the migration history. After the existing HI Skill migrations, apply `20261220001300_recruiter_password_setup.sql` if pending, then `20261220001400_recruiter_google.sql` in Supabase SQL Editor. Run each once. The earlier password migration requires a one-time password change for legacy recruiters. The Google migration adds an approval column, a timestamp, an identity trigger, a status RPC and RLS checks. It does not backfill approvals.
2. Deploy the frontend with the new migration. The production host must serve the Vite app on direct requests to `/recruiter/google/callback`.
3. In Google Cloud Console, open **Google Auth Platform**. Configure Branding, support email, Audience and contact email. Choose External for recruiters outside your Workspace. In Testing, list each authorized tester under Audience. Under Data Access request only `openid`, `https://www.googleapis.com/auth/userinfo.email` and `https://www.googleapis.com/auth/userinfo.profile`.
4. Under Clients, create a Web application OAuth client. Authorized JavaScript origins are `http://localhost:5173` and the actual HTTPS frontend origin, without a path. The authorized redirect URI is the Supabase Google provider's callback. For the currently configured hosted project this is `https://ckyinphpqhrvlkgaqmhh.supabase.co/auth/v1/callback`. Use the staging project's own callback for staging.
5. In Supabase Authentication > Sign In / Providers enable **Allow manual linking**. Configure Google with the Web client ID and secret from Google Cloud. Leave nonce verification enabled. Keep email enabled. Never put the Google secret in the repository, browser or app logs.
6. In Authentication > URL Configuration preserve existing student/admin redirects. Add `http://localhost:5173/recruiter/google/callback` and the exact production HTTPS frontend origin followed by `/recruiter/google/callback`. Use the real production frontend origin as the production Site URL. Do not add a wildcard. Publish the Google app when ready for non-test users.

## Enroll and verify

- Sign in as an MFA-verified admin. Under Recruiter accounts select Google email, verify the recipient, and save their exact Google address. Approval is unique after trimming and lowercasing. An address in use by a different Auth account cannot be assigned.
- The recruiter finishes password setup and signs in by username. In Overview choose Connect Google and authenticate with the approved Google account in that same tab. This step proves ownership of both identities. Approval alone cannot create a Google identity.
- Sign out, then choose Continue with Google on `/recruiter/sign-in`. Confirm the original company and profile appear. Reload, sign out, and test password login again.
- Check a different Google account, student, administrator, suspended recruiter and unverified company. Each must fail to access the recruiter dashboard. Test revocation with an active Google session and another tab. RLS must deny company-specific requests immediately. The UI rechecks on focus and every 30 seconds.
- To change an email, save the new approval and connect it from a password session. To revoke it, select Revoke access. This removes Google authorization without deleting Auth identities or disabling passwords. Suspend the account when all login methods must be blocked.
- New Google identity inserts require a verified matching address, a recruiter with completed setup, active status and a verified company. This intentionally blocks new Google signups and new Google links for students/admins project-wide. Existing Google identity updates for those roles are allowed when the account and provider subject are unchanged. Test existing Google sign-ins and password sign-ins including admin MFA in staging.
- Google approval does not move or remove an existing Auth identity. A previously linked address cannot be reassigned to another user through this screen. Do not enable additional OAuth providers without redesigning the provider checks.
- On revocation, RLS checks the current approval on new private requests. Already returned data, in-flight requests, unrelated Auth endpoints and password sessions are outside that guarantee. For a compromise, suspend the account and revoke all sessions using supported Supabase controls. Confirm both refresh and password change behavior in staging.
- Google PKCE uses a separate in-memory client until the status RPC approves the account. Only the pending flow and SDK verifier storage survive the redirect in this tab. Keep the exact SDK version pinned by the lockfile and repeat the verifier test on upgrades. Confirm a rejected callback leaves no new main session and an approved session persists across a reload and refresh.
- The identity trigger can surface as a generic Supabase error before a status reaches the UI. Check Auth Logs for the timestamp without exporting any codes or tokens. If staging fails, leave Google and manual linking off. Do not edit managed Auth rows.
- Run the SQL fixture suites only on disposable test databases. They use simulated identities and sessions. Only the preflight file is intended for read-only production review.

References: [Supabase Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [manual identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking), [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).
