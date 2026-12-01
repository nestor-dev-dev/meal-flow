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
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { OptionalAuth } from '../../common/decorators/optional-auth.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import type { JwtPayload } from '../../common/interfaces/jwt-payload.interface.js';
import { CreateRecipeDto } from './dto/create-recipe.dto.js';
import { FeedRecipesDto } from './dto/feed-recipes.dto.js';
import { SearchRecipesDto } from './dto/search-recipes.dto.js';
import { UpdateRecipeDto } from './dto/update-recipe.dto.js';
import { UpsertResenaDto } from './dto/upsert-resena.dto.js';
import { VoteTimeDto } from './dto/vote-time.dto.js';
import { RecipesService } from './recipes.service.js';

@ApiTags('Recipes')
@Controller('recipes')
export class RecipesController {
  constructor(private readonly recipesService: RecipesService) {}

  @OptionalAuth()
  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Buscar recetas activas con filtros y paginación' })
  search(@Query() query: SearchRecipesDto) {
    return this.recipesService.search(query);
  }

  @OptionalAuth()
  @Get('feed')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Feed infinito de descubrimiento (lotes de 30, solo no guardadas, ordenado por afinidad + sessionSeed)',
  })
  getFeed(
    @CurrentUser() user: JwtPayload | null,
    @Query() query: FeedRecipesDto,
  ) {
    return this.recipesService.getFeed(user?.sub ?? null, query);
  }

  @Get('me/guardadas')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar recetas guardadas en favoritos del usuario' })
  getSavedRecipes(@CurrentUser() user: JwtPayload) {
    return this.recipesService.getSavedRecipes(user.sub);
  }

  @Post()
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Crear una nueva receta (calcula macros por ración y puntuacionSalud)',
  })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateRecipeDto) {
    return this.recipesService.create(user.sub, dto);
  }

  @OptionalAuth()
  @Get(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ver detalle completo de una receta' })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta',
    schema: { type: 'integer', default: 1 },
  })
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload | null,
  ) {
    return this.recipesService.findOne(id, user?.sub ?? null);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Editar una receta (solo creador o admin; recalcula macros si cambian ingredientes/raciones)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta a editar',
    schema: { type: 'integer', default: 1 },
  })
  update(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateRecipeDto,
  ) {
    return this.recipesService.update(id, user, dto);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Dar de baja una receta (borrado lógico con fechaBaja)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta a dar de baja',
    schema: { type: 'integer', default: 1 },
  })
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.recipesService.softDelete(id, user);
  }

  @Post(':id/guardar')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Guardar una receta en favoritos (LeGusta + sube afinidad)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta a guardar',
    schema: { type: 'integer', default: 1 },
  })
  saveRecipe(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.recipesService.saveRecipe(user.sub, id);
  }

  @Delete(':id/guardar')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Quitar una receta de favoritos (LeGusta)' })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta a quitar de favoritos',
    schema: { type: 'integer', default: 1 },
  })
  unsaveRecipe(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.recipesService.unsaveRecipe(user.sub, id);
  }

  @Post(':id/dislike')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Marcar dislike en una receta (baja afinidad de receta e ingredientes con suelo en 5)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta',
    schema: { type: 'integer', default: 1 },
  })
  dislikeRecipe(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.recipesService.dislikeRecipe(user.sub, id);
  }

  @Public()
  @Get(':id/resenas')
  @ApiOperation({ summary: 'Listar reseñas de una receta' })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta',
    schema: { type: 'integer', default: 1 },
  })
  getResenas(@Param('id', ParseIntPipe) id: number) {
    return this.recipesService.getResenas(id);
  }

  @Post(':id/resenas')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Crear o actualizar tu reseña de una receta (recalcula notaMedia y afinidad)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta a valorar',
    schema: { type: 'integer', default: 1 },
  })
  upsertResena(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpsertResenaDto,
  ) {
    return this.recipesService.upsertResena(id, user.sub, dto);
  }

  @Delete(':id/resenas')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Eliminar tu reseña de una receta (recalcula notaMedia)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta',
    schema: { type: 'integer', default: 1 },
  })
  removeResena(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.recipesService.removeResena(id, user.sub);
  }

  @Post(':id/votar-tiempo')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Votar tiempo real de cocinado (1 voto por usuario, con filtro anti-trolls)',
  })
  @ApiParam({
    name: 'id',
    description: 'ID de la receta',
    schema: { type: 'integer', default: 2 },
  })
  votarTiempo(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
    @Body() dto: VoteTimeDto,
  ) {
    return this.recipesService.votarTiempo(id, user.sub, dto);
  }
}