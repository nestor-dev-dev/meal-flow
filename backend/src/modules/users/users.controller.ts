import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { OptionalAuth } from '../../common/decorators/optional-auth.decorator.js';
import type { JwtPayload } from '../../common/interfaces/jwt-payload.interface.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UsersService } from './users.service.js';
import { AddAlergiasGrupoDto } from './dto/add-alergias-grupo.dto.js';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Patch('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Actualizar perfil, biometría y preferencias' })
  updateMe(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateMe(user.sub, dto);
  }
  
  @Post('me/alergias/grupo')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Bloquear alergias por categoría o subcategoría (primaria + trazas secundarias)',
  })
  addAlergiasPorGrupo(
    @CurrentUser() user: JwtPayload,
    @Body() dto: AddAlergiasGrupoDto,
  ) {
    return this.usersService.addAlergiasPorGrupo(user.sub, dto);
  }

  @Get('me/alergias')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar ingredientes que el usuario no puede tomar' })
  getAlergias(@CurrentUser() user: JwtPayload) {
    return this.usersService.getAlergias(user.sub);
  }

  @Post('me/alergias/:ingredienteId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Añadir un ingrediente a la lista de alergias/restricciones' })
  @ApiParam({
    name: 'ingredienteId',
    description: 'ID del ingrediente en la tabla ingredients (ej. 800 = Bonito del norte)',
    schema: { type: 'integer', default: 800 },
  })
  addAlergia(
    @CurrentUser() user: JwtPayload,
    @Param('ingredienteId', ParseIntPipe) ingredienteId: number,
  ) {
    return this.usersService.addAlergia(user.sub, ingredienteId);
  }

  @Delete('me/alergias/:ingredienteId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Eliminar un ingrediente de la lista de alergias/restricciones' })
  @ApiParam({
    name: 'ingredienteId',
    description: 'ID del ingrediente a eliminar de restricciones',
    schema: { type: 'integer', default: 800 },
  })
  removeAlergia(
    @CurrentUser() user: JwtPayload,
    @Param('ingredienteId', ParseIntPipe) ingredienteId: number,
  ) {
    return this.usersService.removeAlergia(user.sub, ingredienteId);
  }

  @Post(':id/seguir')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Seguir a un usuario (actualiza contadores en transacción)' })
  @ApiParam({
    name: 'id',
    description: 'ID numérico del usuario al que quieres seguir',
    schema: { type: 'integer', default: 3 },
  })
  followUser(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) targetUserId: number,
  ) {
    return this.usersService.followUser(user.sub, targetUserId);
  }

  @Delete(':id/seguir')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Dejar de seguir a un usuario (actualiza contadores en transacción)' })
  @ApiParam({
    name: 'id',
    description: 'ID numérico del usuario al que quieres dejar de seguir',
    schema: { type: 'integer', default: 3 },
  })
  unfollowUser(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) targetUserId: number,
  ) {
    return this.usersService.unfollowUser(user.sub, targetUserId);
  }

  @OptionalAuth()
  @Get(':usuario')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Ver perfil público de un usuario (compatible con invitados)',
  })
  @ApiParam({
    name: 'usuario',
    description: 'Nombre de usuario (@usuario) a consultar',
    schema: { type: 'string', default: 'usuario_demo' },
  })
  getPublicProfile(
    @Param('usuario') usuario: string,
    @CurrentUser() currentUser: JwtPayload | null,
  ) {
    return this.usersService.getPublicProfile(usuario, currentUser?.sub ?? null);
  }
}