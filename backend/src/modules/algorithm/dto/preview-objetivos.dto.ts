import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import {
  Dieta,
  NivelActividad,
  ObjetivoCalorico,
  Sexo,
} from '../../../generated/prisma/client.js';

export class PreviewObjetivosDto {
  @ApiPropertyOptional({ example: 80 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(25)
  @Max(300)
  peso?: number;

  @ApiPropertyOptional({ example: 180 })
  @IsOptional()
  @IsInt()
  @Min(80)
  @Max(250)
  altura?: number;

  @ApiPropertyOptional({ example: '2002-05-15' })
  @IsOptional()
  @IsDateString()
  fechaNacimiento?: string;

  @ApiPropertyOptional({ enum: Sexo, example: Sexo.HOMBRE })
  @IsOptional()
  @IsEnum(Sexo)
  sexo?: Sexo;

  @ApiPropertyOptional({
    enum: NivelActividad,
    example: NivelActividad.MODERADO,
  })
  @IsOptional()
  @IsEnum(NivelActividad)
  nivelActividad?: NivelActividad;

  @ApiPropertyOptional({
    enum: ObjetivoCalorico,
    example: ObjetivoCalorico.PERDER_PESO,
  })
  @IsOptional()
  @IsEnum(ObjetivoCalorico)
  objetivoCalorico?: ObjetivoCalorico;

  @ApiPropertyOptional({
    example: 0.5,
    description: 'Kg por semana deseados (acotado automáticamente por seguridad)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.05)
  @Max(2)
  ritmoVarianzaPeso?: number;

  @ApiPropertyOptional({
    enum: Dieta,
    isArray: true,
    example: [Dieta.ALTA_PROTEINA],
  })
  @IsOptional()
  @IsArray()
  @IsEnum(Dieta, { each: true })
  dieta?: Dieta[];
}