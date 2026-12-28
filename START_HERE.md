# TableTalk – Restaurant Chatbot v0.1.0
A standalone, multi-restaurant pilot. TableTalk is a provisional working name, not a registered brand. It is independent of ByteCraft POS.

## Start on Termux (no paid services, no npm packages required)
1. Ensure Node.js 24+ and Git work. Run `node --version`, `git --version`.
2. Check Node's SQLite module with `node -e "require('node:sqlite'); console.log('SQLite ready')"`.
3. From the extracted project directory, run `npm run check` then `npm test`.
4. Run `npm start`. The server listens on 127.0.0.1:8787 only.
5. In your phone browser, open http://127.0.0.1:8787. The console prints a long random first-time setup key. Copy it into the setup screen, choose your admin username (e.g. owner) and a unique password with at least 14 characters. Never share the setup key or password.
6. Register your first test restaurant with its own username and strong password. The WhatsApp number is configuration metadata only.
7. Open that restaurant workspace. Add two or three menu items.
8. Test the conversation: MENU, ADD 1 2, CART, CHECKOUT, DELIVERY or TAKEAWAY, a fictional name/address, CONFIRM.
9. The test order appears under Orders. Accept it, mark preparing, ready, then completed.
10. Sign out and sign in as the restaurant user. You should see only that restaurant. Use the super admin to manage other restaurants.

The local database and setup key are saved in .data/ and excluded from Git. Local data does not automatically sync to the future cloud database. Do not delete .data/ without a backup. This pilot is not a production service; use fictional customer data only.

## GitHub
This package is intended for https://github.com/ishfaqijaz43/Restaurant-chatbot.git. Clone with your configured GitHub authentication, extract the source directly into that repository, and review git status before committing. Do not commit .data/, .env, .dev.vars, access tokens, or database backups.

## Cloudflare deployment (later; not required for local testing)
The Worker and D1 schema are included. Wrangler runs more reliably from desktop/CI than Termux because its native runtime may not support Android. Prepare a **Free** Workers account and create your own D1 database named restaurant-chatbot-db. Use its real database UUID in wrangler.jsonc. From a supported environment with Wrangler:
- npx wrangler login
- npx wrangler d1 migrations apply restaurant-chatbot-db --remote
- npx wrangler secret put SETUP_TOKEN
- npx wrangler deploy

Create a random setup key of at least 32 characters; keep it privately. Configure it as a Worker secret, not a variable committed to source. Open the deployed HTTPS URL to create the first admin. After successful setup, remove SETUP_TOKEN from the deployment. Do not set up a paid plan. Cloudflare limits and Meta costs are independent. Do not bring this pilot into commercial production until the checklist below is complete.

## Implemented in this pilot
- First-time admin setup protected by a random secret.
- Password hashing (PBKDF2), opaque hashed sessions, same-site cookies, rate limits on setup/login.
- Separate restaurant users and scoped database queries.
- Restaurant registration and suspension, menu creation/editing and availability control.
- Guided rules-based chatbot using menu numbers; server-calculated whole PKR prices.
- Delivery fee, takeaway, fictional test customer details, confirmation and order status workflow.
- Local SQLite D1-compatible adapter and automated tests for core flows.

## Before production
This is not live WhatsApp integration, not a certified or security-audited application, and not a finished SaaS. Add official Cloud API onboarding and verified webhooks, reliable message idempotency/ordering, quota and spending controls, production-grade authentication/password recovery and audit logs, data retention/deletion, backup/restore, monitoring, load and concurrency testing, security review, and Workers-runtime tests. Confirm the free plan supports actual cryptographic CPU usage and requests before promising free commercial service. D1 and the local SQLite adapter are not identical; this version was tested on the local adapter only. The simulator intentionally uses limited commands, not generative AI. It supports up to 100 available products in a simulator conversation and displays up to 200 restaurant/menu records, and 100 latest orders per restaurant; add pagination before scale. No live payments, public menus, images, notifications, or Meta approval yet.
