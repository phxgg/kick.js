import { dispatchWebhookEvent, getKickPublicKey, verifyKickSignature, type WebhookEventNames } from '@phxgg/kick.js';
import express, { Router } from 'express';

import { getKickClient } from './kick.js';

export const webhookRouter = Router();

// Signature verification needs the exact bytes Kick sent, so read the body raw instead of as JSON.
webhookRouter.post('/kick', express.raw({ type: 'application/json' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body)) return res.sendStatus(400);

  const valid = verifyKickSignature({
    messageId: req.header('kick-event-message-id') ?? '',
    messageTimestamp: req.header('kick-event-message-timestamp') ?? '',
    signature: req.header('kick-event-signature') ?? '',
    rawBody: req.body,
    publicKey: await getKickPublicKey(),
  });
  if (!valid) return res.sendStatus(403);

  const eventType = req.header('kick-event-type') as WebhookEventNames;
  const payload = JSON.parse(req.body.toString('utf8'));
  res.sendStatus(200); // acknowledge right away, handle the event after

  console.log(`[webhook] ${eventType} for broadcaster ${payload.broadcaster?.user_id}`);

  // Loading the broadcaster's client registers it for dispatch (needed after a restart) and refreshes its token.
  if (payload.broadcaster?.user_id) {
    await getKickClient(String(payload.broadcaster.user_id)).catch((err) =>
      console.error('Could not load Kick client for webhook', err)
    );
  }

  // Calls the `client.on(...)` listeners of the client registered for this broadcaster.
  dispatchWebhookEvent(eventType, payload);
});
