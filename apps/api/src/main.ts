import { NestFactory } from '@nestjs/core';
import { json } from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, ObserveInstrument } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { instrument: ObserveInstrument });
  app.set('trust proxy', 1);
  // Only the WhatsApp webhook carries base64 media; every other JSON body is small.
  app.use('/webhooks', json({ limit: '25mb' }));
  app.useBodyParser('json', { limit: '200kb' });
  app.disable('x-powered-by');
  // The web app proxies /api to this server, so browsers normally never call it cross-origin.
  const origins = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',').map((o) => o.trim());
  app.enableCors({ origin: origins, credentials: true });
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 4000);
}
await bootstrap();
