import { Transform } from 'class-transformer';
import { ArrayNotEmpty, ArrayUnique, IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { OUTPUT_FORMATS, type OutputFormat } from './formats.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateDocumentDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Donnez un titre au document.' })
  @MaxLength(150, { message: 'Le titre ne doit pas dépasser 150 caractères.' })
  title: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Décrivez le document souhaité.' })
  @MaxLength(15_000, { message: 'La description ne doit pas dépasser 15 000 caractères.' })
  instructions: string;

  // Un formulaire multipart envoie "docx,pdf".
  @Transform(({ value }) => (typeof value === 'string' ? value.split(',').filter(Boolean) : value))
  @ArrayNotEmpty({ message: 'Choisissez au moins un format.' })
  @ArrayUnique()
  @IsIn(OUTPUT_FORMATS, { each: true, message: 'Format non pris en charge.' })
  formats: OutputFormat[];
}
