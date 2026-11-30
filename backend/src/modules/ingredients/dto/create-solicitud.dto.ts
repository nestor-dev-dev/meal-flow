import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateSolicitudDto {
  @ApiProperty({
    example: 'Bebida de avena sin azúcar',
    description: 'Nombre del ingrediente que echas en falta en el catálogo',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  nombre!: string;
}