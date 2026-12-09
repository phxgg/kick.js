import { Router } from 'express';

import { newKickClient, saveToken, SCOPES } from './kick.js';

export const authRouter = Router();

// Step 1: send the user to Kick, remembering the PKCE verifier and anti-CSRF state for step 2.
authRouter.get('/kick', async (req, res) => {
  const { url, codeVerifier, state } = await newKickClient().oauth.generateAuthorizeURL({ scopes: SCOPES });
  req.session.oauth = { codeVerifier, state };
  res.redirect(url);
});

// Step 2: Kick redirects back here with `code` and `state` (or `error`, if the user declined).
authRouter.get('/kick/callback', async (req, res) => {
  const { code, state } = req.query;
  const pending = req.session.oauth;
  delete req.session.oauth;
  if (!pending || typeof code !== 'string' || state !== pending.state) return res.redirect('/');

  const client = newKickClient();
  const token = await client.oauth.exchangeToken(code, pending.codeVerifier);
  client.setToken(token);
  const me = await client.users.me();
  await saveToken(String(me.userId), token);

  // New session id on login, so a session id planted before login can't be reused (session fixation).
  await new Promise<void>((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
  req.session.kickUserId = String(me.userId);
  res.redirect('/dashboard');
});
