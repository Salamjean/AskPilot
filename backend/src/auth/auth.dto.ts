import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const normalizePhone = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/[\s().-]/g, '').replace(/^00/, '+') : value;

const PHONE = /^\+[1-9]\d{7,14}$/;
const PHONE_MESSAGE = "Saisissez le numéro avec l'indicatif du pays, par exemple +225.";

export class LoginDto {
  /** Adresse e-mail (contient un @) ou numéro de téléphone, avec ou sans indicatif. */
  @Transform((params) =>
    String(params.value).includes('@') ? normalizeEmail(params) : normalizePhone(params),
  )
  @IsString()
  @Matches(/@|^\+?\d{4,17}$/, { message: 'Numéro de téléphone invalide.' })
  @MaxLength(190)
  identifier: string;

  @IsString()
  @IsNotEmpty({ message: 'Le mot de passe est requis.' })
  password: string;
}

export class ProfileDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le nom est requis.' })
  @MaxLength(100)
  lastName: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Les prénoms sont requis.' })
  @MaxLength(100)
  firstName: string;

  @Transform(normalizePhone)
  @IsString()
  @Matches(PHONE, { message: PHONE_MESSAGE })
  phone: string;

  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(190)
  email: string;
}

// bcrypt ignore tout ce qui dépasse 72 octets.
const IsNewPassword = () =>
  applyDecorators(
    IsString(),
    MinLength(8, { message: 'Le mot de passe doit contenir au moins 8 caractères.' }),
    MaxLength(72, { message: 'Le mot de passe ne doit pas dépasser 72 caractères.' }),
  );

export class RegisterDto extends ProfileDto {
  @IsNewPassword()
  password: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Le mot de passe actuel est requis.' })
  currentPassword: string;

  @IsNewPassword()
  newPassword: string;
}
