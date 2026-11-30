import { ApiProperty, PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsString, MaxLength, Min } from 'class-validator';

export class CreateMedicionDto {
  @ApiProperty({
    example: '1 ración demo',
    description: 'Nombre de la unidad casera (ej. unidad, cucharada, taza)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  nombre!: string;

  @ApiProperty({
    example: 150,
    description: 'Equivalencia en gramos',
  })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  gramos!: number;
}

export class UpdateMedicionDto extends PartialType(CreateMedicionDto) {}