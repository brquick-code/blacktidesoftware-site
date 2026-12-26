# Ghost Atlas Social password recovery

The app can keep sending its current callback when it requests a reset. The **Reset password** email template selects a fixed HTTPS address for Ghost Atlas Social and keeps the normal Auth link for other clients. A person can request a reset on a phone and complete it on a computer. Their new password works when they sign in to Social.

## Release order

1. Record the current website deployment and back up the current **Reset password** template and URL allowlist privately. Check for any newly added clients or custom text to preserve.
2. Release the reviewed website revision first. Verify the following URLs return the intended pages on the canonical domain. Check the headers for no storage, no referrer and no framing. Keep session recording, analytics, link rewriting and mail click tracking disabled on the account pages and recovery mail.
   - https://www.blacktidessoftware.com/ghost-atlas/reset-password/
   - https://www.blacktidessoftware.com/ghost-atlas/confirm-account/
   - https://www.blacktidessoftware.com/ghost-atlas/delete-account/
3. In Supabase Authentication → URL Configuration, add the exact reset URL with the trailing slash to the allowed redirects. Preserve existing mobile, administration and web redirects. Do not use a wildcard or add preview hosts. Keep the project-wide Site URL unchanged for this release.
4. In Authentication → Email → Templates → Reset password, apply the body in [reset-password.html](reset-password.html). Keep the subject “Reset your password”. Do not change the signup, magic link, invitation or MFA templates. The local template file does not update Supabase on deployment.
5. With dedicated test accounts, request a fresh email from the website and the installed app. Check the email targets the HTTPS reset page. Open on Android, iPhone and a desktop browser, including a different device from the requesting phone. Verify the password form, a fresh sign-in and rejection of an already used link. Repeat with authenticator verification and an incorrect code. Check that the administration client still follows its normal callback. Keep real emails, credentials, tokens and complete URLs out of reports.
6. Check signup fallback and normal account removal navigation separately. Stop before submitting any real removal request. Existing emails targeting the app still require an installed app. Request a new email to use web recovery.

## Compatibility and rollback

The initial email link carries a single-use hash in the URL fragment. The page removes it from the address bar and submits it to Auth only after the person selects Continue. Older web links can arrive carrying a session instead. Only the access token goes to the dedicated page, where Auth checks the user and enrolled factors. The browser stores no reset session. PKCE codes that belong to another client cannot be exchanged here and get a new-link prompt.

If needed, restore the previous recovery template first. Keep the new pages available until previously issued links have expired. Then remove only the new redirect entry if necessary and roll back the website revision if needed. Changes to unrelated pages, MFA, accounts, signing and mobile release settings are unnecessary.

## Offline checks

From the tests directory run `npm ci`, `npx playwright install chromium` and `npm test`. To use an installed Chromium binary set `CHROMIUM_PATH`. Run `go test template_test.go` to render the email template for each target. The browser tests intercept all HTTP traffic and use synthetic credentials.
