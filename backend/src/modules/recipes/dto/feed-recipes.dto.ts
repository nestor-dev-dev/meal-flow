import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class FeedRecipesDto {
  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ example: 30, default: 30, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 30;

  @ApiPropertyOptional({
    example: 482910,
    description:
      'Semilla de sesión para mantener el orden sin repetir recetas entre páginas (si no se envía, el backend genera una)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  seed?: number;
}