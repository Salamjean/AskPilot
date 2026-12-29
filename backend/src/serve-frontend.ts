import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';

const DIST = join(import.meta.dirname, '../../frontend/dist');

/** En ligne, l'API sert aussi le site construit par `npm run build`. En développement, Vite s'en charge. */
export function serveFrontend(app: NestExpressApplication): void {
  const index = join(DIST, 'index.html');
  if (!existsSync(index)) return;

  // Le nom des fichiers de /assets change à chaque version : le navigateur peut les garder.
  app.useStaticAssets(join(DIST, 'assets'), {
    prefix: '/assets/',
    immutable: true,
    maxAge: '1y',
    fallthrough: false,
  });
  app.useStaticAssets(DIST, { index: false });
  // Toute autre adresse (/documents/…) est une page gérée par React.
  app.use((request: Request, response: Response, next: NextFunction) => {
    const isPage =
      ['GET', 'HEAD'].includes(request.method) && !/^\/api(\/|$)/.test(request.path) && !extname(request.path);
    if (!isPage) return next();
    response.sendFile(index, { headers: { 'Cache-Control': 'no-cache' } });
  });
}
