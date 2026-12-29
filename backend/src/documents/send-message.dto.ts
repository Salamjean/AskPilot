import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { OUTPUT_FORMATS, type OutputFormat } from './formats.js';

export class SendMessageDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Écrivez ce que vous voulez améliorer.' })
  @MaxLength(4000, { message: 'Le message ne doit pas dépasser 4 000 caractères.' })
  content: string;

  /** Types à produire en plus, à partir de la version actuelle. */
  @IsOptional()
  @ArrayNotEmpty({ message: 'Choisissez au moins un format.' })
  @ArrayUnique()
  @IsIn(OUTPUT_FORMATS, { each: true, message: 'Format non pris en charge.' })
  addedFormats?: OutputFormat[];
}
