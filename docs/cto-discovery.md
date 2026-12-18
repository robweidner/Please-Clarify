# If I Were Your CTO

The newsletter uses https://robweidner.com/if-i-were-your-cto/ with optional stage values curious, daily, automating, agents and leading. Keep this free path independent of the advanced flow. Do not copy personal answers into URLs.

## Preview and launch

- The new /discovery route is off unless DISCOVERY_ENABLED=1, DISCOVERY_MODEL is an approved OpenRouter model slug and OPENROUTER_API_KEY is set. Use a dedicated capped server key. Never expose these credentials to the client. No automatic model or provider fallback.
- Configure the preview with the correct SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. The Please Clarify database already has the discovery migration and the discovery-mail function. On a different project, install pg_cron, apply the migration, and deploy the function with JWT verification. Its RESEND_API_KEY must allow mail.robweidner.com. Only server requests with the service-role bearer are accepted.
- Use a real Vercel browser session to test BotID and verify that a six-digit code arrives. Test the three questions, a corrected assumption, and the emailed brief. Read the report for unsupported claims. Verify that a missing or redirected homepage falls back to user input. Check that refresh and Resume work. Test delivery failure and retry. Confirm that quick assessment stays accessible throughout.
- After verification, add a link below the Ghost report to the working discovery URL. The interview requests fresh context, with no automatic transfer. Disable the route by removing DISCOVERY_ENABLED and redeploying, and remove the optional link.
- No CRM entry, analytics payload, or advisory email is sent to Rob. A reader can use the existing contact link. The answers, email and homepage excerpt are only in the server-side session. The code is stored as a keyed digest. The AI receives the homepage host, excerpt, description and answers. Never include private client material. Mail and inference services have separate retention policies.
- Code validity is 10 minutes with five verification attempts. Session rows expire an hour after an update and cleanup runs every ten minutes. Expired data may remain in backups. Limits include 120 code attempts and 200 generation attempts globally per rolling counter period of 24 hours. Those are request counts, not a dollar ceiling.
- npm run check includes the offline discovery contract tests. These fixture tests do not prove that paid inference, production bot detection or email delivery is configured.
