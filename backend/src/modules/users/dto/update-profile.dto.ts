import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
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

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Usuario Demo' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombre?: string;

  @ApiPropertyOptional({ example: 'https://ejemplo.com/avatar.jpg' })
  @IsOptional()
  @IsUrl()
  fotoPerfil?: string;

  @ApiPropertyOptional({ example: 'https://ejemplo.com/portada.jpg' })
  @IsOptional()
  @IsUrl()
  fotoApaisada?: string;

  @ApiPropertyOptional({ example: 75.5, description: 'Peso en kg' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(25)
  @Max(300)
  peso?: number;

  @ApiPropertyOptional({ example: '1999-05-15' })
  @IsOptional()
  @IsDateString()
  fechaNacimiento?: string;

  @ApiPropertyOptional({ enum: Sexo })
  @IsOptional()
  @IsEnum(Sexo)
  sexo?: Sexo;

  @ApiPropertyOptional({ example: 175, description: 'Altura en cm' })
  @IsOptional()
  @IsInt()
  @Min(80)
  @Max(250)
  altura?: number;

  @ApiPropertyOptional({ enum: NivelActividad })
  @IsOptional()
  @IsEnum(NivelActividad)
  nivelActividad?: NivelActividad;

  @ApiPropertyOptional({ example: 45, description: 'Tiempo máximo en minutos' })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(300)
  tiempoMaxCocina?: number;

  @ApiPropertyOptional({ enum: NivelInteres })
  @IsOptional()
  @IsEnum(NivelInteres)
  interesEnAprender?: NivelInteres;

  @ApiPropertyOptional({ enum: FrecuenciaCompra })
  @IsOptional()
  @IsEnum(FrecuenciaCompra)
  frecCompra?: FrecuenciaCompra;

  @ApiPropertyOptional({ enum: ObjetivoCalorico })
  @IsOptional()
  @IsEnum(ObjetivoCalorico)
  objetivoCalorico?: ObjetivoCalorico;

  @ApiPropertyOptional({
    example: 0.5,
    description:
      'Variación semanal objetivo en kg (valor positivo; el sentido lo define objetivoCalorico)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.05)
  @Max(2)
  ritmoVarianzaPeso?: number;

  @ApiPropertyOptional({ enum: Dieta, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(Dieta, { each: true })
  dieta?: Dieta[];

  @ApiPropertyOptional({ enum: UtensilioCocina, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(UtensilioCocina, { each: true })
  utensiliosCocina?: UtensilioCocina[];

  @ApiPropertyOptional({
    type: HorarioSemanalDto,
    description: 'Plantilla JSONB semanal (lunes a domingo)',
    example: {
      lunes: {
        puedeCocinar: true,
        tiempoDisponible: 40,
        comidas: [
          {
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            requiereTupper: false,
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