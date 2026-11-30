import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { TipoComida, TipoPlato } from '../../../generated/prisma/client.js';

export class CreateCasillaDto {
  @ApiProperty({
    example: '2026-12-07',
    description: 'Fecha de la casilla (debe estar dentro del rango del menú)',
  })
  @IsDateString()
  fecha!: string;

  @ApiProperty({ enum: TipoComida, example: TipoComida.COMIDA })
  @IsEnum(TipoComida)
  tipoComida!: TipoComida;

  @ApiProperty({ enum: TipoPlato, example: TipoPlato.PLATO_PRINCIPAL })
  @IsEnum(TipoPlato)
  tipoPlato!: TipoPlato;

  @ApiProperty({ example: 1, minimum: 1, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  numPers!: number;

  @ApiProperty({ example: true })
  @IsBoolean()
  puedeCocinar!: boolean;

  @ApiPropertyOptional({
    example: 2,
    default: 1,
    description: '0 si es tupper, 1 normal, 2+ si cocina también para tuppers',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(50)
  racionesCocinar?: number;

  @ApiPropertyOptional({
    example: 2,
    description: 'ID de la receta asignada (2 si creas una nueva tras borrar la 1)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  recetaId?: number | null;

  @ApiPropertyOptional({
    example: null,
    description: 'ID de la casilla donde se cocina (solo si esta casilla es un tupper)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  casillaOrigenId?: number | null;
}