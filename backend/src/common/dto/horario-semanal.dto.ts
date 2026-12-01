import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { TipoComida, TipoPlato } from '../../generated/prisma/client.js';

export class ComidaHorarioDto {
  @ApiProperty({ enum: TipoComida, example: TipoComida.COMIDA })
  @IsEnum(TipoComida)
  tipoComida!: TipoComida;

  @ApiProperty({ enum: TipoPlato, example: TipoPlato.PLATO_PRINCIPAL })
  @IsEnum(TipoPlato)
  tipoPlato!: TipoPlato;

  @ApiProperty({ example: 1, minimum: 1, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  numPers!: number;

  @ApiProperty({ example: false })
  @IsBoolean()
  requiereTupper!: boolean;
}

export class DiaHorarioDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  puedeCocinar!: boolean;

  @ApiPropertyOptional({
    example: 45,
    minimum: 5,
    maximum: 300,
    description: 'Minutos disponibles para cocinar ese día',
  })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(300)
  tiempoDisponible?: number;

  @ApiProperty({ type: [ComidaHorarioDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ComidaHorarioDto)
  comidas!: ComidaHorarioDto[];
}

export class HorarioSemanalDto {
  @ApiPropertyOptional({ type: DiaHorarioDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DiaHorarioDto)
  lunes?: DiaHorarioDto;

  @ApiPropertyOptional({ type: DiaHorarioDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DiaHorarioDto)
  martes?: DiaHorarioDto;

  @ApiPropertyOptional({ type: DiaHorarioDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DiaHorarioDto)
  miercoles?: DiaHorarioDto;

  @ApiPropertyOptional({ type: DiaHorarioDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DiaHorarioDto)
  jueves?: DiaHorarioDto;

  @ApiPropertyOptional({ type: DiaHorarioDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DiaHorarioDto)
  viernes?: DiaHorarioDto;

  @ApiPropertyOptional({ type: DiaHorarioDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DiaHorarioDto)
  sabado?: DiaHorarioDto;

  @ApiPropertyOptional({ type: DiaHorarioDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DiaHorarioDto)
  domingo?: DiaHorarioDto;
}