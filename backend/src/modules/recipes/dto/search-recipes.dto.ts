import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import {
  Dificultad,
  TipoComida,
  TipoPlato,
} from '../../../generated/prisma/client.js';

export class SearchRecipesDto {
  @ApiPropertyOptional({ description: 'Buscar por nombre de receta' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: TipoComida })
  @IsOptional()
  @IsEnum(TipoComida)
  tipoComida?: TipoComida;

  @ApiPropertyOptional({ enum: TipoPlato })
  @IsOptional()
  @IsEnum(TipoPlato)
  tipoPlato?: TipoPlato;

  @ApiPropertyOptional({ enum: Dificultad })
  @IsOptional()
  @IsEnum(Dificultad)
  dificultad?: Dificultad;

  @ApiPropertyOptional({ description: 'Tiempo medio máximo en minutos' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxTiempo?: number;

  @ApiPropertyOptional({ description: 'Calorías máximas por ración' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxCalorias?: number;

  @ApiPropertyOptional({ description: 'Filtrar solo recetas congelables' })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  esCongelable?: boolean;

  @ApiPropertyOptional({ description: 'Filtrar por ID del creador' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  userId?: number;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}