import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class UpsertResenaDto {
  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  nota!: number;

  @ApiPropertyOptional({
    example: 'Muy rápida de hacer y queda genial para llevar en tupper.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  descripcion?: string;
}