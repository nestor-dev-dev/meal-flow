import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Categoría Demo Prueba' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ example: 'Alimentos de prueba para validar el panel admin' })
  @IsOptional()
  @IsString()
  examples?: string;
}

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}

export class CreateSubcategoryDto {
  @ApiProperty({
    example: 100,
    description: 'ID de la categoría padre (100 para pruebas)',
  })
  @IsInt()
  @Min(1)
  categoryId!: number;

  @ApiProperty({ example: 'Subcategoría Demo Principal' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ example: 'Ejemplos de la subcategoría de prueba' })
  @IsOptional()
  @IsString()
  examples?: string;
}

export class UpdateSubcategoryDto extends PartialType(CreateSubcategoryDto) {}