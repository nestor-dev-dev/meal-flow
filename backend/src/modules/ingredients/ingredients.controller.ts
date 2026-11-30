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
import {
  CreateCategoryDto,
  CreateSubcategoryDto,
  UpdateCategoryDto,
  UpdateSubcategoryDto,
} from './dto/category.dto.js';
import { CreateIngredientDto } from './dto/create-ingredient.dto.js';
import { CreateSolicitudDto } from './dto/create-solicitud.dto.js';
import { CreateMedicionDto, UpdateMedicionDto } from './dto/medicion.dto.js';
import { SearchIngredientsDto } from './dto/search-ingredients.dto.js';
import { UpdateIngredientDto } from './dto/update-ingredient.dto.js';
import { IngredientsService } from './ingredients.service.js';

@ApiTags('Ingredients')
@Controller('ingredients')
export class IngredientsController {
  constructor(private readonly ingredientsService: IngredientsService) {}

  // ============================================================================
  // CATEGORÍAS Y SUBCATEGORÍAS
  // ============================================================================

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'Listar categorías y subcategorías de alimentos' })
  getCategories() {
    return this.ingredientsService.getCategories();
  }

  @AdminOnly()
  @Post('categories')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Crear una nueva categoría de alimentos' })
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.ingredientsService.createCategory(dto);
  }

  @AdminOnly()
  @Patch('categories/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Editar una categoría de alimentos' })
  @ApiParam({
    name: 'id',
    description: 'ID de la categoría (100 para pruebas)',
    schema: { type: 'integer', default: 100 },
  })
  updateCategory(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.ingredientsService.updateCategory(id, dto);
  }

  @AdminOnly()
  @Delete('categories/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Eliminar una categoría sin ingredientes asociados' })
  @ApiParam({
    name: 'id',
    description: 'ID de la categoría a eliminar (100 para pruebas)',
    schema: { type: 'integer', default: 100 },
  })
  removeCategory(@Param('id', ParseIntPipe) id: number) {
    return this.ingredientsService.removeCategory(id);
  }

  @AdminOnly()
  @Post('subcategories')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Crear una nueva subcategoría de alimentos' })
  createSubcategory(@Body() dto: CreateSubcategoryDto) {
    return this.ingredientsService.createSubcategory(dto);
  }

  @AdminOnly()
  @Patch('subcategories/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Editar una subcategoría de alimentos' })
  @ApiParam({
    name: 'id',
    description: 'ID de la subcategoría (100 para pruebas)',
    schema: { type: 'integer', default: 100 },
  })
  updateSubcategory(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSubcategoryDto,
  ) {
    return this.ingredientsService.updateSubcategory(id, dto);
  }

  @AdminOnly()
  @Delete('subcategories/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Eliminar una subcategoría sin ingredientes asociados' })
  @ApiParam({
    name: 'id',
    description: 'ID de la subcategoría a eliminar (100 o 101 para pruebas)',
    schema: { type: 'integer', default: 100 },
  })
  removeSubcategory(@Param('id', ParseIntPipe) id: number) {
    return this.ingredientsService.removeSubcategory(id);
  }

  // ============================================================================
  // SOLICITUDES DE NUEVOS INGREDIENTES
  // ============================================================================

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

  // ============================================================================
  // CATÁLOGO Y CRUD DE INGREDIENTES
  // ============================================================================

  @Public()
  @Get()
  @ApiOperation({ summary: 'Buscar ingredientes del catálogo con filtros y paginación' })
  search(@Query() query: SearchIngredientsDto) {
    return this.ingredientsService.search(query);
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

  // ============================================================================
  // SUBCATEGORÍAS SECUNDARIAS Y MEDICIONES ALTERNATIVAS DE UN INGREDIENTE
  // ============================================================================

  @AdminOnly()
  @Post(':id/subcategories/:subcategoryId')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Asignar una subcategoría secundaria a un ingrediente' })
  @ApiParam({
    name: 'id',
    description: 'ID del ingrediente (3000 para pruebas)',
    schema: { type: 'integer', default: 3000 },
  })
  @ApiParam({
    name: 'subcategoryId',
    description: 'ID de la subcategoría secundaria (101 para pruebas)',
    schema: { type: 'integer', default: 101 },
  })
  addSecondarySubcategory(
    @Param('id', ParseIntPipe) id: number,
    @Param('subcategoryId', ParseIntPipe) subcategoryId: number,
  ) {
    return this.ingredientsService.addSecondarySubcategory(id, subcategoryId);
  }

  @AdminOnly()
  @Delete(':id/subcategories/:subcategoryId')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Desvincular una subcategoría secundaria de un ingrediente' })
  @ApiParam({
    name: 'id',
    description: 'ID del ingrediente (3000 para pruebas)',
    schema: { type: 'integer', default: 3000 },
  })
  @ApiParam({
    name: 'subcategoryId',
    description: 'ID de la subcategoría secundaria (101 para pruebas)',
    schema: { type: 'integer', default: 101 },
  })
  removeSecondarySubcategory(
    @Param('id', ParseIntPipe) id: number,
    @Param('subcategoryId', ParseIntPipe) subcategoryId: number,
  ) {
    return this.ingredientsService.removeSecondarySubcategory(
      id,
      subcategoryId,
    );
  }

  @AdminOnly()
  @Post(':id/mediciones')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Añadir una medición alternativa a un ingrediente' })
  @ApiParam({
    name: 'id',
    description: 'ID del ingrediente (3000 para pruebas)',
    schema: { type: 'integer', default: 3000 },
  })
  addMedicion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateMedicionDto,
  ) {
    return this.ingredientsService.addMedicion(id, dto);
  }

  @AdminOnly()
  @Patch(':id/mediciones/:medicionId')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Editar una medición alternativa' })
  @ApiParam({
    name: 'id',
    description: 'ID del ingrediente (3000 para pruebas)',
    schema: { type: 'integer', default: 3000 },
  })
  @ApiParam({
    name: 'medicionId',
    description: 'ID de la medición alternativa (1000 para pruebas)',
    schema: { type: 'integer', default: 1000 },
  })
  updateMedicion(
    @Param('id', ParseIntPipe) id: number,
    @Param('medicionId', ParseIntPipe) medicionId: number,
    @Body() dto: UpdateMedicionDto,
  ) {
    return this.ingredientsService.updateMedicion(id, medicionId, dto);
  }

  @AdminOnly()
  @Delete(':id/mediciones/:medicionId')
  @ApiBearerAuth()
  @ApiOperation({ summary: '[Admin] Eliminar una medición alternativa' })
  @ApiParam({
    name: 'id',
    description: 'ID del ingrediente (3000 para pruebas)',
    schema: { type: 'integer', default: 3000 },
  })
  @ApiParam({
    name: 'medicionId',
    description: 'ID de la medición alternativa (1000 para pruebas)',
    schema: { type: 'integer', default: 1000 },
  })
  removeMedicion(
    @Param('id', ParseIntPipe) id: number,
    @Param('medicionId', ParseIntPipe) medicionId: number,
  ) {
    return this.ingredientsService.removeMedicion(id, medicionId);
  }
}