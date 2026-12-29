import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { CookieOptions, Response } from 'express';
import type { User } from '../users/user.entity.js';
import { ChangePasswordDto, LoginDto, ProfileDto, RegisterDto } from './auth.dto.js';
import { AuthGuard, SESSION_COOKIE, UserId } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { passwordMark, type SessionToken } from './session.js';

const SESSION_DAYS = 7;
const toPublic = ({ id, lastName, firstName, phone, email }: User) => ({
  id,
  name: [firstName, lastName].filter(Boolean).join(' '),
  lastName,
  firstName,
  phone,
  email,
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  @Post('register')
  @UseGuards(ThrottlerGuard)
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response) {
    return this.openSession(await this.auth.register(dto), res);
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    return this.openSession(await this.auth.login(dto), res);
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@UserId() userId: string) {
    const user = await this.auth.findById(userId);
    if (!user) throw new UnauthorizedException('Veuillez vous connecter.');
    return toPublic(user);
  }

  @Patch('me')
  @UseGuards(AuthGuard, ThrottlerGuard)
  async updateMe(@UserId() userId: string, @Body() dto: ProfileDto) {
    const user = await this.auth.updateProfile(userId, dto);
    if (!user) throw new UnauthorizedException('Veuillez vous connecter.');
    return toPublic(user);
  }

  /** Ferme les autres sessions du compte ; celle-ci reste ouverte. */
  @Post('me/password')
  @HttpCode(200)
  @UseGuards(AuthGuard, ThrottlerGuard)
  async changePassword(
    @UserId() userId: string,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.openSession(await this.auth.changePassword(userId, dto), res);
  }

  private async openSession(user: User, res: Response) {
    const session: SessionToken = { sub: user.id, mark: passwordMark(user.passwordHash) };
    const token = await this.jwt.signAsync(session, { expiresIn: `${SESSION_DAYS}d` });
    res.cookie(SESSION_COOKIE, token, {
      ...this.cookieOptions(),
      maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
    });
    return toPublic(user);
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get('COOKIE_SECURE') === 'true',
      path: '/api',
    };
  }
}
