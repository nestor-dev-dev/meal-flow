import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import type { JwtPayload } from '../../common/interfaces/jwt-payload.interface.js';
import { AlgorithmService } from './algorithm.service.js';
import { PreviewObjetivosDto } from './dto/preview-objetivos.dto.js';

@ApiTags('Algorithm')
@Controller('algorithm')
export class AlgorithmController {
  constructor(private readonly algorithmService: AlgorithmService) {}

  @Get('objetivos')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Calcular calorías y rangos diarios objetivo del usuario autenticado',
  })
  getObjetivosUsuario(@CurrentUser() user: JwtPayload) {
    return this.algorithmService.getObjetivosUsuario(user.sub);
  }

  @Public()
  @Post('objetivos/preview')
  @ApiOperation({
    summary: 'Calcular calorías y rangos diarios en modo invitado (sin guardar en BD)',
  })
  previewObjetivos(@Body() dto: PreviewObjetivosDto) {
    return this.algorithmService.previewObjetivosInvitado(dto);
  }
}