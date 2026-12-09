# kick.js Express example

A small chat bot built with [`@phxgg/kick.js`](../../packages/kick.js). Log in with Kick, subscribe to your channel's chat, and the bot replies `pong!` whenever someone types `!ping`.

It shows the four pieces most Kick apps need:

| What                                                     | Where                                            |
| -------------------------------------------------------- | ------------------------------------------------ |
| OAuth login with PKCE and state (`client.oauth.*`)       | [`src/auth.routes.ts`](src/auth.routes.ts)       |
| One long-lived `KickClient` per user, with token refresh | [`src/kick.ts`](src/kick.ts)                     |
| Event subscriptions from a dashboard (`client.events.*`) | [`src/web.routes.ts`](src/web.routes.ts)         |
| Verifying webhooks and routing them to `client.on(...)`  | [`src/webhook.routes.ts`](src/webhook.routes.ts) |

## Requirements

- Node.js 24+
- MongoDB (local or Atlas): stores each user's Kick tokens, so the bot keeps working while nobody is logged in and after restarts
- A public HTTPS URL for webhooks, since Kick can't reach `localhost`. For local development, use a tunnel such as `cloudflared tunnel --url http://localhost:3000` or `ngrok http 3000`.

## Setup

1. Create an app at [kick.com/settings/developer](https://kick.com/settings/developer):
   - Redirect URL: `http://localhost:3000/oauth/kick/callback`
   - Enable webhooks, with webhook URL `https://<your-tunnel>/webhooks/kick`
2. Copy `.env.example` to `.env` and fill in `MONGODB_URI`, `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET` and `SESSION_SECRET`.
3. From the repository root:

   ```bash
   npm install
   npm run dev:example
   ```

4. Open http://localhost:3000, log in with Kick, click **Subscribe to chat messages**, then type `!ping` in your channel's chat.

`npm run dev` loads kick.js from `packages/kick.js/src`, so changes to the SDK apply without building it.

## How a chat message reaches the bot

1. Kick sends `POST /webhooks/kick`. The route checks the signature against the raw body with `verifyKickSignature`.
2. It loads the broadcaster's client with `getKickClient()`, which registers the client for that broadcaster's events and refreshes its token if needed.
3. `dispatchWebhookEvent` calls that client's `client.on(WebhookEvents.CHAT_MESSAGE_SENT, ...)` listener, which replies with `client.chat.send(...)`.

Logging out ends the browser session only. The bot keeps replying until you unsubscribe from the dashboard.

## Not production-ready

Kept out to keep the example short:

- Sessions live in memory, so restarting the server logs everyone out. Use a persistent store such as `connect-mongo`.
- Webhooks are not deduplicated by `kick-event-message-id`, and old deliveries are not rejected by timestamp.
- Tokens are stored in MongoDB unencrypted.
