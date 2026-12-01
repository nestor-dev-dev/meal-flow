import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { HorarioSemanalDto } from '../../../common/dto/horario-semanal.dto.js';
import {
  Dieta,
  FrecuenciaCompra,
  NivelActividad,
  NivelInteres,
  ObjetivoCalorico,
  Sexo,
  UtensilioCocina,
} from '../../../generated/prisma/client.js';

export class GenerateMenuDto {
  @ApiPropertyOptional({
    example: '2026-12-14',
    description:
      'Fecha de inicio (compra). Si no se indica, se toma el día de hoy.',
  })
  @IsOptional()
  @IsDateString()
  fechaInicio?: string;
}

export class PreviewMenuInvitadoDto extends GenerateMenuDto {
  @ApiPropertyOptional({ example: 75 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(25)
  @Max(300)
  peso?: number;

  @ApiPropertyOptional({ example: 175 })
  @IsOptional()
  @IsInt()
  @Min(80)
  @Max(250)
  altura?: number;

  @ApiPropertyOptional({ example: '2000-05-15' })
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
    example: ObjetivoCalorico.MANTENER,
  })
  @IsOptional()
  @IsEnum(ObjetivoCalorico)
  objetivoCalorico?: ObjetivoCalorico;

  @ApiPropertyOptional({ example: 0.5 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.05)
  @Max(2)
  ritmoVarianzaPeso?: number;

  @ApiPropertyOptional({ enum: Dieta, isArray: true, example: [] })
  @IsOptional()
  @IsArray()
  @IsEnum(Dieta, { each: true })
  dieta?: Dieta[];

  @ApiPropertyOptional({
    enum: UtensilioCocina,
    isArray: true,
    example: [
      UtensilioCocina.SARTEN,
      UtensilioCocina.OLLA,
      UtensilioCocina.HORNO,
      UtensilioCocina.MICROONDAS,
    ],
  })
  @IsOptional()
  @IsArray()
  @IsEnum(UtensilioCocina, { each: true })
  utensiliosCocina?: UtensilioCocina[];

  @ApiPropertyOptional({
    enum: FrecuenciaCompra,
    example: FrecuenciaCompra.SEMANAL,
  })
  @IsOptional()
  @IsEnum(FrecuenciaCompra)
  frecCompra?: FrecuenciaCompra;

  @ApiPropertyOptional({ enum: NivelInteres, example: NivelInteres.MEDIO })
  @IsOptional()
  @IsEnum(NivelInteres)
  interesEnAprender?: NivelInteres;

  @ApiPropertyOptional({ example: 45 })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(300)
  tiempoMaxCocina?: number;

  @ApiPropertyOptional({
    type: [Number],
    example: [],
    description: 'IDs de ingredientes bloqueados por alergia (invitado)',
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(1, { each: true })
  alergiasIds?: number[];

  @ApiPropertyOptional({
    type: HorarioSemanalDto,
    description: 'Plantilla semanal opcional; si se omite usa horario estándar',
    example: {
      lunes: {
        puedeCocinar: true,
        tiempoDisponible: 45,
        comidas: [
          {
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            requiereTupper: false,
          },
        ],
      },
      martes: {
        puedeCocinar: false,
        comidas: [
          {
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            requiereTupper: true,
          },
        ],
      },
    },
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => HorarioSemanalDto)
  horarioSemanal?: HorarioSemanalDto;
}