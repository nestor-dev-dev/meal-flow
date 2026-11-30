import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { AdminOnly } from '../../common/decorators/admin-only.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { CreateIngredientDto } from './dto/create-ingredient.dto.js';
import { CreateSolicitudDto } from './dto/create-solicitud.dto.js';
import { SearchIngredientsDto } from './dto/search-ingredients.dto.js';
import { UpdateIngredientDto } from './dto/update-ingredient.dto.js';
import { IngredientsService } from './ingredients.service.js';

@ApiTags('Ingredients')
@Controller('ingredients')
export class IngredientsController {
  constructor(private readonly ingredientsService: IngredientsService) {}

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'Listar categorías y subcategorías de alimentos' })
  getCategories() {
    return this.ingredientsService.getCategories();
  }

  @Public()
  @Get()
  @ApiOperation({ summary: 'Buscar ingredientes del catálogo con filtros y paginación' })
  search(@Query() query: SearchIngredientsDto) {
    return this.ingredientsService.search(query);
  }

  @Post('solicitudes')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Solicitar un nuevo ingrediente (suma +1 si ya estaba pedido)' })
  createSolicitud(@Body() dto: CreateSolicitudDto) {
    return this.ingredientsService.createSolicitud(dto);
  }

  @AdminOnly()
  @Get('solicitudes')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Listar solicitudes de nuevos ingredientes' })
  getSolicitudes() {
    return this.ingredientsService.getSolicitudes();
  }

  @AdminOnly()
  @Delete('solicitudes/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Eliminar o cerrar una solicitud de ingrediente' })
  @ApiParam({
    name: 'id',
    description: 'ID de la solicitud a eliminar',
    schema: { type: 'integer', default: 1 },
  })
  removeSolicitud(@Param('id', ParseIntPipe) id: number) {
    return this.ingredientsService.removeSolicitud(id);
  }

  @AdminOnly()
  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Crear un nuevo ingrediente en el catálogo' })
  create(@Body() dto: CreateIngredientDto) {
    return this.ingredientsService.create(dto);
  }

  @Public()
  @Get(':id')
  @ApiOperation({
    summary: 'Ver detalle completo de un ingrediente y sus mediciones alternativas',
  })
  @ApiParam({
    name: 'id',
    description: 'ID del ingrediente (3000+ para pruebas; 680-2713 catálogo BEDCA)',
    schema: { type: 'integer', default: 3000 },
  })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.ingredientsService.findOne(id);
  }

  @AdminOnly()
  @Patch(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Editar un ingrediente del catálogo' })
  @ApiParam({
    name: 'id',
    description: 'ID del ingrediente a editar (3000 para pruebas)',
    schema: { type: 'integer', default: 3000 },
  })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateIngredientDto,
  ) {
    return this.ingredientsService.update(id, dto);
  }

  @AdminOnly()
  @Delete(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Eliminar un ingrediente del catálogo' })
  @ApiParam({
    name: 'id',
    description: 'ID del ingrediente a eliminar (3000 para pruebas)',
    schema: { type: 'integer', default: 3000 },
  })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.ingredientsService.remove(id);
  }
}