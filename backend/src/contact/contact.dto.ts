import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ContactMessageDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Le nom est requis.' })
  @MaxLength(100)
  name: string;

  @Transform(trim)
  @IsString()
  @Matches(/^([^\s@]+@[^\s@]+\.[^\s@]+|\+?[\d\s().-]{8,29})$/, {
    message: 'Saisissez une adresse e-mail ou un numéro de téléphone valide.',
  })
  @MaxLength(190)
  replyTo: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Écrivez votre message.' })
  @MaxLength(3000, { message: 'Le message ne doit pas dépasser 3 000 caractères.' })
  content: string;
}
