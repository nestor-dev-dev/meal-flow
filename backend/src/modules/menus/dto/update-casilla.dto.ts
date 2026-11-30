import { PartialType } from '@nestjs/swagger';
import { CreateCasillaDto } from './create-casilla.dto.js';

export class UpdateCasillaDto extends PartialType(CreateCasillaDto) {}