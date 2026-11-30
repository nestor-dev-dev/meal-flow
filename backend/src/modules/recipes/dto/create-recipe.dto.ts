import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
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
import {
  Dificultad,
  TipoComida,
  TipoPlato,
  UtensilioCocina,
} from '../../../generated/prisma/client.js';

export class RecipeIngredientItemDto {
  @ApiProperty({
    example: 2297,
    description: 'ID del ingrediente en la tabla ingredients (ej. 2297 = Pollo, pechuga, plancha)',
  })
  @IsInt()
  @Min(1)
  ingredienteId!: number;

  @ApiProperty({
    example: 300,
    description: 'Cantidad total en gramos para toda la receta',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.1)
  cantidad!: number;
}

export class CreateRecipeDto {
  @ApiProperty({ example: 'Arroz con pollo y calabacín' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nombre!: string;

  @ApiPropertyOptional({
    example: 'Receta rápida y equilibrada ideal para tuppers de la semana.',
  })
  @IsOptional()
  @IsString()
  descripcion?: string;

  @ApiPropertyOptional({ example: 'https://ejemplo.com/receta-pollo.jpg' })
  @IsOptional()
  @IsUrl()
  foto?: string;

  @ApiPropertyOptional({ example: 'https://youtube.com/watch?v=demo123' })
  @IsOptional()
  @IsUrl()
  videoUrl?: string;

  @ApiProperty({
    type: [String],
    example: [
      'Cuece el arroz en agua con sal durante 15 minutos.',
      'Saltea el calabacín troceado con el aceite de oliva.',
      'Añade la pechuga de pollo a la plancha y mezcla todo.',
    ],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  pasos!: string[];

  @ApiProperty({ enum: Dificultad, example: Dificultad.FACIL })
  @IsEnum(Dificultad)
  dificultad!: Dificultad;

  @ApiProperty({ example: 2, minimum: 1, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  raciones!: number;

  @ApiPropertyOptional({
    example: 25,
    description: 'Tiempo estimado inicial en minutos (inicializa tiempoMedio)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  tiempoEstimado?: number;

  @ApiPropertyOptional({ example: 4, default: 3, minimum: 1, maximum: 14 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(14)
  maxNevera?: number;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  @IsBoolean()
  esCongelable?: boolean;

  @ApiProperty({ enum: TipoPlato, example: TipoPlato.PLATO_PRINCIPAL })
  @IsEnum(TipoPlato)
  tipoPlato!: TipoPlato;

  @ApiProperty({
    enum: TipoComida,
    isArray: true,
    example: [TipoComida.COMIDA, TipoComida.CENA],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsEnum(TipoComida, { each: true })
  tipoComida!: TipoComida[];

  @ApiPropertyOptional({
    enum: UtensilioCocina,
    isArray: true,
    example: [UtensilioCocina.SARTEN, UtensilioCocina.OLLA],
  })
  @IsOptional()
  @IsArray()
  @IsEnum(UtensilioCocina, { each: true })
  utensiliosCocina?: UtensilioCocina[];

  @ApiProperty({
    type: [RecipeIngredientItemDto],
    example: [
      { ingredienteId: 2297, cantidad: 300 },
      { ingredienteId: 2660, cantidad: 160 },
      { ingredienteId: 2376, cantidad: 200 },
      { ingredienteId: 2544, cantidad: 20 },
    ],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RecipeIngredientItemDto)
  ingredientes!: RecipeIngredientItemDto[];
}