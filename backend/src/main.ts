import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { serveFrontend } from './serve-frontend.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule);
// Derrière le proxy de l'hébergeur, la vraie adresse du visiteur est dans X-Forwarded-For.
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 0));
app.setGlobalPrefix('api');
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        // Aperçus : images extraites des documents, décodeurs d'images de pdf.js.
        'img-src': ["'self'", 'data:', 'blob:'],
        'font-src': ["'self'", 'data:', 'blob:'],
        'script-src': ["'self'", "'wasm-unsafe-eval'"],
        'worker-src': ["'self'", 'blob:'],
        'connect-src': ["'self'", 'data:', 'blob:'],
      },
    },
  }),
);
app.use(cookieParser());
serveFrontend(app);
app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3000);
