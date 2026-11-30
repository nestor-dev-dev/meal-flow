import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class CreateMenuDto {
  @ApiProperty({
    example: '2026-12-07',
    description: 'Fecha de inicio del menú (YYYY-MM-DD)',
  })
  @IsDateString()
  fechaIni!: string;

  @ApiProperty({
    example: '2026-12-13',
    description: 'Fecha de fin del menú (YYYY-MM-DD)',
  })
  @IsDateString()
  fechaFin!: string;
}