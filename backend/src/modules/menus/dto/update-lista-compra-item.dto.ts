import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsOptional, Min } from 'class-validator';

export class UpdateListaCompraItemDto {
  @ApiPropertyOptional({
    example: 200,
    description: 'Gramos que el usuario ya tiene en casa (despensa)',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  gramosEnCasa?: number;

  @ApiPropertyOptional({
    example: 100,
    description: 'Gramos extra que el usuario quiere añadir sobre lo necesario',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  gramosExtra?: number;

  @ApiPropertyOptional({
    example: true,
    description: 'Marca o desmarca el ingrediente como comprado',
  })
  @IsOptional()
  @IsBoolean()
  comprado?: boolean;
}