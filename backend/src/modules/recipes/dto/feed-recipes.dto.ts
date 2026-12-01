import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class FeedRecipesDto {
  @ApiPropertyOptional({ type: Number, example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ type: Number, example: 30, default: 30, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 30;

  @ApiPropertyOptional({
    type: Number,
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