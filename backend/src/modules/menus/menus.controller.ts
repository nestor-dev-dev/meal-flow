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
import { Public } from '../../common/decorators/public.decorator.js';
import type { JwtPayload } from '../../common/interfaces/jwt-payload.interface.js';
import { CreateCasillaDto } from './dto/create-casilla.dto.js';
import { CreateMenuDto } from './dto/create-menu.dto.js';
import {
  GenerateMenuDto,
  PreviewMenuInvitadoDto,
} from './dto/generate-menu.dto.js';
import { AltaPuntualDto, RerollCasillaDto } from './dto/reroll-casilla.dto.js';
import { UpdateCasillaDto } from './dto/update-casilla.dto.js';
import { UpdateListaCompraItemDto } from './dto/update-lista-compra-item.dto.js';
import { UpdateMenuDto } from './dto/update-menu.dto.js';
import { MenusService } from './menus.service.js';

@ApiTags('Menus')
@ApiBearerAuth()
@Controller('menus')
export class MenusController {
  constructor(private readonly menusService: MenusService) {}

  @Public()
  @Post('preview')
  @ApiOperation({
    summary:
      'Generar previsualización de menú en modo invitado (stateless, no guarda en BD)',
  })
  previewInvitado(@Body() dto: PreviewMenuInvitadoDto) {
    return this.menusService.previewMenuInvitado(dto);
  }

  @Post('generar')
  @ApiOperation({
    summary:
      'Generar y guardar automáticamente un menú completo con tuppers, Desperdicio Cero y lista de la compra',
  })
  generar(@CurrentUser() user: JwtPayload, @Body() dto: GenerateMenuDto) {
    return this.menusService.generarMenuUsuario(user.sub, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar todos los menús del usuario autenticado' })
  findMine(@CurrentUser() user: JwtPayload) {
    return this.menusService.findMine(user.sub);
  }

  @Post()
  @ApiOperation({ summary: 'Crear un nuevo menú para un rango de fechas' })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateMenuDto) {
    return this.menusService.create(user.sub, dto);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver detalle completo de un menú con sus casillas y tuppers',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del menú',
    schema: { type: 'integer', default: 1 },
  })
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.menusService.findOne(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar fechas o lista de la compra de un menú' })
  @ApiParam({
    name: 'id',
    description: 'ID del menú a editar',
    schema: { type: 'integer', default: 1 },
  })
  update(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateMenuDto,
  ) {
    return this.menusService.update(id, user, dto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar un menú y todas sus casillas en cascada',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del menú a eliminar',
    schema: { type: 'integer', default: 1 },
  })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.menusService.remove(id, user);
  }

  @Post(':id/casillas/alta-puntual')
  @ApiOperation({
    summary:
      'Alta puntual (botón "+"): añade una comida en día libre (cocinada ese día o como tupper del día cocinable anterior)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del menú',
    schema: { type: 'integer', default: 1 },
  })
  altaPuntual(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AltaPuntualDto,
  ) {
    return this.menusService.altaPuntual(id, user, dto);
  }

  @Post(':id/casillas')
  @ApiOperation({
    summary: 'Añadir una casilla de comida (o tupper) a un menú',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del menú',
    schema: { type: 'integer', default: 1 },
  })
  addCasilla(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateCasillaDto,
  ) {
    return this.menusService.addCasilla(id, user, dto);
  }

  @Post(':id/casillas/:casillaId/reroll')
  @ApiOperation({
    summary:
      'Reroll de plato: sustituye receta (redirigiendo a origen si es tupper), actualiza tuppers en cascada, hace merge de listaCompra y penaliza en Algoritmo 6',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del menú',
    schema: { type: 'integer', default: 1 },
  })
  @ApiParam({
    name: 'casillaId',
    description: 'ID de la casilla',
    schema: { type: 'integer', default: 1 },
  })
  rerollCasilla(
    @Param('id', ParseIntPipe) id: number,
    @Param('casillaId', ParseIntPipe) casillaId: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: RerollCasillaDto,
  ) {
    return this.menusService.rerollCasilla(id, casillaId, user, dto);
  }

  @Patch(':id/casillas/:casillaId')
  @ApiOperation({ summary: 'Editar una casilla de un menú' })
  @ApiParam({
    name: 'id',
    description: 'ID del menú',
    schema: { type: 'integer', default: 1 },
  })
  @ApiParam({
    name: 'casillaId',
    description: 'ID de la casilla a editar',
    schema: { type: 'integer', default: 1 },
  })
  updateCasilla(
    @Param('id', ParseIntPipe) id: number,
    @Param('casillaId', ParseIntPipe) casillaId: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateCasillaDto,
  ) {
    return this.menusService.updateCasilla(id, casillaId, user, dto);
  }

  @Delete(':id/casillas/:casillaId')
  @ApiOperation({ summary: 'Eliminar una casilla de un menú' })
  @ApiParam({
    name: 'id',
    description: 'ID del menú',
    schema: { type: 'integer', default: 1 },
  })
  @ApiParam({
    name: 'casillaId',
    description: 'ID de la casilla a eliminar',
    schema: { type: 'integer', default: 2 },
  })
  removeCasilla(
    @Param('id', ParseIntPipe) id: number,
    @Param('casillaId', ParseIntPipe) casillaId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.menusService.removeCasilla(id, casillaId, user);
  }

  @Post(':id/lista-compra')
  @ApiOperation({
    summary:
      'Calcular y guardar la lista de la compra inteligente (ml/L, mg/g/kg, ~uds, fechaPrimerCocinado y merge)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del menú',
    schema: { type: 'integer', default: 1 },
  })
  generarListaCompra(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.menusService.generarListaCompra(id, user);
  }

  @Patch(':id/lista-compra/items/:ingredienteId')
  @ApiOperation({
    summary:
      'Editar un ítem de la lista de la compra (despensa en casa, gramos extra o marcar comprado)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del menú',
    schema: { type: 'integer', default: 1 },
  })
  @ApiParam({
    name: 'ingredienteId',
    description: 'ID del ingrediente en la lista',
    schema: { type: 'integer', default: 2297 },
  })
  updateItemListaCompra(
    @Param('id', ParseIntPipe) id: number,
    @Param('ingredienteId', ParseIntPipe) ingredienteId: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateListaCompraItemDto,
  ) {
    return this.menusService.updateItemListaCompra(
      id,
      ingredienteId,
      user,
      dto,
    );
  }
}