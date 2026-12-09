import { EventSubscriptionMethod, WebhookEvents } from '@phxgg/kick.js';
import { Router, type NextFunction, type Request, type Response } from 'express';

import { getKickClient } from './kick.js';

export const webRouter = Router();

/** Puts the logged-in user's KickClient on `req.kick`, or sends them to the login page. */
async function requireLogin(req: Request, res: Response, next: NextFunction) {
  const kickUserId = req.session.kickUserId;
  if (!kickUserId) return res.redirect('/');
  try {
    req.kick = await getKickClient(kickUserId);
  } catch (err) {
    // e.g. the refresh token was revoked: log in again to get new tokens
    console.error(`Could not load Kick client for user ${kickUserId}`, err);
    return req.session.destroy(() => res.redirect('/'));
  }
  next();
}

webRouter.get('/', (req, res) => {
  if (req.session.kickUserId) return res.redirect('/dashboard');
  res.render('home');
});

webRouter.get('/dashboard', requireLogin, async (req, res) => {
  const kick = req.kick!;
  const [me, events] = await Promise.all([kick.users.me(), kick.events.fetch()]);
  res.render('dashboard', {
    me,
    scopes: kick.token?.scope.split(' ').filter(Boolean) ?? [],
    events,
    chatSubscribed: events.some((sub) => sub.event === WebhookEvents.CHAT_MESSAGE_SENT),
  });
});

webRouter.post('/dashboard/events/subscribe', requireLogin, async (req, res) => {
  await req.kick!.events.subscribe({
    event: { name: WebhookEvents.CHAT_MESSAGE_SENT, version: 1 },
    method: EventSubscriptionMethod.WEBHOOK,
  });
  res.redirect('/dashboard');
});

webRouter.post('/dashboard/events/:id/unsubscribe', requireLogin, async (req, res) => {
  await req.kick!.events.unsubscribe(req.params.id as string);
  res.redirect('/dashboard');
});

// Ends the browser session only: the bot keeps replying in chat until you unsubscribe.
webRouter.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});
