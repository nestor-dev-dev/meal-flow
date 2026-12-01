import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../../common/interfaces/jwt-payload.interface.js';
import { Prisma, UtensilioCocina } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  AFINIDAD_DEFAULT,
  calcularNuevaAfinidadIngrediente,
  calcularNuevaAfinidadReceta,
  calcularScoreFeed,
  TipoEventoAfinidad,
} from '../algorithm/engine/affinity.engine.js';
import { buildStrictDietExcludeWhere } from '../algorithm/engine/diet-filters.js';
import { procesarVotoTiempo } from '../algorithm/engine/time-interpolation.engine.js';
import {
  CreateRecipeDto,
  RecipeIngredientItemDto,
} from './dto/create-recipe.dto.js';
import { FeedRecipesDto } from './dto/feed-recipes.dto.js';
import { SearchRecipesDto } from './dto/search-recipes.dto.js';
import { UpdateRecipeDto } from './dto/update-recipe.dto.js';
import { UpsertResenaDto } from './dto/upsert-resena.dto.js';
import { VoteTimeDto } from './dto/vote-time.dto.js';

const NUTRISCORE_POINTS: Record<string, number> = {
  A: 100,
  B: 80,
  C: 60,
  D: 35,
  E: 15,
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

@Injectable()
export class RecipesService {
  constructor(private readonly prisma: PrismaService) {}

  // ============================================================================
  // HELPER TRANSACCIONAL DE AFINIDAD CONTINUA (ALGORITMO 6 - SPARSE ROWS)
  // ============================================================================

  private async aplicarEventoAfinidadTx(
    tx: Prisma.TransactionClient,
    userId: number,
    recetaId: number,
    evento: TipoEventoAfinidad,
    notaResena?: number,
    notaAnterior?: number,
  ) {
    const [actualReceta, ingredientesReceta] = await Promise.all([
      tx.algoritmoReceta.findUnique({
        where: { userId_recetaId: { userId, recetaId } },
        select: { puntuacion: true },
      }),
      tx.recetaIngrediente.findMany({
        where: { recetaId },
        select: { ingredienteId: true },
      }),
    ]);

    const nuevaNotaReceta = calcularNuevaAfinidadReceta(
      actualReceta?.puntuacion ?? AFINIDAD_DEFAULT,
      evento,
      notaResena,
      notaAnterior,
    );

    await tx.algoritmoReceta.upsert({
      where: { userId_recetaId: { userId, recetaId } },
      create: { userId, recetaId, puntuacion: nuevaNotaReceta },
      update: { puntuacion: nuevaNotaReceta },
    });

    const ingIds = ingredientesReceta.map((i) => i.ingredienteId);
    if (ingIds.length > 0) {
      const actualesIng = await tx.algoritmoIngrediente.findMany({
        where: { userId, ingredienteId: { in: ingIds } },
        select: { ingredienteId: true, puntuacion: true },
      });
      const mapaActual = new Map(
        actualesIng.map((a) => [a.ingredienteId, a.puntuacion]),
      );

      for (const ingId of ingIds) {
        const nuevaNotaIng = calcularNuevaAfinidadIngrediente(
          mapaActual.get(ingId) ?? AFINIDAD_DEFAULT,
          evento,
          notaResena,
          notaAnterior,
        );
        await tx.algoritmoIngrediente.upsert({
          where: { userId_ingredienteId: { userId, ingredienteId: ingId } },
          create: { userId, ingredienteId: ingId, puntuacion: nuevaNotaIng },
          update: { puntuacion: nuevaNotaIng },
        });
      }
    }

    return nuevaNotaReceta;
  }

  // ============================================================================
  // CÁLCULO NUTRICIONAL POR RACIÓN + PUNTUACIÓN DE SALUD (0..100)
  // ============================================================================

  private async calcularNutricion(
    items: RecipeIngredientItemDto[],
    raciones: number,
  ) {
    const cantidadesPorId = new Map<number, number>();
    for (const item of items) {
      cantidadesPorId.set(
        item.ingredienteId,
        (cantidadesPorId.get(item.ingredienteId) ?? 0) + item.cantidad,
      );
    }

    const ids = Array.from(cantidadesPorId.keys());
    const ingredientesDb = await this.prisma.ingrediente.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        nutriscoreAprox: true,
        energyKcal: true,
        proteinG: true,
        carbsG: true,
        fatG: true,
        sugarG: true,
        fiberG: true,
        saturatedFatG: true,
        sodiumMg: true,
        ironMg: true,
      },
    });

    if (ingredientesDb.length !== ids.length) {
      const encontrados = new Set(ingredientesDb.map((i) => i.id));
      const faltantes = ids.filter((id) => !encontrados.has(id));
      throw new BadRequestException(
        `Los siguientes ingredientes no existen: ${faltantes.join(', ')}.`,
      );
    }

    let calorias = 0;
    let proteinas = 0;
    let carbohidratos = 0;
    let grasas = 0;
    let azucares = 0;
    let fibra = 0;
    let grasasSaturadas = 0;
    let sodio = 0;
    let hierro = 0;
    let pesoTotal = 0;
    let saludPonderada = 0;

    for (const ing of ingredientesDb) {
      const gramos = cantidadesPorId.get(ing.id) ?? 0;
      const factor = gramos / 100;

      calorias += Number(ing.energyKcal ?? 0) * factor;
      proteinas += Number(ing.proteinG ?? 0) * factor;
      carbohidratos += Number(ing.carbsG ?? 0) * factor;
      grasas += Number(ing.fatG ?? 0) * factor;
      azucares += Number(ing.sugarG ?? 0) * factor;
      fibra += Number(ing.fiberG ?? 0) * factor;
      grasasSaturadas += Number(ing.saturatedFatG ?? 0) * factor;
      sodio += Number(ing.sodiumMg ?? 0) * factor;
      hierro += Number(ing.ironMg ?? 0) * factor;

      pesoTotal += gramos;
      const puntos =
        NUTRISCORE_POINTS[ing.nutriscoreAprox.trim().toUpperCase()] ?? 60;
      saludPonderada += puntos * gramos;
    }

    return {
      ingredientesUnicos: Array.from(cantidadesPorId.entries()).map(
        ([ingredienteId, cantidad]) => ({ ingredienteId, cantidad }),
      ),
      macros: {
        puntuacionSalud:
          pesoTotal > 0 ? Math.round(saludPonderada / pesoTotal) : 0,
        calorias: round2(calorias / raciones),
        proteinas: round2(proteinas / raciones),
        carbohidratos: round2(carbohidratos / raciones),
        grasas: round2(grasas / raciones),
        azucares: round2(azucares / raciones),
        fibra: round2(fibra / raciones),
        grasasSaturadas: round2(grasasSaturadas / raciones),
        sodio: round2(sodio / raciones),
        hierro: round2(hierro / raciones),
      },
    };
  }

  // ============================================================================
  // FEED INFINITO DE DESCUBRIMIENTO (ALGORITMO 6 - LOTES DE 30 CON sessionSeed)
  // ============================================================================

  async getFeed(userId: number | null, query: FeedRecipesDto) {
    const seed = query.seed ?? Math.floor(Math.random() * 900_000) + 100_000;
    const { page, limit } = query;

    let alergiasIds: number[] = [];
    let guardadasIds: number[] = [];
    let seguidosSet = new Set<number>();
    let afinidadRecetas = new Map<number, number>();
    let afinidadIngredientes = new Map<number, number>();
    let dietasUsuario: Prisma.RecetaWhereInput[] = [];
    let utensiliosFilter: Prisma.RecetaWhereInput | null = null;

    if (userId !== null) {
      const [usuario, alergias, guardadas, seguidos, algoRecetas, algoIngs] =
        await Promise.all([
          this.prisma.usuario.findUnique({
            where: { id: userId },
            select: { dieta: true, utensiliosCocina: true },
          }),
          this.prisma.noPuedeTomar.findMany({
            where: { userId },
            select: { ingredienteId: true },
          }),
          this.prisma.leGusta.findMany({
            where: { userId },
            select: { recetaId: true },
          }),
          this.prisma.sigue.findMany({
            where: { seguidorId: userId },
            select: { seguidoId: true },
          }),
          this.prisma.algoritmoReceta.findMany({
            where: { userId },
            select: { recetaId: true, puntuacion: true },
          }),
          this.prisma.algoritmoIngrediente.findMany({
            where: { userId },
            select: { ingredienteId: true, puntuacion: true },
          }),
        ]);

      alergiasIds = alergias.map((a) => a.ingredienteId);
      guardadasIds = guardadas.map((g) => g.recetaId);
      seguidosSet = new Set(seguidos.map((s) => s.seguidoId));
      afinidadRecetas = new Map(
        algoRecetas.map((r) => [r.recetaId, r.puntuacion]),
      );
      afinidadIngredientes = new Map(
        algoIngs.map((i) => [i.ingredienteId, i.puntuacion]),
      );

      if (usuario) {
        dietasUsuario = buildStrictDietExcludeWhere(usuario.dieta);
        const utensiliosUsuario = new Set(usuario.utensiliosCocina);
        const utensiliosFaltantes = Object.values(UtensilioCocina).filter(
          (u) => !utensiliosUsuario.has(u),
        );
        if (utensiliosFaltantes.length > 0) {
          utensiliosFilter = {
            NOT: { utensiliosCocina: { hasSome: utensiliosFaltantes } },
          };
        }
      }
    }

    const andFilters: Prisma.RecetaWhereInput[] = [
      { fechaBaja: null },
      ...dietasUsuario,
    ];

    if (utensiliosFilter) {
      andFilters.push(utensiliosFilter);
    }

    if (alergiasIds.length > 0) {
      andFilters.push({
        ingredientes: { none: { ingredienteId: { in: alergiasIds } } },
      });
    }

    if (guardadasIds.length > 0) {
      andFilters.push({ id: { notIn: guardadasIds } });
    }

    const candidatas = await this.prisma.receta.findMany({
      where: { AND: andFilters },
      select: {
        id: true,
        userId: true,
        nombre: true,
        foto: true,
        puntuacionSalud: true,
        calorias: true,
        proteinas: true,
        carbohidratos: true,
        grasas: true,
        tiempoMedio: true,
        dificultad: true,
        raciones: true,
        tipoPlato: true,
        tipoComida: true,
        utensiliosCocina: true,
        esCongelable: true,
        notaMedia: true,
        numGuardados: true,
        fechaCreacion: true,
        creador: {
          select: { id: true, nombre: true, usuario: true, fotoPerfil: true },
        },
        ingredientes: {
          select: { ingredienteId: true },
        },
      },
    });

    const ahora = new Date();
    const puntuadas = candidatas
      .map((r) => {
        const puntuacionesIng = r.ingredientes.map(
          (i) => afinidadIngredientes.get(i.ingredienteId) ?? AFINIDAD_DEFAULT,
        );
        const scoreFeed = calcularScoreFeed({
          recetaId: r.id,
          puntuacionReceta: afinidadRecetas.get(r.id) ?? null,
          puntuacionesIngredientes: puntuacionesIng,
          esCreadorSeguido: r.userId !== null && seguidosSet.has(r.userId),
          notaMedia: r.notaMedia !== null ? Number(r.notaMedia) : null,
          numGuardados: r.numGuardados,
          fechaCreacion: r.fechaCreacion,
          sessionSeed: seed,
          ahora,
        });

        const { ingredientes: _ings, ...recetaLimpia } = r;
        return { ...recetaLimpia, scoreFeed };
      })
      .sort((a, b) => b.scoreFeed - a.scoreFeed || b.id - a.id);

    const total = puntuadas.length;
    const start = (page - 1) * limit;
    const items = puntuadas.slice(start, start + limit);

    return {
      seed,
      page,
      limit,
      total,
      hasMore: start + limit < total,
      items,
    };
  }

  // ============================================================================
  // CRUD DE RECETAS
  // ============================================================================

  async create(userId: number, dto: CreateRecipeDto) {
    const { ingredientes, tiempoEstimado, ...rest } = dto;
    const { ingredientesUnicos, macros } = await this.calcularNutricion(
      ingredientes,
      dto.raciones,
    );

    const tiempoData =
      tiempoEstimado !== undefined
        ? {
            sumaTiempos: tiempoEstimado,
            numVotosTiempo: 1,
            tiempoMedio: tiempoEstimado,
          }
        : {};

    return this.prisma.receta.create({
      data: {
        ...rest,
        nombre: rest.nombre.trim(),
        descripcion: rest.descripcion?.trim(),
        pasos: rest.pasos as Prisma.InputJsonValue,
        userId,
        ...macros,
        ...tiempoData,
        ingredientes: {
          create: ingredientesUnicos,
        },
      },
      include: {
        creador: {
          select: { id: true, nombre: true, usuario: true, fotoPerfil: true },
        },
        ingredientes: {
          include: {
            ingrediente: {
              select: { id: true, name: true, nutriscoreAprox: true },
            },
          },
        },
      },
    });
  }

  async search(query: SearchRecipesDto) {
    const {
      q,
      tipoComida,
      tipoPlato,
      dificultad,
      maxTiempo,
      maxCalorias,
      esCongelable,
      userId,
      page,
      limit,
    } = query;

    const where: Prisma.RecetaWhereInput = {
      fechaBaja: null,
      ...(q?.trim() && {
        nombre: { contains: q.trim(), mode: 'insensitive' },
      }),
      ...(tipoComida && { tipoComida: { has: tipoComida } }),
      ...(tipoPlato && { tipoPlato }),
      ...(dificultad && { dificultad }),
      ...(maxTiempo !== undefined && { tiempoMedio: { lte: maxTiempo } }),
      ...(maxCalorias !== undefined && { calorias: { lte: maxCalorias } }),
      ...(esCongelable !== undefined && { esCongelable }),
      ...(userId !== undefined && { userId }),
    };

    const skip = (page - 1) * limit;

    const [total, items] = await this.prisma.$transaction([
      this.prisma.receta.count({ where }),
      this.prisma.receta.findMany({
        where,
        skip,
        take: limit,
        orderBy: [
          { notaMedia: { sort: 'desc', nulls: 'last' } },
          { fechaCreacion: 'desc' },
        ],
        select: {
          id: true,
          nombre: true,
          foto: true,
          puntuacionSalud: true,
          calorias: true,
          proteinas: true,
          carbohidratos: true,
          grasas: true,
          tiempoMedio: true,
          dificultad: true,
          raciones: true,
          tipoPlato: true,
          tipoComida: true,
          esCongelable: true,
          notaMedia: true,
          numGuardados: true,
          fechaCreacion: true,
          creador: {
            select: { id: true, nombre: true, usuario: true, fotoPerfil: true },
          },
        },
      }),
    ]);

    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      items,
    };
  }

  async findOne(id: number, currentUserId: number | null) {
    const receta = await this.prisma.receta.findFirst({
      where: { id, fechaBaja: null },
      include: {
        creador: {
          select: { id: true, nombre: true, usuario: true, fotoPerfil: true },
        },
        ingredientes: {
          include: {
            ingrediente: {
              select: {
                id: true,
                name: true,
                nutriscoreAprox: true,
                medicionesAlternativas: {
                  select: { id: true, nombre: true, gramos: true },
                },
              },
            },
          },
        },
        _count: {
          select: { resenas: true },
        },
      },
    });

    if (!receta) {
      throw new NotFoundException(`Receta con ID ${id} no encontrada.`);
    }

    let guardadaPorMi = false;
    if (currentUserId) {
      const like = await this.prisma.leGusta.findUnique({
        where: { userId_recetaId: { userId: currentUserId, recetaId: id } },
        select: { userId: true },
      });
      guardadaPorMi = Boolean(like);
    }

    return { ...receta, guardadaPorMi };
  }

  async update(id: number, user: JwtPayload, dto: UpdateRecipeDto) {
    const actual = await this.prisma.receta.findFirst({
      where: { id, fechaBaja: null },
      include: {
        ingredientes: {
          select: { ingredienteId: true, cantidad: true },
        },
      },
    });

    if (!actual) {
      throw new NotFoundException(`Receta con ID ${id} no encontrada.`);
    }

    if (actual.userId !== user.sub && !user.esAdmin) {
      throw new ForbiddenException(
        'Solo el creador de la receta o un administrador puede editarla.',
      );
    }

    const { ingredientes, tiempoEstimado, pasos, ...rest } = dto;
    const racionesFinales = dto.raciones ?? actual.raciones;

    let nuevosMacros: Record<string, number> = {};
    let nuevosIngredientes: { ingredienteId: number; cantidad: number }[] | null =
      null;

    if (ingredientes !== undefined || dto.raciones !== undefined) {
      const listaParaCalculo: RecipeIngredientItemDto[] =
        ingredientes ??
        actual.ingredientes.map((i) => ({
          ingredienteId: i.ingredienteId,
          cantidad: Number(i.cantidad),
        }));

      const calculo = await this.calcularNutricion(
        listaParaCalculo,
        racionesFinales,
      );
      nuevosMacros = calculo.macros;
      if (ingredientes !== undefined) {
        nuevosIngredientes = calculo.ingredientesUnicos;
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (nuevosIngredientes !== null) {
        await tx.recetaIngrediente.deleteMany({ where: { recetaId: id } });
        await tx.recetaIngrediente.createMany({
          data: nuevosIngredientes.map((item) => ({
            recetaId: id,
            ingredienteId: item.ingredienteId,
            cantidad: item.cantidad,
          })),
        });
      }

      return tx.receta.update({
        where: { id },
        data: {
          ...rest,
          ...(rest.nombre !== undefined && { nombre: rest.nombre.trim() }),
          ...(rest.descripcion !== undefined && {
            descripcion: rest.descripcion.trim(),
          }),
          ...(pasos !== undefined && { pasos: pasos as Prisma.InputJsonValue }),
          ...(tiempoEstimado !== undefined &&
            actual.numVotosTiempo <= 1 && {
              sumaTiempos: tiempoEstimado,
              numVotosTiempo: 1,
              tiempoMedio: tiempoEstimado,
            }),
          ...nuevosMacros,
        },
        include: {
          ingredientes: {
            include: {
              ingrediente: {
                select: { id: true, name: true, nutriscoreAprox: true },
              },
            },
          },
        },
      });
    });
  }

  async softDelete(id: number, user: JwtPayload) {
    const actual = await this.prisma.receta.findFirst({
      where: { id, fechaBaja: null },
      select: { id: true, userId: true },
    });

    if (!actual) {
      throw new NotFoundException(`Receta con ID ${id} no encontrada.`);
    }

    if (actual.userId !== user.sub && !user.esAdmin) {
      throw new ForbiddenException(
        'Solo el creador de la receta o un administrador puede eliminarla.',
      );
    }

    await this.prisma.receta.update({
      where: { id },
      data: { fechaBaja: new Date() },
    });

    return { mensaje: `Receta ${id} dada de baja correctamente.` };
  }

  // ============================================================================
  // GUARDADOS (LE GUSTA) + DISLIKE (CON ACTUALIZACIÓN DE AFINIDAD)
  // ============================================================================

  async saveRecipe(userId: number, recetaId: number) {
    const receta = await this.prisma.receta.findFirst({
      where: { id: recetaId, fechaBaja: null },
      select: { id: true },
    });

    if (!receta) {
      throw new NotFoundException(`Receta con ID ${recetaId} no encontrada.`);
    }

    const yaGuardada = await this.prisma.leGusta.findUnique({
      where: { userId_recetaId: { userId, recetaId } },
      select: { userId: true },
    });

    if (yaGuardada) {
      throw new ConflictException('Ya tienes esta receta guardada.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.leGusta.create({ data: { userId, recetaId } });
      await tx.receta.update({
        where: { id: recetaId },
        data: { numGuardados: { increment: 1 } },
      });
      await this.aplicarEventoAfinidadTx(tx, userId, recetaId, 'GUARDAR');
    });

    return { mensaje: 'Receta guardada en tus favoritos.' };
  }

  async unsaveRecipe(userId: number, recetaId: number) {
    const relacion = await this.prisma.leGusta.findUnique({
      where: { userId_recetaId: { userId, recetaId } },
      select: { userId: true },
    });

    if (!relacion) {
      throw new NotFoundException('No tienes esta receta guardada.');
    }

    await this.prisma.$transaction([
      this.prisma.leGusta.delete({
        where: { userId_recetaId: { userId, recetaId } },
      }),
      this.prisma.receta.update({
        where: { id: recetaId },
        data: { numGuardados: { decrement: 1 } },
      }),
    ]);

    return { mensaje: 'Receta eliminada de tus favoritos.' };
  }

  async dislikeRecipe(userId: number, recetaId: number) {
    const receta = await this.prisma.receta.findFirst({
      where: { id: recetaId, fechaBaja: null },
      select: { id: true },
    });

    if (!receta) {
      throw new NotFoundException(`Receta con ID ${recetaId} no encontrada.`);
    }

    const nuevaAfinidad = await this.prisma.$transaction((tx) =>
      this.aplicarEventoAfinidadTx(tx, userId, recetaId, 'DISLIKE'),
    );

    return {
      mensaje: 'Preferencia registrada. Te mostraremos menos platos similares.',
      nuevaAfinidadReceta: nuevaAfinidad,
    };
  }

  async getSavedRecipes(userId: number) {
    const registros = await this.prisma.leGusta.findMany({
      where: {
        userId,
        receta: { fechaBaja: null },
      },
      select: {
        receta: {
          select: {
            id: true,
            nombre: true,
            foto: true,
            puntuacionSalud: true,
            calorias: true,
            tiempoMedio: true,
            dificultad: true,
            tipoPlato: true,
            notaMedia: true,
            numGuardados: true,
          },
        },
      },
    });

    return registros.map((r) => r.receta);
  }

  // ============================================================================
  // RESEÑAS (CON RECÁLCULO AUTOMÁTICO DE notaMedia + AFINIDAD SIN FARMEO)
  // ============================================================================

  async getResenas(recetaId: number) {
    const receta = await this.prisma.receta.findFirst({
      where: { id: recetaId, fechaBaja: null },
      select: { id: true },
    });

    if (!receta) {
      throw new NotFoundException(`Receta con ID ${recetaId} no encontrada.`);
    }

    return this.prisma.resena.findMany({
      where: { recetaId },
      orderBy: { fecha: 'desc' },
      include: {
        usuario: {
          select: { id: true, nombre: true, usuario: true, fotoPerfil: true },
        },
      },
    });
  }

  async upsertResena(recetaId: number, userId: number, dto: UpsertResenaDto) {
    const receta = await this.prisma.receta.findFirst({
      where: { id: recetaId, fechaBaja: null },
      select: { id: true },
    });

    if (!receta) {
      throw new NotFoundException(`Receta con ID ${recetaId} no encontrada.`);
    }

    return this.prisma.$transaction(async (tx) => {
      const previa = await tx.resena.findUnique({
        where: { recetaId_userId: { recetaId, userId } },
        select: { nota: true },
      });

      const resena = await tx.resena.upsert({
        where: { recetaId_userId: { recetaId, userId } },
        create: {
          recetaId,
          userId,
          nota: dto.nota,
          descripcion: dto.descripcion?.trim(),
        },
        update: {
          nota: dto.nota,
          descripcion: dto.descripcion?.trim(),
          fecha: new Date(),
        },
      });

      const agg = await tx.resena.aggregate({
        where: { recetaId },
        _avg: { nota: true },
      });

      const notaMedia =
        agg._avg.nota !== null ? round2(agg._avg.nota) : null;

      await tx.receta.update({
        where: { id: recetaId },
        data: { notaMedia },
      });

      // Solo actualiza afinidad si cambia respecto a la referencia (evita farmeo y escrituras neutras 3★)
      const notaReferencia = previa?.nota ?? 3;
      if (dto.nota !== notaReferencia) {
        await this.aplicarEventoAfinidadTx(
          tx,
          userId,
          recetaId,
          'RESENA',
          dto.nota,
          previa?.nota,
        );
      }

      return { resena, notaMedia };
    });
  }

  async removeResena(recetaId: number, userId: number) {
    const existente = await this.prisma.resena.findUnique({
      where: { recetaId_userId: { recetaId, userId } },
      select: { recetaId: true },
    });

    if (!existente) {
      throw new NotFoundException('No tienes ninguna reseña en esta receta.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.resena.delete({
        where: { recetaId_userId: { recetaId, userId } },
      });

      const agg = await tx.resena.aggregate({
        where: { recetaId },
        _avg: { nota: true },
      });

      const notaMedia =
        agg._avg.nota !== null ? round2(agg._avg.nota) : null;

      await tx.receta.update({
        where: { id: recetaId },
        data: { notaMedia },
      });

      return {
        mensaje: 'Reseña eliminada correctamente.',
        notaMedia,
      };
    });
  }

  // ============================================================================
  // VOTACIÓN ANTI-TROLLS DE TIEMPO REAL (ALGORITMO 7) + EVENTO COCINADA (ALG. 6)
  // ============================================================================

  async votarTiempo(recetaId: number, userId: number, dto: VoteTimeDto) {
    return this.prisma.$transaction(async (tx) => {
      const receta = await tx.receta.findFirst({
        where: { id: recetaId, fechaBaja: null },
        select: {
          id: true,
          raciones: true,
          sumaTiempos: true,
          numVotosTiempo: true,
          tiempoMedio: true,
          sumaTiemposDobles: true,
          numVotosTiempoDoble: true,
          tiempoDobleMedio: true,
        },
      });

      if (!receta) {
        throw new NotFoundException(`Receta con ID ${recetaId} no encontrada.`);
      }

      const registroAlgo = await tx.algoritmoReceta.findUnique({
        where: { userId_recetaId: { userId, recetaId } },
        select: { esVotadoTiempo: true },
      });

      if (registroAlgo?.esVotadoTiempo) {
        throw new ConflictException('Ya votaste el tiempo de esta receta.');
      }

      const resultado = procesarVotoTiempo(
        {
          raciones: receta.raciones,
          tiempoMedio: receta.tiempoMedio,
          tiempoDobleMedio: receta.tiempoDobleMedio,
        },
        dto.racionesCocinadas,
        dto.minutosReales,
      );

      let nuevoTiempoMedio = receta.tiempoMedio;
      let nuevoTiempoDobleMedio = receta.tiempoDobleMedio;

      if (resultado.tramo === 'SIMPLE') {
        const inc = await tx.receta.update({
          where: { id: recetaId },
          data: {
            sumaTiempos: { increment: resultado.tiempoAceptado },
            numVotosTiempo: { increment: 1 },
          },
          select: { sumaTiempos: true, numVotosTiempo: true },
        });

        if (inc.numVotosTiempo >= 3 || inc.numVotosTiempo === 1) {
          nuevoTiempoMedio = Math.round(inc.sumaTiempos / inc.numVotosTiempo);
          await tx.receta.update({
            where: { id: recetaId },
            data: { tiempoMedio: nuevoTiempoMedio },
          });
        }
      } else {
        const inc = await tx.receta.update({
          where: { id: recetaId },
          data: {
            sumaTiemposDobles: { increment: resultado.tiempoAceptado },
            numVotosTiempoDoble: { increment: 1 },
          },
          select: { sumaTiemposDobles: true, numVotosTiempoDoble: true },
        });

        if (inc.numVotosTiempoDoble >= 3 || inc.numVotosTiempoDoble === 1) {
          nuevoTiempoDobleMedio = Math.round(
            inc.sumaTiemposDobles / inc.numVotosTiempoDoble,
          );
          await tx.receta.update({
            where: { id: recetaId },
            data: { tiempoDobleMedio: nuevoTiempoDobleMedio },
          });
        }
      }

      // Votar el tiempo real implica que el usuario cocinó la receta -> dispara afinidad COCINADA
      await this.aplicarEventoAfinidadTx(tx, userId, recetaId, 'COCINADA');

      await tx.algoritmoReceta.update({
        where: { userId_recetaId: { userId, recetaId } },
        data: { esVotadoTiempo: true },
      });

      return {
        ...resultado,
        tiempoMedio: nuevoTiempoMedio,
        tiempoDobleMedio: nuevoTiempoDobleMedio,
      };
    });
  }
}