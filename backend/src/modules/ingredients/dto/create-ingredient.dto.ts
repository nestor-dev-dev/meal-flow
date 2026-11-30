import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

const NUTRISCORES = ['A', 'B', 'C', 'D', 'E'] as const;

export class CreateIngredientDto {
  @ApiProperty({ example: 'Ingrediente Demo Prueba' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ enum: NUTRISCORES, example: 'A' })
  @IsIn(NUTRISCORES)
  nutriscoreAprox!: (typeof NUTRISCORES)[number];

  @ApiProperty({
    example: 1,
    description: 'ID de la subcategoría en food_subcategories',
  })
  @IsInt()
  @Min(1)
  subcategoryId!: number;

  @ApiPropertyOptional({ example: 120.5 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  energyKcal?: number;

  @ApiPropertyOptional({ example: 18.4 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  proteinG?: number;

  @ApiPropertyOptional({ example: 3.2 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  fatG?: number;

  @ApiPropertyOptional({ example: 4.5 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  carbsG?: number;

  @ApiPropertyOptional({ example: 1.8 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  fiberG?: number;

  @ApiPropertyOptional({ example: 0.7 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  saturatedFatG?: number;

  @ApiPropertyOptional({ example: 1.1 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  sugarG?: number;

  @ApiPropertyOptional({ example: 55 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  sodiumMg?: number;

  @ApiPropertyOptional({ example: 12 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  vitaminCMg?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  calciumMg?: number;

  @ApiPropertyOptional({ example: 1.6 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  ironMg?: number;

  @ApiPropertyOptional({ example: 280 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  potassiumMg?: number;
}