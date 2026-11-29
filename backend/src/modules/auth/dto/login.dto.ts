import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    example: 'demo@ejemplo.com',
    description: 'Puede ser el correo electrónico o el nombre de usuario.',
  })
  @IsString()
  @IsNotEmpty()
  identificador!: string;

  @ApiProperty({ example: 'ClaveDemo123' })
  @IsString()
  @IsNotEmpty()
  contrasena!: string;
}