import { ChatMessageType, KickClient, Scope, WebhookEvents, type Token } from '@phxgg/kick.js';
import mongoose from 'mongoose';

import { env } from './env.js';

/** Only what the demo uses: read the profile, subscribe to chat events, reply in chat. */
export const SCOPES = [Scope.USER_READ, Scope.EVENTS_SUBSCRIBE, Scope.CHAT_WRITE];

const REFRESH_THRESHOLD_MS = 60 * 1000; // refresh when less than a minute is left

/** Kick tokens per user, so the bot keeps working when nobody is logged in and across restarts. */
const KickAccount = mongoose.model(
  'KickAccount',
  new mongoose.Schema(
    {
      kickUserId: { type: String, required: true, unique: true },
      accessToken: { type: String, required: true },
      refreshToken: { type: String, required: true },
      scope: { type: String, default: '' },
      expiresAt: { type: Date, required: true },
    },
    { timestamps: true }
  )
);

export function newKickClient() {
  return new KickClient({
    clientId: env.KICK_CLIENT_ID,
    clientSecret: env.KICK_CLIENT_SECRET,
    redirectUri: env.KICK_CALLBACK_URL,
  });
}

export async function saveToken(kickUserId: string, token: Token) {
  await KickAccount.updateOne(
    { kickUserId },
    {
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      scope: token.scope,
      expiresAt: new Date(Date.now() + token.expires_in * 1000),
    },
    { upsert: true }
  );
}

// One long-lived client per user: its `client.on(...)` listeners must outlive any single request,
// because webhook events are dispatched to it later (see webhook.routes.ts).
const clients = new Map<string, KickClient>();
const loading = new Map<string, Promise<KickClient>>();

/**
 * Returns the user's client with a fresh token. Concurrent calls share one load, so a refresh
 * token is never spent twice.
 */
export function getKickClient(kickUserId: string): Promise<KickClient> {
  let promise = loading.get(kickUserId);
  if (!promise) {
    promise = loadKickClient(kickUserId).finally(() => loading.delete(kickUserId));
    loading.set(kickUserId, promise);
  }
  return promise;
}

async function loadKickClient(kickUserId: string): Promise<KickClient> {
  const account = await KickAccount.findOne({ kickUserId });
  if (!account) throw new Error(`No Kick account stored for user ${kickUserId}`);

  let client = clients.get(kickUserId);
  if (!client) {
    client = createBotClient(kickUserId);
    clients.set(kickUserId, client);
  }

  const expiresInMs = account.expiresAt.getTime() - Date.now();
  if (expiresInMs < REFRESH_THRESHOLD_MS) {
    const refreshed = await client.oauth.refreshToken(account.refreshToken);
    const token = { ...refreshed, refresh_token: refreshed.refresh_token || account.refreshToken };
    await saveToken(kickUserId, token);
    client.setToken(token);
  } else {
    client.setToken({
      access_token: account.accessToken,
      refresh_token: account.refreshToken,
      token_type: 'Bearer',
      expires_in: Math.floor(expiresInMs / 1000),
      scope: account.scope,
    });
  }
  return client;
}

function createBotClient(kickUserId: string) {
  const client = newKickClient();

  // `events.subscribe()` registers the client for its broadcaster's webhooks, but after a restart
  // the subscription already exists at Kick, so register here too.
  client.registerEventTarget(kickUserId);

  // The bot: reply "pong!" to "!ping". Fires only for events this user is subscribed to.
  client.on(WebhookEvents.CHAT_MESSAGE_SENT, (message) => {
    console.log(`[chat] ${message.broadcaster.username} | ${message.sender.username}: ${message.content}`);
    if (message.content.trim().toLowerCase() !== '!ping') return;
    // Listeners run outside any request: an unhandled rejection here would crash the process.
    client.chat
      .send({ content: 'pong!', type: ChatMessageType.BOT })
      .catch((err) => console.error(`Failed to reply to !ping for user ${kickUserId}`, err));
  });

  return client;
}
