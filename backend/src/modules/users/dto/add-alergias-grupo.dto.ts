import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsInt, IsOptional, Min } from 'class-validator';

export class AddAlergiasGrupoDto {
  @ApiPropertyOptional({
    type: [Number],
    example: [2],
    description: 'IDs de categorías completas a bloquear (ej. 2 = Pescados y mariscos)',
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  categoryIds?: number[];

  @ApiPropertyOptional({
    type: [Number],
    example: [7, 8],
    description: 'IDs de subcategorías a bloquear (ej. 7 = Crustáceos, 8 = Moluscos)',
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  subcategoryIds?: number[];
}