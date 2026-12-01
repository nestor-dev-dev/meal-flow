import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { TipoComida, TipoPlato } from '../../../generated/prisma/client.js';

export class RerollCasillaDto {
  @ApiPropertyOptional({
    type: Number,
    description:
      'Opcional: ID de una receta concreta si el usuario elige una alternativa; si se omite ({}), el algoritmo selecciona la óptima automáticamente.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  recetaId?: number;
}

export class AltaPuntualDto {
  @ApiProperty({
    example: '2026-12-16',
    description: 'Fecha dentro del rango del menú donde añadir la comida',
  })
  @IsDateString()
  fecha!: string;

  @ApiProperty({ enum: TipoComida, example: TipoComida.CENA })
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

  @ApiPropertyOptional({
    type: Number,
    description:
      'Opcional: ID de receta concreta si el usuario la elige; si se omite, el motor selecciona la óptima automáticamente.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  recetaId?: number;
}