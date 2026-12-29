import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import type { SessionToken } from './session.js';

export const SESSION_COOKIE = 'askpilot_session';
export const ADMIN_COOKIE = 'askpilot_admin';

type AuthenticatedRequest = Request & { userId?: string };

@Injectable()
export class AuthGuard implements CanActivate {
  protected readonly cookie: string = SESSION_COOKIE;
  protected readonly admin: boolean = false;

  constructor(
    private readonly jwt: JwtService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = await this.jwt
      .verifyAsync<SessionToken>(request.cookies[this.cookie])
      .catch(() => null);
    // Relu en base à chaque requête : une suspension prend effet tout de suite.
    if (!token || Boolean(token.admin) !== this.admin || !(await this.auth.isActive(token))) {
      throw new UnauthorizedException('Veuillez vous connecter.');
    }
    request.userId = token.sub;
    return true;
  }
}

/** Exige une session ouverte sur la page de l'administrateur, par un compte toujours administrateur. */
@Injectable()
export class AdminGuard extends AuthGuard {
  protected override readonly cookie = ADMIN_COOKIE;
  protected override readonly admin = true;
}

export const UserId = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().userId,
);
