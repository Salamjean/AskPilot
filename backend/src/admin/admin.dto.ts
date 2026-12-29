import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const LIMIT_MESSAGE = 'La limite doit être un nombre entre 0 et 10 000.';

/** Un champ vidé dans le formulaire efface la valeur. */
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

class PageDto {
  @IsOptional()
  @IsString()
  @MaxLength(190)
  search = '';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;
}

export class UsersQueryDto extends PageDto {
  @IsOptional()
  @IsIn(['all', 'active', 'blocked', 'admin'])
  filter: 'all' | 'active' | 'blocked' | 'admin' = 'all';
}

export class DocumentsQueryDto extends PageDto {
  @IsOptional()
  @IsIn(['all', 'running', 'completed', 'failed'])
  filter: 'all' | 'running' | 'completed' | 'failed' = 'all';
}

export class MessagesQueryDto extends PageDto {
  @IsOptional()
  @IsIn(['all', 'unread'])
  filter: 'all' | 'unread' = 'all';
}

export class ReadMessageDto {
  @IsBoolean()
  isRead: boolean;
}

export class StatsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsIn([7, 30, 90])
  days = 30;
}

export class UpdateUserDto {
  @IsOptional()
  @IsBoolean()
  blocked?: boolean;

  /** null : la limite du site. */
  @ValidateIf((dto: UpdateUserDto) => dto.dailyLimit !== undefined && dto.dailyLimit !== null)
  @IsInt({ message: LIMIT_MESSAGE })
  @Min(0, { message: LIMIT_MESSAGE })
  @Max(10_000, { message: LIMIT_MESSAGE })
  dailyLimit?: number | null;
}

export class SettingsDto {
  @IsBoolean()
  signupsOpen: boolean;

  @IsBoolean()
  documentsOpen: boolean;

  @IsInt({ message: LIMIT_MESSAGE })
  @Min(0, { message: LIMIT_MESSAGE })
  @Max(10_000, { message: LIMIT_MESSAGE })
  dailyLimit: number;

  @Transform(emptyToNull)
  @ValidateIf((dto: SettingsDto) => dto.contactEmail !== null)
  @IsEmail({}, { message: "L'adresse e-mail de contact est invalide." })
  @MaxLength(190)
  contactEmail: string | null;

  @Transform(emptyToNull)
  @ValidateIf((dto: SettingsDto) => dto.contactPhone !== null)
  // L'indicatif est nécessaire au lien WhatsApp.
  @Matches(/^\+[\d\s().-]{8,29}$/, { message: "Saisissez le numéro WhatsApp avec l'indicatif, par exemple +225." })
  contactPhone: string | null;

  @Transform(emptyToNull)
  @ValidateIf((dto: SettingsDto) => dto.contactPhone2 !== null)
  @Matches(/^\+?[\d\s().-]{4,29}$/, { message: 'Le deuxième téléphone est invalide.' })
  contactPhone2: string | null;
}
