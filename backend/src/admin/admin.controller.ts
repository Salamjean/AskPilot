import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { CookieOptions, Response } from 'express';
import { LoginDto } from '../auth/auth.dto.js';
import { ADMIN_COOKIE, AdminGuard, UserId } from '../auth/auth.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { passwordMark, type SessionToken } from '../auth/session.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  DocumentsQueryDto,
  MessagesQueryDto,
  ReadMessageDto,
  SettingsDto,
  StatsQueryDto,
  UpdateUserDto,
  UsersQueryDto,
} from './admin.dto.js';
import { AdminService } from './admin.service.js';
import { StatsService } from './stats.service.js';

const SESSION_HOURS = 12;

/** API de l’administrateur. Sa session est distincte de celle du site. */
@Controller('admin')
export class AdminController {
  constructor(
    private readonly auth: AuthService,
    private readonly admin: AdminService,
    private readonly stats: StatsService,
    private readonly settings: SettingsService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const user = await this.auth.login(dto);
    // Même réponse qu'un mauvais mot de passe : ne dit pas qui est administrateur.
    if (!user.isAdmin) throw new UnauthorizedException('Identifiant ou mot de passe incorrect.');
    const session: SessionToken = { sub: user.id, mark: passwordMark(user.passwordHash), admin: true };
    res.cookie(ADMIN_COOKIE, await this.jwt.signAsync(session, { expiresIn: `${SESSION_HOURS}h` }), {
      ...this.cookieOptions(),
      maxAge: SESSION_HOURS * 60 * 60 * 1000,
    });
    return this.admin.me(user.id);
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(ADMIN_COOKIE, this.cookieOptions());
  }

  @Get('me')
  @UseGuards(AdminGuard)
  me(@UserId() id: string) {
    return this.admin.me(id);
  }

  @Get('stats')
  @UseGuards(AdminGuard)
  getStats(@Query() { days }: StatsQueryDto) {
    return this.stats.get(days);
  }

  @Get('users')
  @UseGuards(AdminGuard)
  users(@Query() query: UsersQueryDto) {
    return this.admin.users(query);
  }

  @Get('users/:id')
  @UseGuards(AdminGuard)
  user(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.user(id);
  }

  @Patch('users/:id')
  @UseGuards(AdminGuard)
  updateUser(@UserId() adminId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.admin.updateUser(adminId, id, dto);
  }

  /** Renvoie un mot de passe provisoire, montré une seule fois. */
  @Post('users/:id/password')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  resetPassword(@UserId() adminId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.resetPassword(adminId, id);
  }

  @Delete('users/:id')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  removeUser(@UserId() adminId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.removeUser(adminId, id);
  }

  @Get('documents')
  @UseGuards(AdminGuard)
  documents(@Query() query: DocumentsQueryDto) {
    return this.admin.documents(query);
  }

  @Post('documents/:id/retry')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  retry(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.retryDocument(id);
  }

  @Post('documents/:id/cancel')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.cancelDocument(id);
  }

  @Delete('documents/:id')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  removeDocument(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.removeDocument(id);
  }

  @Get('messages')
  @UseGuards(AdminGuard)
  messages(@Query() query: MessagesQueryDto) {
    return this.admin.messages(query);
  }

  @Patch('messages/:id')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  readMessage(@Param('id', ParseUUIDPipe) id: string, @Body() { isRead }: ReadMessageDto) {
    return this.admin.readMessage(id, isRead);
  }

  @Delete('messages/:id')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  removeMessage(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.removeMessage(id);
  }

  @Get('settings')
  @UseGuards(AdminGuard)
  getSettings() {
    return this.settings.get();
  }

  @Put('settings')
  @UseGuards(AdminGuard)
  updateSettings(@Body() dto: SettingsDto) {
    return this.settings.update(dto);
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.config.get('COOKIE_SECURE') === 'true',
      path: '/api/admin',
    };
  }
}
