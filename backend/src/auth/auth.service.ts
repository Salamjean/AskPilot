import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { In, QueryFailedError, Repository } from 'typeorm';
import { User } from '../users/user.entity.js';
import type { LoginDto, ProfileDto, RegisterDto } from './auth.dto.js';
import { possiblePhones } from './phone.js';

// Comparé quand le compte est inconnu, pour que la réponse prenne le même temps.
const DUMMY_HASH = bcrypt.hashSync('askpilot', 12);

@Injectable()
export class AuthService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async register({ password, ...profile }: RegisterDto): Promise<User> {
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

  async login({ identifier, password }: LoginDto): Promise<User> {
    const matches = await this.users.find({
      where: identifier.includes('@') ? { email: identifier } : { phone: In(possiblePhones(identifier)) },
      select: { id: true, lastName: true, firstName: true, phone: true, email: true, passwordHash: true },
    });
    if (matches.length > 1) {
      throw new ConflictException(
        "Plusieurs comptes ont ce numéro. Ajoutez l'indicatif du pays, par exemple +225.",
      );
    }
    const user = matches.at(0);
    const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) throw new UnauthorizedException('Identifiant ou mot de passe incorrect.');
    return user;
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
