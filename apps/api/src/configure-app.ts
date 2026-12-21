import type { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';

/** HTTP settings shared by the real server and the local demo. */
export function configureApp(app: NestExpressApplication) {
  app.set('trust proxy', 1);
  // Only the WhatsApp webhook carries base64 media; every other JSON body is small.
  app.use('/webhooks', json({ limit: '25mb' }));
  // The chat sends its history with every run.
  app.use('/copilotkit', json({ limit: '2mb' }));
  app.useBodyParser('json', { limit: '200kb' });
  app.disable('x-powered-by');
  // The web app proxies /api to this server, so browsers normally never call it cross-origin.
  const origins = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',').map((o) => o.trim());
  app.enableCors({ origin: origins, credentials: true });
}
