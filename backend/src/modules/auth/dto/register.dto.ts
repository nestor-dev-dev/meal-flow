import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'Usuario Demo' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombre!: string;

  @ApiProperty({ example: 'usuario_demo' })
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  @Matches(/^[a-zA-Z0-9_.-]+$/, {
    message:
      'El usuario solo puede contener letras, números, puntos, guiones y guiones bajos.',
  })
  usuario!: string;

  @ApiProperty({ example: 'demo@ejemplo.com' })
  @IsEmail()
  @MaxLength(150)
  correo!: string;

  @ApiProperty({ example: 'ClaveDemo123', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  contrasena!: string;
}