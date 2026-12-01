import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

export class VoteTimeDto {
  @ApiProperty({
    example: 2,
    description: 'Número de raciones que cocinó el usuario',
  })
  @IsInt()
  @Min(1)
  @Max(100)
  racionesCocinadas!: number;

  @ApiProperty({
    example: 30,
    description: 'Tiempo real tardado en minutos',
  })
  @IsInt()
  @Min(0)
  @Max(600)
  minutosReales!: number;
}