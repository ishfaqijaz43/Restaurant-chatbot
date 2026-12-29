# TableTalk v0.2.0 — official WhatsApp test integration
This is a **test-only** pilot upgrade to the existing online TableTalk v0.1.0. No production WhatsApp number, customer broadcasts, marketing/utility templates, paid plan or AI API is enabled.

## 1. Update the repository
Stop any running local server. In Termux:
```sh
cd ~/Restaurant-chatbot
git status --short
git pull --ff-only
unzip -o ~/storage/downloads/TableTalk-v0.2.0-WhatsApp-Test-Patch.zip
npm run check
npm test
git add package.json migrations/0002_whatsapp_test.sql src/worker.js src/whatsapp.js public/app.js public/style.css scripts/sqlite-adapter.mjs tests/whatsapp.test.mjs WHATSAPP_TEST_SETUP.md
git commit -m "TableTalk v0.2.0 official WhatsApp test integration"
git push origin HEAD
```
Only the listed files are in the patch. It does not include wrangler.jsonc, the existing database, .data/, application credentials or secrets. If git status shows unrelated changes, stop and review them first. The existing GitHub-connected Cloudflare Worker builds the update. Test-mode messaging remains disabled until the complete configuration is present.

## 2. Prepare the new cloud tables
Open Cloudflare D1 > restaurant-chatbot-db > Console. Paste the contents of migrations/0002_whatsapp_test.sql from the GitHub repository and execute. This creates wa_conversations, wa_inbox, wa_locks and wa_usage without changing any existing tables.
Verify:
```sql
SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'wa_%' ORDER BY name;
```
All four wa_ tables should appear. The existing restaurants, menu, users, orders and login remain unchanged.

## 3. Create Meta's developer test app
At https://developers.facebook.com/apps/ create a new app. Select the use case Connect with customers through WhatsApp (or the WhatsApp product if the UI presents the older flow), then link your business portfolio. Under WhatsApp/API Setup choose Meta's automatically provided test number. Do **not** add a personal or live restaurant number as a sending number. Add and verify your own recipient WhatsApp number through Meta's allowed recipient list. Generate a temporary access token, and note the **test Phone number ID** and API version shown in Meta's example request (vXX.X). In App Settings > Basic, reveal the app secret privately. The API Setup token is typically short-lived; generate a new one when it expires. Do not provide these credentials in chat, screenshots or GitHub.

## 4. Configure the test restaurant
Log in to https://restaurant-chatbot.bytecraft05.workers.dev/. Create or choose one active TEST restaurant and record its unique identifier (slug), e.g. demo-restaurant. Add a few test foods. This pilot only shows the first 20 available items, sorted by category, name and stable ID.

## 5. Configure Cloudflare Worker secrets
Generate a random webhook verification key privately:
```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```
In Workers & Pages > restaurant-chatbot > Settings > Variables and Secrets, create each of the following as a Secret (even the non-sensitive configuration, so it stays outside the repository). Use the exact values specified:
- WA_VERIFY_TOKEN: the random key you generated
- WA_APP_SECRET: your Meta App Secret
- WA_ACCESS_TOKEN: temporary Meta test access token
- WA_TEST_PHONE_NUMBER_ID: Meta's test Phone number ID, digits only (not the displayed phone number)
- WA_TEST_RECIPIENTS: your verified test recipient number(s) including country code, digits only, comma-separated without +; one to five numbers
- WA_TEST_RESTAURANT_SLUG: the test restaurant's exact identifier
- WA_GRAPH_VERSION: exact API version from Meta's example request (vXX.X, not the example placeholder)
- WA_TEST_ENABLED: false initially

Save/deploy the secrets. Do not paste credentials into a command or URL. Do not set real restaurant numbers or billing information. Use Meta's actual test sender only; the app cannot independently prove that an ID belongs to a Meta sandbox number.

## 6. Set up the webhook
In the Meta WhatsApp Configuration/Webhooks section:
- Callback URL: https://restaurant-chatbot.bytecraft05.workers.dev/webhooks/whatsapp
- Verify token: the exact value of WA_VERIFY_TOKEN
- Subscribe to the messages webhook field (and ensure the test WhatsApp Business Account is associated with the app).
The callback verification works even when WA_TEST_ENABLED is false. After Meta's verification and subscription succeed, deploy WA_TEST_ENABLED=true in Cloudflare. In TableTalk super admin, refresh the WhatsApp test panel. The status is configuration only; real delivery must be verified on your device.

## 7. Test through WhatsApp
From your verified recipient, send MENU to Meta's provided test sender. You should receive a menu reply. Send ADD 1 2, CART, CHECKOUT, TAKEAWAY (or DELIVERY and a fictional address), a fictional customer name, then CONFIRM. The order should appear in your selected restaurant's Orders screen marked WHATSAPP TEST. Do not prepare anything. Send a duplicate webhook event only in automated tests; no real resend is needed.

## 8. Safety and troubleshooting
- No outbound messages are sent unless full test configuration is enabled, the incoming signed Meta event's phone number ID matches, and its sender is in the verified-recipient allowlist.
- Max 100 reply attempts per UTC calendar month for the configured test number; reservations count even if a send fails. Text replies only, only within 23 hours of signed incoming message timestamp; no templates or unsolicited messages. The Meta test sender is required to keep this pilot free. This local cap is not a guarantee of zero Meta charges if someone deliberately configures a live number.
- Each Meta message ID is durably claimed before a reply attempt. Retries do not duplicate sends or orders. In ambiguous failures a reply may be lost rather than retried automatically; customer can send MENU again. Per-recipient leases prevent overlapping state changes.
- The administrator panel shows recent webhook outcomes. 'replied' means Graph API accepted the send, not proof a handset received it. 'failed' can mean expired token, rejected API request, network or processing failure; 'quota' means local reply cap reached; 'processing' after a crash is treated as uncertain and not automatically resent.
- Any time you want to stop all automatic messages, change WA_TEST_ENABLED to false and redeploy.
- Unit/integration tests run against the local D1-compatible SQLite adapter and a fake Meta API; real Meta webhook, Worker runtime and delivery are not yet verified. Production requires full security review, reliable ordered queue/outbox, retry/reconciliation, data retention, backup and monitoring, per-restaurant credentials/onboarding, authorized account mapping, billing and appropriate Meta Tech Provider approval. The pilot intentionally routes one Meta test number to one restaurant, not multiple live numbers.
