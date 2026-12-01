import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsObject, IsOptional } from 'class-validator';
import { CreateMenuDto } from './create-menu.dto.js';

export class UpdateMenuDto extends PartialType(CreateMenuDto) {
  @ApiPropertyOptional({
    description: 'Lista de la compra personalizada en JSON (opcional)',
    example: { items: [] },
  })
  @IsOptional()
  @IsObject()
  listaCompra?: Record<string, unknown>;
}