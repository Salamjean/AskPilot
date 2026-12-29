import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { In, QueryFailedError, Repository } from 'typeorm';
import { SettingsService } from '../settings/settings.service.js';
import { User } from '../users/user.entity.js';
import type { ChangePasswordDto, LoginDto, ProfileDto, RegisterDto } from './auth.dto.js';
import { possiblePhones } from './phone.js';
import { passwordMark, type SessionToken } from './session.js';

// Comparé quand le compte est inconnu, pour que la réponse prenne le même temps.
const DUMMY_HASH = bcrypt.hashSync('askpilot', 12);

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly settings: SettingsService,
  ) {}

  async register({ password, ...profile }: RegisterDto): Promise<User> {
    await this.settings.checkSignupsOpen();
    const passwordHash = await bcrypt.hash(password, 12);
    return this.users
      .save(this.users.create({ ...profile, passwordHash }))
      .catch((error) => this.rejectDuplicate(error, profile.phone));
  }

  async updateProfile(id: string, { lastName, firstName, phone, email }: ProfileDto) {
    await this.users
      .update(id, { lastName, firstName, phone, email })
      .catch((error) => this.rejectDuplicate(error, phone));
    return this.findById(id);
  }

  /** Renvoie le compte avec sa nouvelle empreinte, pour rouvrir la session en cours. */
  async changePassword(id: string, { currentPassword, newPassword }: ChangePasswordDto): Promise<User> {
    const account = await this.users.findOneOrFail({
      where: { id },
      select: { id: true, passwordHash: true },
    });
    if (!(await bcrypt.compare(currentPassword, account.passwordHash))) {
      throw new BadRequestException('Le mot de passe actuel est incorrect.');
    }
    if (newPassword === currentPassword) {
      throw new BadRequestException("Le nouveau mot de passe doit être différent de l'ancien.");
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.users.update(id, { passwordHash });
    return Object.assign(await this.users.findOneByOrFail({ id }), { passwordHash });
  }

  async login({ identifier, password }: LoginDto): Promise<User> {
    const matches = await this.users.find({
      where: identifier.includes('@') ? { email: identifier } : { phone: In(possiblePhones(identifier)) },
      select: {
        id: true,
        lastName: true,
        firstName: true,
        phone: true,
        email: true,
        passwordHash: true,
        isAdmin: true,
        blocked: true,
      },
    });
    if (matches.length > 1) {
      throw new ConflictException(
        "Plusieurs comptes ont ce numéro. Ajoutez l'indicatif du pays, par exemple +225.",
      );
    }
    const user = matches.at(0);
    const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) throw new UnauthorizedException('Identifiant ou mot de passe incorrect.');
    if (user.blocked) throw new ForbiddenException('Ce compte est suspendu. Contactez le support.');
    await this.users.update(user.id, { lastLoginAt: new Date() });
    return user;
  }

  /** La session est-elle encore valable : compte présent, non suspendu, même mot de passe ? */
  async isActive({ sub, mark, admin }: SessionToken): Promise<boolean> {
    const user = await this.users.findOne({
      where: { id: sub, blocked: false, ...(admin && { isAdmin: true }) },
      select: { id: true, passwordHash: true },
    });
    return user !== null && passwordMark(user.passwordHash) === mark;
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  private rejectDuplicate(error: unknown, phone: string): never {
    if (error instanceof QueryFailedError && error.driverError?.code === 'ER_DUP_ENTRY') {
      const samePhone = String(error.driverError.sqlMessage).includes(`'${phone}'`);
      throw new ConflictException(
        `Un compte existe déjà avec ${samePhone ? 'ce numéro' : 'cette adresse e-mail'}.`,
      );
    }
    throw error;
  }
}
