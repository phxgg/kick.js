import type { KickClient } from '@phxgg/kick.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by `requireLogin` (web.routes.ts). */
      kick?: KickClient;
    }
  }
}

declare module 'express-session' {
  interface SessionData {
    kickUserId: string;
    /** Between the redirect to Kick and the OAuth callback. */
    oauth: { codeVerifier: string; state: string };
  }
}

export {};
