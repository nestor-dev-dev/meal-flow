import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

const NUTRISCORES = ['A', 'B', 'C', 'D', 'E'] as const;

export class SearchIngredientsDto {
  @ApiPropertyOptional({
    description: 'Texto a buscar en el nombre del ingrediente',
    example: 'pollo',
  })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({
    description: 'Filtrar por ID de categoría principal',
    example: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId?: number;

  @ApiPropertyOptional({
    description: 'Filtrar por ID de subcategoría (primaria o secundaria)',
    example: 2,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  subcategoryId?: number;

  @ApiPropertyOptional({
    description: 'Filtrar por Nutri-Score aproximado',
    enum: NUTRISCORES,
    example: 'A',
  })
  @IsOptional()
  @IsIn(NUTRISCORES)
  nutriscore?: (typeof NUTRISCORES)[number];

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