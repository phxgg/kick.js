import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import mongoose from 'mongoose';
import morgan from 'morgan';
import path from 'node:path';

import { authRouter } from './auth.routes.js';
import { env } from './env.js';
import { webRouter } from './web.routes.js';
import { webhookRouter } from './webhook.routes.js';

const app = express();

if (env.EXPRESS_ENABLE_TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(import.meta.dirname, 'views'));

app.use(morgan('dev'));
// Allow https images so Kick profile pictures load.
app.use(helmet({ contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'https:'] } } }));
app.use(express.static(path.join(import.meta.dirname, 'public')));

// Kick calls this, not the browser: no session needed.
app.use('/webhooks', webhookRouter);

app.use(
  // ponytail: default in-memory session store, so a restart logs everyone out; use a persistent store (e.g. connect-mongo) beyond a demo.
  session({
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production' },
  })
);
app.use('/oauth', authRouter);
app.use('/', webRouter);

await mongoose.connect(env.MONGODB_URI);
app.listen(env.PORT, () => console.log(`Listening on http://localhost:${env.PORT}`));
