import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../../common/interfaces/jwt-payload.interface.js';
import {
  FrecuenciaCompra,
  NivelInteres,
  Prisma,
  TipoComida,
  TipoPlato,
  UtensilioCocina,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  AFINIDAD_DEFAULT,
  calcularNuevaAfinidadIngrediente,
  calcularNuevaAfinidadReceta,
} from '../algorithm/engine/affinity.engine.js';
import {
  calcularObjetivosDiarios,
  ObjetivosNutricionalesDiarios,
  validarDietasCompatibles,
} from '../algorithm/engine/biometrics.engine.js';
import { buildStrictDietExcludeWhere } from '../algorithm/engine/diet-filters.js';
import {
  calcularErrorDia,
  DiaSemanaKey,
  extraerFrescosIds,
  HorarioSemanal,
  normalizarHorarioSemanal,
  planificarMenuEnMemoria,
  RecetaNutricionInput,
} from '../algorithm/engine/menu-planner.engine.js';
import {
  construirListaCompra,
  formatearCantidadCompra,
  ListaCompraGenerada,
} from '../algorithm/engine/shopping-list.engine.js';
import { calcularTiempoInterpolado } from '../algorithm/engine/time-interpolation.engine.js';
import { PoolBuilderService } from '../algorithm/pool-builder.service.js';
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

function toDateOnly(input: string | Date): Date {
  const iso =
    input instanceof Date
      ? input.toISOString().slice(0, 10)
      : input.slice(0, 10);
  return new Date(`${iso}T00:00:00.000Z`);
}

function toIsoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function diffDaysUtc(later: Date, earlier: Date): number {
  const ms = toDateOnly(later).getTime() - toDateOnly(earlier).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

const DIAS_POR_UTCDAY: DiaSemanaKey[] = [
  'domingo',
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
];

function getDiaSemanaKey(date: Date): DiaSemanaKey {
  return DIAS_POR_UTCDAY[date.getUTCDay()];
}

const UTENSILIOS_DEFAULT: UtensilioCocina[] = [
  UtensilioCocina.SARTEN,
  UtensilioCocina.OLLA,
  UtensilioCocina.OLLA_EXPRES,
  UtensilioCocina.HORNO,
  UtensilioCocina.MICROONDAS,
];

function mapNutricion(r: {
  calorias: unknown;
  proteinas?: unknown;
  carbohidratos?: unknown;
  grasas?: unknown;
  grasasSaturadas?: unknown;
  azucares?: unknown;
  fibra?: unknown;
  sodio?: unknown;
  hierro?: unknown;
}): RecetaNutricionInput {
  return {
    calorias: Number(r.calorias ?? 0),
    proteinas: Number(r.proteinas ?? 0),
    carbohidratos: Number(r.carbohidratos ?? 0),
    grasas: Number(r.grasas ?? 0),
    grasasSaturadas: Number(r.grasasSaturadas ?? 0),
    azucares: Number(r.azucares ?? 0),
    fibra: Number(r.fibra ?? 0),
    sodio: Number(r.sodio ?? 0),
    hierro: Number(r.hierro ?? 0),
  };
}

@Injectable()
export class MenusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly poolBuilder: PoolBuilderService,
  ) {}

  private async getMenuOrThrow(menuId: number, user: JwtPayload) {
    const menu = await this.prisma.menu.findUnique({
      where: { id: menuId },
    });

    if (!menu) {
      throw new NotFoundException(`Menú con ID ${menuId} no encontrado.`);
    }

    if (menu.userId !== user.sub && !user.esAdmin) {
      throw new ForbiddenException('No tienes permiso para acceder a este menú.');
    }

    return menu;
  }

  /**
   * Comprueba si ya existe un menú del usuario cuyas fechas se solapan con [fechaIni, fechaFin].
   */
  private async verificarSinSolapamiento(
    userId: number,
    fechaIni: Date,
    fechaFin: Date,
    excluirMenuId?: number,
  ) {
    const solapado = await this.prisma.menu.findFirst({
      where: {
        userId,
        ...(excluirMenuId !== undefined && { id: { not: excluirMenuId } }),
        fechaIni: { lte: fechaFin },
        fechaFin: { gte: fechaIni },
      },
      select: { id: true, fechaIni: true, fechaFin: true },
    });

    if (solapado) {
      throw new ConflictException(
        `Ya tienes un menú que se solapa con esas fechas (ID ${solapado.id}: ${toIsoDay(solapado.fechaIni)} a ${toIsoDay(solapado.fechaFin)}).`,
      );
    }
  }

  /**
   * Recalcula y persiste la lista de la compra haciendo merge con la lista previa.
   * Reutilizada por generarListaCompra, rerollCasilla y altaPuntual (fuente única de verdad).
   */
  private async recalcularListaCompraTx(
    db: Prisma.TransactionClient | PrismaService,
    menuId: number,
    listaPrevia: ListaCompraGenerada | null,
  ): Promise<ListaCompraGenerada> {
    const casillas = await db.casillaMenu.findMany({
      where: {
        menuId,
        racionesCocinar: { gt: 0 },
        recetaId: { not: null },
      },
      include: {
        receta: {
          select: {
            id: true,
            raciones: true,
            ingredientes: {
              include: {
                ingrediente: {
                  select: {
                    id: true,
                    name: true,
                    subcategoria: {
                      select: {
                        name: true,
                        categoria: { select: { id: true, name: true } },
                      },
                    },
                    medicionesAlternativas: {
                      select: { id: true, nombre: true, gramos: true },
                      orderBy: { id: 'asc' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const nuevaLista = construirListaCompra(
      casillas.map((c) => ({
        fecha: c.fecha,
        racionesCocinar: c.racionesCocinar,
        receta: c.receta
          ? {
              id: c.receta.id,
              raciones: c.receta.raciones,
              ingredientes: c.receta.ingredientes.map((ri) => ({
                ingredienteId: ri.ingredienteId,
                cantidad: Number(ri.cantidad),
                ingrediente: {
                  id: ri.ingrediente.id,
                  name: ri.ingrediente.name,
                  subcategoria: ri.ingrediente.subcategoria,
                  medicionesAlternativas: (
                    ri.ingrediente.medicionesAlternativas ?? []
                  ).map((m) => ({
                    id: m.id,
                    nombre: m.nombre,
                    gramos: Number(m.gramos),
                  })),
                },
              })),
            }
          : null,
      })),
      listaPrevia,
    );

    await db.menu.update({
      where: { id: menuId },
      data: {
        listaCompra: nuevaLista as unknown as Prisma.InputJsonValue,
      },
    });

    return nuevaLista;
  }

  /**
   * Busca las Top 5 recetas compatibles para sustituir o rellenar una casilla concreta
   * evaluando macros/dietas (calcularErrorDia), Desperdicio Cero, afinidad, tiempo y tuppers.
   */
  private async buscarAlternativasCasilla(params: {
    userId: number;
    tipoPlato: TipoPlato;
    tipoComida: TipoComida;
    racionesTotales: number;
    tiempoDisponible: number;
    diasConservacionRequeridos: number;
    objetivos: ObjetivosNutricionalesDiarios;
    recetasOtrosPlatosDia: RecetaNutricionInput[];
    evaluarMinimos: boolean;
    recetaIdExcluir?: number | null;
    recetasSemanaIds: Set<number>;
    frescosSemanaIds: Set<number>;
    forzarRecetaId?: number;
  }) {
    const [usuario, alergias, algoRecetas, algoIngs] = await Promise.all([
      this.prisma.usuario.findUnique({
        where: { id: params.userId },
        select: { dieta: true, utensiliosCocina: true },
      }),
      this.prisma.noPuedeTomar.findMany({
        where: { userId: params.userId },
        select: { ingredienteId: true },
      }),
      this.prisma.algoritmoReceta.findMany({
        where: { userId: params.userId },
        select: { recetaId: true, puntuacion: true },
      }),
      this.prisma.algoritmoIngrediente.findMany({
        where: { userId: params.userId },
        select: { ingredienteId: true, puntuacion: true },
      }),
    ]);

    const alergiasIds = alergias.map((a) => a.ingredienteId);
    const dietasFiltros = buildStrictDietExcludeWhere(usuario?.dieta ?? []);

    // Si el usuario tiene utensiliosCocina: [], todos los utensilios faltan (solo pasan recetas sin utensilios)
    const utensiliosFaltantes = usuario
      ? Object.values(UtensilioCocina).filter(
          (u) => !usuario.utensiliosCocina.includes(u),
        )
      : [];

    const filtrosSeguridad: Prisma.RecetaWhereInput[] = [
      { fechaBaja: null },
      ...dietasFiltros,
      ...(alergiasIds.length > 0
        ? [{ ingredientes: { none: { ingredienteId: { in: alergiasIds } } } }]
        : []),
      ...(utensiliosFaltantes.length > 0
        ? [{ NOT: { utensiliosCocina: { hasSome: utensiliosFaltantes } } }]
        : []),
    ];

    const whereBase: Prisma.RecetaWhereInput = params.forzarRecetaId
      ? {
          AND: [...filtrosSeguridad, { id: params.forzarRecetaId }],
        }
      : {
          AND: [
            ...filtrosSeguridad,
            { tipoPlato: params.tipoPlato },
            { tipoComida: { has: params.tipoComida } },
            ...(params.recetaIdExcluir
              ? [{ id: { not: params.recetaIdExcluir } }]
              : []),
          ],
        };

    const selectAlternativa = {
      id: true,
      nombre: true,
      foto: true,
      calorias: true,
      proteinas: true,
      carbohidratos: true,
      grasas: true,
      grasasSaturadas: true,
      azucares: true,
      fibra: true,
      sodio: true,
      hierro: true,
      raciones: true,
      tiempoMedio: true,
      tiempoDobleMedio: true,
      maxNevera: true,
      esCongelable: true,
      notaMedia: true,
      ingredientes: {
        select: {
          ingredienteId: true,
          ingrediente: {
            select: {
              subcategoria: {
                select: { categoryId: true },
              },
            },
          },
        },
      },
    } as const;

    let candidatasDb = await this.prisma.receta.findMany({
      where: whereBase,
      select: selectAlternativa,
    });

    // Fallback suave si el catálogo tiene recetas del mismo tipoPlato sin etiquetar ese tipoComida
    if (candidatasDb.length === 0 && !params.forzarRecetaId) {
      candidatasDb = await this.prisma.receta.findMany({
        where: {
          AND: [
            ...filtrosSeguridad,
            { tipoPlato: params.tipoPlato },
            ...(params.recetaIdExcluir
              ? [{ id: { not: params.recetaIdExcluir } }]
              : []),
          ],
        },
        select: selectAlternativa,
      });
    }

    if (candidatasDb.length === 0) {
      throw new BadRequestException(
        params.forzarRecetaId
          ? 'La receta seleccionada no existe, está dada de baja o no es compatible con tus alergias, dieta o utensilios.'
          : 'No hay recetas alternativas compatibles con tus alergias, dieta o utensilios.',
      );
    }

    const cumpleTiempo = (r: (typeof candidatasDb)[number]) =>
      calcularTiempoInterpolado(
        {
          raciones: r.raciones,
          tiempoMedio: r.tiempoMedio,
          tiempoDobleMedio: r.tiempoDobleMedio,
        },
        params.racionesTotales,
      ) <= params.tiempoDisponible;

    const cumpleConservacion = (r: (typeof candidatasDb)[number]) =>
      params.diasConservacionRequeridos <= 0 ||
      r.maxNevera >= params.diasConservacionRequeridos ||
      r.esCongelable;

    const cumplenAmbos = candidatasDb.filter(
      (r) => cumpleTiempo(r) && cumpleConservacion(r),
    );
    const cumplenSoloConservacion = candidatasDb.filter(cumpleConservacion);

    const poolFiltrada =
      cumplenAmbos.length > 0
        ? cumplenAmbos
        : cumplenSoloConservacion.length > 0
          ? cumplenSoloConservacion
          : candidatasDb;

    const noRepetidas = poolFiltrada.filter(
      (r) => !params.recetasSemanaIds.has(r.id),
    );
    const finales = noRepetidas.length > 0 ? noRepetidas : poolFiltrada;

    const afRec = new Map(algoRecetas.map((r) => [r.recetaId, r.puntuacion]));
    const afIng = new Map(
      algoIngs.map((i) => [i.ingredienteId, i.puntuacion]),
    );

    const ordenadas = finales
      .map((r) => {
        const errorNutri = calcularErrorDia(
          [...params.recetasOtrosPlatosDia, mapNutricion(r)],
          params.objetivos,
          params.evaluarMinimos,
        );

        const frescosCand = extraerFrescosIds(
          r.ingredientes.map((i) => ({
            ingredienteId: i.ingredienteId,
            categoriaId: i.ingrediente?.subcategoria?.categoryId ?? 0,
          })),
        );
        const frescosCompartidos = frescosCand.filter((id) =>
          params.frescosSemanaIds.has(id),
        ).length;
        const bonusDesperdicio = Math.min(18, frescosCompartidos * 6);

        const notaRec = afRec.get(r.id) ?? AFINIDAD_DEFAULT;
        const mediaIng =
          r.ingredientes.length > 0
            ? r.ingredientes.reduce(
                (acc, i) =>
                  acc + (afIng.get(i.ingredienteId) ?? AFINIDAD_DEFAULT),
                0,
              ) / r.ingredientes.length
            : AFINIDAD_DEFAULT;
        const notaPublica = r.notaMedia != null ? Number(r.notaMedia) * 20 : 60;
        const afinidadGlobal =
          0.5 * notaRec + 0.3 * mediaIng + 0.2 * notaPublica;
        const bonusAfinidad = ((afinidadGlobal - 50) / 50) * 10;

        const score = errorNutri - bonusDesperdicio - bonusAfinidad;
        return { receta: r, score };
      })
      .sort((a, b) => a.score - b.score)
      .slice(0, 5)
      .map((x) => x.receta);

    const ganadora = ordenadas[0];
    const avisos: string[] = [];

    if (
      params.diasConservacionRequeridos > 0 &&
      ganadora.maxNevera < params.diasConservacionRequeridos
    ) {
      avisos.push(
        `El tupper supera los ${ganadora.maxNevera} días de nevera (${params.diasConservacionRequeridos} días): conviene congelarlo.`,
      );
    }

    const tiempoGanadora = calcularTiempoInterpolado(
      {
        raciones: ganadora.raciones,
        tiempoMedio: ganadora.tiempoMedio,
        tiempoDobleMedio: ganadora.tiempoDobleMedio,
      },
      params.racionesTotales,
    );
    if (tiempoGanadora > params.tiempoDisponible) {
      avisos.push(
        `El tiempo estimado (${tiempoGanadora} min) supera tu tiempo disponible de ese día (${params.tiempoDisponible} min).`,
      );
    }

    return {
      alternativas: ordenadas,
      avisos,
    };
  }

  // ============================================================================
  // ALGORITMO 4: REROLL QUIRÚRGICO Y ALTA PUNTUAL ("+" EN DÍA LIBRE)
  // ============================================================================

  async rerollCasilla(
    menuId: number,
    casillaId: number,
    user: JwtPayload,
    dto: RerollCasillaDto,
  ) {
    const menu = await this.getMenuOrThrow(menuId, user);

    const casillaSolicitada = await this.prisma.casillaMenu.findFirst({
      where: { id: casillaId, menuId },
      select: { id: true, casillaOrigenId: true },
    });

    if (!casillaSolicitada) {
      throw new NotFoundException(
        `Casilla ${casillaId} no encontrada en el menú ${menuId}.`,
      );
    }

    // Si se hace reroll sobre un tupper, redirigir a su casillaOrigenId
    const redirigidaDesdeCasillaId =
      casillaSolicitada.casillaOrigenId !== null ? casillaSolicitada.id : null;
    const objetivoId =
      casillaSolicitada.casillaOrigenId ?? casillaSolicitada.id;

    const casillaObjetivo = await this.prisma.casillaMenu.findFirst({
      where: { id: objetivoId, menuId },
      include: {
        tuppersDerivados: {
          select: { id: true, fecha: true },
        },
      },
    });

    if (!casillaObjetivo) {
      throw new NotFoundException(
        `Casilla origen ${objetivoId} no encontrada en el menú ${menuId}.`,
      );
    }

    const recetaAnteriorId = casillaObjetivo.recetaId;
    if (dto.recetaId !== undefined && dto.recetaId === recetaAnteriorId) {
      throw new BadRequestException(
        'La casilla ya tiene asignada esa misma receta.',
      );
    }

    const [usuario, todasCasillas] = await Promise.all([
      this.prisma.usuario.findUnique({
        where: { id: menu.userId },
        select: {
          peso: true,
          altura: true,
          fechaNacimiento: true,
          sexo: true,
          nivelActividad: true,
          objetivoCalorico: true,
          ritmoVarianzaPeso: true,
          dieta: true,
          tiempoMaxCocina: true,
          horarioSemanal: true,
        },
      }),
      this.prisma.casillaMenu.findMany({
        where: { menuId },
        include: {
          receta: {
            select: {
              id: true,
              calorias: true,
              proteinas: true,
              carbohidratos: true,
              grasas: true,
              grasasSaturadas: true,
              azucares: true,
              fibra: true,
              sodio: true,
              hierro: true,
              ingredientes: {
                select: {
                  ingredienteId: true,
                  ingrediente: {
                    select: {
                      subcategoria: { select: { categoryId: true } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    const objetivos = calcularObjetivosDiarios({
      peso: usuario?.peso != null ? Number(usuario.peso) : null,
      altura: usuario?.altura ?? null,
      fechaNacimiento: usuario?.fechaNacimiento ?? null,
      sexo: usuario?.sexo ?? null,
      nivelActividad: usuario?.nivelActividad ?? null,
      objetivoCalorico: usuario?.objetivoCalorico ?? null,
      ritmoVarianzaPeso:
        usuario?.ritmoVarianzaPeso != null
          ? Number(usuario.ritmoVarianzaPeso)
          : null,
      dieta: usuario?.dieta ?? [],
    });

    const fechaDiaIso = toIsoDay(casillaObjetivo.fecha);
    const semanaObjetivo = Math.floor(
      diffDaysUtc(casillaObjetivo.fecha, menu.fechaIni) / 7,
    );

    const casillasMismaSemana = todasCasillas.filter(
      (c) =>
        Math.floor(diffDaysUtc(c.fecha, menu.fechaIni) / 7) === semanaObjetivo,
    );

    const recetasOtrosPlatosDia = todasCasillas
      .filter(
        (c) =>
          toIsoDay(c.fecha) === fechaDiaIso &&
          c.id !== casillaObjetivo.id &&
          c.receta !== null,
      )
      .map((c) => mapNutricion(c.receta!));

    const recetasSemanaIds = new Set(
      casillasMismaSemana
        .map((c) => c.recetaId)
        .filter((id): id is number => id !== null),
    );

    const frescosSemanaIds = new Set(
      casillasMismaSemana.flatMap((c) =>
        c.receta && c.id !== casillaObjetivo.id
          ? extraerFrescosIds(
              (c.receta.ingredientes ?? []).map((i) => ({
                ingredienteId: i.ingredienteId,
                categoriaId: i.ingrediente?.subcategoria?.categoryId ?? 0,
              })),
            )
          : [],
      ),
    );

    const diasConservacionRequeridos =
      casillaObjetivo.tuppersDerivados.length > 0
        ? Math.max(
            ...casillaObjetivo.tuppersDerivados.map((t) =>
              diffDaysUtc(t.fecha, casillaObjetivo.fecha),
            ),
          )
        : 0;

    const horario = normalizarHorarioSemanal(
      usuario?.horarioSemanal as unknown as HorarioSemanal | null,
      usuario?.tiempoMaxCocina ?? 45,
    );
    const tiempoDisponible =
      horario[getDiaSemanaKey(casillaObjetivo.fecha)]?.tiempoDisponible ??
      usuario?.tiempoMaxCocina ??
      45;

    const { alternativas, avisos: avisosAlternativa } =
      await this.buscarAlternativasCasilla({
        userId: menu.userId,
        tipoPlato: casillaObjetivo.tipoPlato,
        tipoComida: casillaObjetivo.tipoComida,
        racionesTotales: Math.max(1, casillaObjetivo.racionesCocinar),
        tiempoDisponible,
        diasConservacionRequeridos,
        objetivos,
        recetasOtrosPlatosDia,
        evaluarMinimos: true,
        recetaIdExcluir: dto.recetaId ? null : recetaAnteriorId,
        recetasSemanaIds,
        frescosSemanaIds,
        forzarRecetaId: dto.recetaId,
      });

    const elegida = alternativas[0];
    const listaPrevia =
      (menu.listaCompra as unknown as ListaCompraGenerada | null) ?? null;

    return this.prisma.$transaction(async (tx) => {
      // 1. Sustituir recetaId en la casilla origen y en todos sus tuppersDerivados
      await tx.casillaMenu.update({
        where: { id: casillaObjetivo.id },
        data: { recetaId: elegida.id },
      });

      if (casillaObjetivo.tuppersDerivados.length > 0) {
        await tx.casillaMenu.updateMany({
          where: { casillaOrigenId: casillaObjetivo.id },
          data: { recetaId: elegida.id },
        });
      }

      // 2. Disparar Algoritmo 6 (evento REROLL -> penaliza receta vieja si existía)
      if (recetaAnteriorId && recetaAnteriorId !== elegida.id) {
        const [actualRec, ingsViejos] = await Promise.all([
          tx.algoritmoReceta.findUnique({
            where: {
              userId_recetaId: {
                userId: menu.userId,
                recetaId: recetaAnteriorId,
              },
            },
            select: { puntuacion: true },
          }),
          tx.recetaIngrediente.findMany({
            where: { recetaId: recetaAnteriorId },
            select: { ingredienteId: true },
          }),
        ]);

        const nuevaNotaReceta = calcularNuevaAfinidadReceta(
          actualRec?.puntuacion ?? AFINIDAD_DEFAULT,
          'REROLL',
        );

        await tx.algoritmoReceta.upsert({
          where: {
            userId_recetaId: {
              userId: menu.userId,
              recetaId: recetaAnteriorId,
            },
          },
          create: {
            userId: menu.userId,
            recetaId: recetaAnteriorId,
            puntuacion: nuevaNotaReceta,
          },
          update: { puntuacion: nuevaNotaReceta },
        });

        const ingIds = ingsViejos.map((i) => i.ingredienteId);
        if (ingIds.length > 0) {
          const actualesIng = await tx.algoritmoIngrediente.findMany({
            where: { userId: menu.userId, ingredienteId: { in: ingIds } },
            select: { ingredienteId: true, puntuacion: true },
          });
          const mapaIng = new Map(
            actualesIng.map((a) => [a.ingredienteId, a.puntuacion]),
          );

          for (const ingId of ingIds) {
            const nuevaIng = calcularNuevaAfinidadIngrediente(
              mapaIng.get(ingId) ?? AFINIDAD_DEFAULT,
              'REROLL',
            );
            await tx.algoritmoIngrediente.upsert({
              where: {
                userId_ingredienteId: {
                  userId: menu.userId,
                  ingredienteId: ingId,
                },
              },
              create: {
                userId: menu.userId,
                ingredienteId: ingId,
                puntuacion: nuevaIng,
              },
              update: { puntuacion: nuevaIng },
            });
          }
        }
      }

      // 3. Recalcular listaCompra haciendo merge (conserva comprado, gramosExtra y gramosEnCasa)
      const listaCompra = await this.recalcularListaCompraTx(
        tx,
        menuId,
        listaPrevia,
      );

      return {
        casillaActualizadaId: casillaObjetivo.id,
        redirigidaDesdeCasillaId,
        tuppersActualizados: casillaObjetivo.tuppersDerivados.length,
        recetaAnteriorId,
        recetaNueva: {
          id: elegida.id,
          nombre: elegida.nombre,
          calorias: Number(elegida.calorias),
          tiempoMedio: elegida.tiempoMedio,
        },
        alternativasTop5: alternativas.map((a) => ({
          id: a.id,
          nombre: a.nombre,
          calorias: Number(a.calorias),
          tiempoMedio: a.tiempoMedio,
        })),
        avisos: [
          ...(redirigidaDesdeCasillaId
            ? [
                'Este plato procedía de un tupper: se ha actualizado la receta del día original y sus tuppers asociados.',
              ]
            : []),
          ...avisosAlternativa,
        ],
        listaCompra,
      };
    });
  }

  async altaPuntual(
    menuId: number,
    user: JwtPayload,
    dto: AltaPuntualDto,
  ) {
    const menu = await this.getMenuOrThrow(menuId, user);
    const fecha = toDateOnly(dto.fecha);
    const hoy = toDateOnly(new Date());

    if (fecha < menu.fechaIni || fecha > menu.fechaFin) {
      throw new BadRequestException(
        `La fecha ${toIsoDay(fecha)} debe estar entre ${toIsoDay(menu.fechaIni)} y ${toIsoDay(menu.fechaFin)}.`,
      );
    }

    if (fecha < hoy) {
      throw new BadRequestException(
        'No se puede planificar una comida nueva en una fecha pasada.',
      );
    }

    const duplicada = await this.prisma.casillaMenu.findUnique({
      where: {
        menuId_fecha_tipoComida_tipoPlato: {
          menuId,
          fecha,
          tipoComida: dto.tipoComida,
          tipoPlato: dto.tipoPlato,
        },
      },
      select: { id: true },
    });

    if (duplicada) {
      throw new ConflictException(
        'Ya existe una casilla para esa fecha, tipo de comida y tipo de plato.',
      );
    }

    const [usuario, todasCasillas] = await Promise.all([
      this.prisma.usuario.findUnique({
        where: { id: menu.userId },
        select: {
          peso: true,
          altura: true,
          fechaNacimiento: true,
          sexo: true,
          nivelActividad: true,
          objetivoCalorico: true,
          ritmoVarianzaPeso: true,
          dieta: true,
          tiempoMaxCocina: true,
          horarioSemanal: true,
        },
      }),
      this.prisma.casillaMenu.findMany({
        where: { menuId },
        include: {
          receta: {
            select: {
              id: true,
              nombre: true,
              calorias: true,
              proteinas: true,
              carbohidratos: true,
              grasas: true,
              grasasSaturadas: true,
              azucares: true,
              fibra: true,
              sodio: true,
              hierro: true,
              raciones: true,
              tiempoMedio: true,
              tiempoDobleMedio: true,
              maxNevera: true,
              esCongelable: true,
              ingredientes: {
                select: {
                  ingredienteId: true,
                  ingrediente: {
                    select: {
                      subcategoria: { select: { categoryId: true } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    const horario = normalizarHorarioSemanal(
      usuario?.horarioSemanal as unknown as HorarioSemanal | null,
      usuario?.tiempoMaxCocina ?? 45,
    );
    const cfgDia = horario[getDiaSemanaKey(fecha)];
    const puedeCocinarEseDia = Boolean(cfgDia?.puedeCocinar);
    const listaPrevia =
      (menu.listaCompra as unknown as ListaCompraGenerada | null) ?? null;

    // ------------------------------------------------------------------------
    // RAMA B1: Se puede cocinar ese mismo día -> crear casilla cocinada directa
    // ------------------------------------------------------------------------
    if (puedeCocinarEseDia) {
      const objetivos = calcularObjetivosDiarios({
        peso: usuario?.peso != null ? Number(usuario.peso) : null,
        altura: usuario?.altura ?? null,
        fechaNacimiento: usuario?.fechaNacimiento ?? null,
        sexo: usuario?.sexo ?? null,
        nivelActividad: usuario?.nivelActividad ?? null,
        objetivoCalorico: usuario?.objetivoCalorico ?? null,
        ritmoVarianzaPeso:
          usuario?.ritmoVarianzaPeso != null
            ? Number(usuario.ritmoVarianzaPeso)
            : null,
        dieta: usuario?.dieta ?? [],
      });

      const fechaIso = toIsoDay(fecha);
      const semanaObjetivo = Math.floor(
        diffDaysUtc(fecha, menu.fechaIni) / 7,
      );
      const casillasMismaSemana = todasCasillas.filter(
        (c) =>
          Math.floor(diffDaysUtc(c.fecha, menu.fechaIni) / 7) === semanaObjetivo,
      );

      const recetasOtrosPlatosDia = todasCasillas
        .filter((c) => toIsoDay(c.fecha) === fechaIso && c.receta !== null)
        .map((c) => mapNutricion(c.receta!));

      const frescosSemanaIds = new Set(
        casillasMismaSemana.flatMap((c) =>
          c.receta
            ? extraerFrescosIds(
                (c.receta.ingredientes ?? []).map((i) => ({
                  ingredienteId: i.ingredienteId,
                  categoriaId: i.ingrediente?.subcategoria?.categoryId ?? 0,
                })),
              )
            : [],
        ),
      );

      const { alternativas, avisos: avisosAlternativa } =
        await this.buscarAlternativasCasilla({
          userId: menu.userId,
          tipoPlato: dto.tipoPlato,
          tipoComida: dto.tipoComida,
          racionesTotales: dto.numPers,
          tiempoDisponible:
            cfgDia.tiempoDisponible ?? usuario?.tiempoMaxCocina ?? 45,
          diasConservacionRequeridos: 0,
          objetivos,
          recetasOtrosPlatosDia,
          evaluarMinimos: recetasOtrosPlatosDia.length > 0,
          recetasSemanaIds: new Set(
            casillasMismaSemana
              .map((c) => c.recetaId)
              .filter((id): id is number => id !== null),
          ),
          frescosSemanaIds,
          forzarRecetaId: dto.recetaId,
        });

      const elegida = alternativas[0];

      return this.prisma.$transaction(async (tx) => {
        const casilla = await tx.casillaMenu.create({
          data: {
            menuId,
            fecha,
            tipoComida: dto.tipoComida,
            tipoPlato: dto.tipoPlato,
            numPers: dto.numPers,
            puedeCocinar: true,
            racionesCocinar: dto.numPers,
            casillaOrigenId: null,
            recetaId: elegida.id,
          },
          include: {
            receta: {
              select: { id: true, nombre: true, calorias: true, raciones: true },
            },
          },
        });

        // Recalcular listaCompra SIN penalización en Algoritmo 6
        const listaCompra = await this.recalcularListaCompraTx(
          tx,
          menuId,
          listaPrevia,
        );

        return {
          modalidad: 'COCINADA_EN_EL_DIA',
          casilla,
          avisos: [
            'Se han añadido los ingredientes extra a tu lista de la compra.',
            ...avisosAlternativa,
          ],
          listaCompra,
        };
      });
    }

    // ------------------------------------------------------------------------
    // RAMA B2: No se cocina ese día -> buscar en TODOS los días cocinables previos
    // (>= menu.fechaIni y >= hoy) uno con una comida base compatible
    // ------------------------------------------------------------------------
    const totalDiasDesdeIni = diffDaysUtc(fecha, menu.fechaIni);
    let hayAlgunDiaCocinablePrevio = false;
    let diaOrigenIso = '';
    let diasConservacion = 0;
    let origenCompatible: (typeof todasCasillas)[number] | undefined;

    for (let offset = 1; offset <= totalDiasDesdeIni; offset++) {
      const candidato = new Date(fecha.getTime());
      candidato.setUTCDate(candidato.getUTCDate() - offset);
      if (candidato < hoy) break;

      const cfgCandidato = horario[getDiaSemanaKey(candidato)];
      if (!cfgCandidato?.puedeCocinar) continue;

      hayAlgunDiaCocinablePrevio = true;
      const candIso = toIsoDay(candidato);
      const diasDiff = diffDaysUtc(fecha, candidato);
      const tiempoDisp =
        cfgCandidato.tiempoDisponible ?? usuario?.tiempoMaxCocina ?? 45;

      const candidatasOrigen = todasCasillas.filter(
        (c) =>
          toIsoDay(c.fecha) === candIso &&
          c.casillaOrigenId === null &&
          c.receta !== null,
      );

      // No mezclar nunca un POSTRE con un plato salado (PLATO_PRINCIPAL / PLATO_LIGERO)
      const candidatasMismoGrupo = candidatasOrigen.filter((c) =>
        dto.tipoPlato === TipoPlato.POSTRE
          ? c.tipoPlato === TipoPlato.POSTRE
          : c.tipoPlato !== TipoPlato.POSTRE,
      );

      if (candidatasMismoGrupo.length === 0) continue;

      const elegidaOrigen =
        (dto.recetaId
          ? candidatasMismoGrupo.find((c) => c.recetaId === dto.recetaId)
          : undefined) ??
        candidatasMismoGrupo.find(
          (c) =>
            c.tipoPlato === dto.tipoPlato &&
            (c.receta!.maxNevera >= diasDiff || c.receta!.esCongelable) &&
            calcularTiempoInterpolado(
              c.receta!,
              c.racionesCocinar + dto.numPers,
            ) <= tiempoDisp,
        ) ??
        candidatasMismoGrupo.find((c) => c.tipoPlato === dto.tipoPlato) ??
        candidatasMismoGrupo[0];

      if (elegidaOrigen?.receta) {
        origenCompatible = elegidaOrigen;
        diaOrigenIso = candIso;
        diasConservacion = diasDiff;
        break;
      }
    }

    if (!hayAlgunDiaCocinablePrevio) {
      throw new BadRequestException(
        'No existe ningún día cocinable anterior disponible para preparar un tupper para esa fecha.',
      );
    }

    if (!origenCompatible || !origenCompatible.receta) {
      throw new BadRequestException(
        'Ningún día cocinable anterior tiene una comida compatible sobre la que añadir raciones de tupper.',
      );
    }

    const avisosTupper = [
      `Se cocinan +${dto.numPers} raciones extra el ${diaOrigenIso} (compra los ingredientes antes de esa fecha).`,
    ];
    if (origenCompatible.receta.maxNevera < diasConservacion) {
      avisosTupper.push(
        `Supera los ${origenCompatible.receta.maxNevera} días de nevera (${diasConservacion} días): conviene congelar las raciones del tupper.`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.casillaMenu.update({
        where: { id: origenCompatible.id },
        data: {
          racionesCocinar: { increment: dto.numPers },
        },
      });

      const casillaTupper = await tx.casillaMenu.create({
        data: {
          menuId,
          fecha,
          tipoComida: dto.tipoComida,
          tipoPlato: dto.tipoPlato,
          numPers: dto.numPers,
          puedeCocinar: false,
          racionesCocinar: 0,
          casillaOrigenId: origenCompatible.id,
          recetaId: origenCompatible.recetaId,
        },
        include: {
          receta: {
            select: { id: true, nombre: true, calorias: true, raciones: true },
          },
        },
      });

      const listaCompra = await this.recalcularListaCompraTx(
        tx,
        menuId,
        listaPrevia,
      );

      return {
        modalidad: 'ASIGNADA_COMO_TUPPER',
        casilla: casillaTupper,
        casillaOrigenId: origenCompatible.id,
        fechaCocinado: diaOrigenIso,
        avisos: avisosTupper,
        listaCompra,
      };
    });
  }

  // ============================================================================
  // GENERACIÓN AUTOMÁTICA DE MENÚS (ALGORITMOS 1 + 2 + 3 + 5)
  // ============================================================================

  async previewMenuInvitado(dto: PreviewMenuInvitadoDto) {
    const errorDieta = validarDietasCompatibles(dto.dieta);
    if (errorDieta) {
      throw new BadRequestException(errorDieta);
    }

    const fechaInicio = dto.fechaInicio
      ? toDateOnly(dto.fechaInicio)
      : toDateOnly(new Date());

    const objetivos = calcularObjetivosDiarios({
      peso: dto.peso,
      altura: dto.altura,
      fechaNacimiento: dto.fechaNacimiento,
      sexo: dto.sexo,
      nivelActividad: dto.nivelActividad,
      objetivoCalorico: dto.objetivoCalorico,
      ritmoVarianzaPeso: dto.ritmoVarianzaPeso,
      dieta: dto.dieta ?? [],
    });

    const frecCompra = dto.frecCompra ?? FrecuenciaCompra.SEMANAL;
    const interesEnAprender = dto.interesEnAprender ?? NivelInteres.MEDIO;
    const tiempoMaxCocina = dto.tiempoMaxCocina ?? 45;
    const horarioSemanal =
      (dto.horarioSemanal as unknown as HorarioSemanal | undefined) ?? null;

    const pool = await this.poolBuilder.construirPool({
      userId: null,
      alergiasIds: dto.alergiasIds ?? [],
      guardadasIds: [],
      dieta: dto.dieta ?? [],
      utensiliosCocina: dto.utensiliosCocina ?? UTENSILIOS_DEFAULT,
      frecCompra,
      interesEnAprender,
      horarioSemanal,
      tiempoMaxCocina,
      objetivos,
    });

    try {
      const plan = planificarMenuEnMemoria({
        pool,
        objetivos,
        horarioSemanal,
        tiempoMaxCocina,
        frecCompra,
        fechaInicio,
        interesEnAprender,
        esInvitado: true,
      });

      return {
        modo: 'PREVIEW_INVITADO',
        objetivos,
        ...plan,
      };
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'No se pudo generar el menú.',
      );
    }
  }

  async generarMenuUsuario(userId: number, dto: GenerateMenuDto) {
    const [usuario, alergias, guardadas, algoRecetas, algoIngs] =
      await Promise.all([
        this.prisma.usuario.findUnique({
          where: { id: userId },
          select: {
            peso: true,
            altura: true,
            fechaNacimiento: true,
            sexo: true,
            nivelActividad: true,
            objetivoCalorico: true,
            ritmoVarianzaPeso: true,
            dieta: true,
            utensiliosCocina: true,
            frecCompra: true,
            interesEnAprender: true,
            tiempoMaxCocina: true,
            horarioSemanal: true,
          },
        }),
        this.prisma.noPuedeTomar.findMany({
          where: { userId },
          select: { ingredienteId: true },
        }),
        this.prisma.leGusta.findMany({
          where: { userId },
          select: { recetaId: true },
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

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    const fechaInicio = dto.fechaInicio
      ? toDateOnly(dto.fechaInicio)
      : toDateOnly(new Date());

    const objetivos = calcularObjetivosDiarios({
      peso: usuario.peso != null ? Number(usuario.peso) : null,
      altura: usuario.altura,
      fechaNacimiento: usuario.fechaNacimiento,
      sexo: usuario.sexo,
      nivelActividad: usuario.nivelActividad,
      objetivoCalorico: usuario.objetivoCalorico,
      ritmoVarianzaPeso:
        usuario.ritmoVarianzaPeso != null
          ? Number(usuario.ritmoVarianzaPeso)
          : null,
      dieta: usuario.dieta,
    });

    const horarioSemanal =
      (usuario.horarioSemanal as unknown as HorarioSemanal | null) ?? null;

    const pool = await this.poolBuilder.construirPool({
      userId,
      alergiasIds: alergias.map((a) => a.ingredienteId),
      guardadasIds: guardadas.map((g) => g.recetaId),
      dieta: usuario.dieta,
      utensiliosCocina: usuario.utensiliosCocina,
      frecCompra: usuario.frecCompra,
      interesEnAprender: usuario.interesEnAprender,
      horarioSemanal,
      tiempoMaxCocina: usuario.tiempoMaxCocina,
      objetivos,
    });

    let plan;
    try {
      plan = planificarMenuEnMemoria({
        pool,
        objetivos,
        horarioSemanal,
        tiempoMaxCocina: usuario.tiempoMaxCocina,
        frecCompra: usuario.frecCompra,
        fechaInicio,
        interesEnAprender: usuario.interesEnAprender,
        esInvitado: false,
        afinidadesReceta: new Map(
          algoRecetas.map((r) => [r.recetaId, r.puntuacion]),
        ),
        afinidadesIngrediente: new Map(
          algoIngs.map((i) => [i.ingredienteId, i.puntuacion]),
        ),
      });
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'No se pudo generar el menú.',
      );
    }

    const fechaIniDate = toDateOnly(plan.fechaIni);
    const fechaFinDate = toDateOnly(plan.fechaFin);

    await this.verificarSinSolapamiento(userId, fechaIniDate, fechaFinDate);

    const menuCreado = await this.prisma.$transaction(async (tx) => {
      const menu = await tx.menu.create({
        data: {
          userId,
          fechaIni: fechaIniDate,
          fechaFin: fechaFinDate,
          listaCompra: plan.listaCompra as unknown as Prisma.InputJsonValue,
        },
      });

      const idPorTempId = new Map<string, number>();

      for (const c of plan.casillas.filter((x) => x.origenTempId === null)) {
        const creada = await tx.casillaMenu.create({
          data: {
            menuId: menu.id,
            fecha: toDateOnly(c.fecha),
            tipoComida: c.tipoComida,
            tipoPlato: c.tipoPlato,
            numPers: c.numPers,
            puedeCocinar: c.puedeCocinar,
            racionesCocinar: c.racionesCocinar,
            casillaOrigenId: null,
            recetaId: c.recetaId,
          },
          select: { id: true },
        });
        idPorTempId.set(c.tempId, creada.id);
      }

      for (const c of plan.casillas.filter((x) => x.origenTempId !== null)) {
        const origenId = idPorTempId.get(c.origenTempId!) ?? null;
        await tx.casillaMenu.create({
          data: {
            menuId: menu.id,
            fecha: toDateOnly(c.fecha),
            tipoComida: c.tipoComida,
            tipoPlato: c.tipoPlato,
            numPers: c.numPers,
            puedeCocinar: c.puedeCocinar,
            racionesCocinar: 0,
            casillaOrigenId: origenId,
            recetaId: c.recetaId,
          },
        });
      }

      return tx.menu.findUnique({
        where: { id: menu.id },
        include: {
          casillas: {
            orderBy: [
              { fecha: 'asc' },
              { tipoComida: 'asc' },
              { tipoPlato: 'asc' },
            ],
            include: {
              receta: {
                select: {
                  id: true,
                  nombre: true,
                  foto: true,
                  calorias: true,
                  tiempoMedio: true,
                  raciones: true,
                },
              },
            },
          },
        },
      });
    });

    return {
      menu: menuCreado,
      errorGlobal: plan.errorGlobal,
      avisos: plan.avisos,
      objetivos,
    };
  }

  // ============================================================================
  // CRUD DE MENÚS
  // ============================================================================

  async findMine(userId: number) {
    return this.prisma.menu.findMany({
      where: { userId },
      orderBy: { fechaIni: 'desc' },
      include: {
        _count: {
          select: { casillas: true },
        },
      },
    });
  }

  async create(userId: number, dto: CreateMenuDto) {
    const fechaIni = toDateOnly(dto.fechaIni);
    const fechaFin = toDateOnly(dto.fechaFin);

    if (fechaFin < fechaIni) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    await this.verificarSinSolapamiento(userId, fechaIni, fechaFin);

    return this.prisma.menu.create({
      data: {
        userId,
        fechaIni,
        fechaFin,
      },
    });
  }

  async findOne(menuId: number, user: JwtPayload) {
    await this.getMenuOrThrow(menuId, user);

    return this.prisma.menu.findUnique({
      where: { id: menuId },
      include: {
        casillas: {
          orderBy: [
            { fecha: 'asc' },
            { tipoComida: 'asc' },
            { tipoPlato: 'asc' },
          ],
          include: {
            receta: {
              select: {
                id: true,
                nombre: true,
                foto: true,
                calorias: true,
                tiempoMedio: true,
                raciones: true,
              },
            },
            tuppersDerivados: {
              select: {
                id: true,
                fecha: true,
                tipoComida: true,
                tipoPlato: true,
                numPers: true,
              },
            },
          },
        },
      },
    });
  }

  async update(menuId: number, user: JwtPayload, dto: UpdateMenuDto) {
    const actual = await this.getMenuOrThrow(menuId, user);

    const nuevaIni = dto.fechaIni ? toDateOnly(dto.fechaIni) : actual.fechaIni;
    const nuevaFin = dto.fechaFin ? toDateOnly(dto.fechaFin) : actual.fechaFin;

    if (nuevaFin < nuevaIni) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    if (dto.fechaIni !== undefined || dto.fechaFin !== undefined) {
      await this.verificarSinSolapamiento(
        actual.userId,
        nuevaIni,
        nuevaFin,
        menuId,
      );

      const fueraDeRango = await this.prisma.casillaMenu.count({
        where: {
          menuId,
          OR: [{ fecha: { lt: nuevaIni } }, { fecha: { gt: nuevaFin } }],
        },
      });

      if (fueraDeRango > 0) {
        throw new BadRequestException(
          `No puedes acortar el rango del menú porque quedarían ${fueraDeRango} casillas fuera de fecha.`,
        );
      }
    }

    return this.prisma.menu.update({
      where: { id: menuId },
      data: {
        ...(dto.fechaIni !== undefined && { fechaIni: nuevaIni }),
        ...(dto.fechaFin !== undefined && { fechaFin: nuevaFin }),
        ...(dto.listaCompra !== undefined && {
          listaCompra: dto.listaCompra as Prisma.InputJsonValue,
        }),
      },
    });
  }

  async remove(menuId: number, user: JwtPayload) {
    await this.getMenuOrThrow(menuId, user);

    await this.prisma.menu.delete({ where: { id: menuId } });
    return { mensaje: `Menú ${menuId} eliminado correctamente.` };
  }

  // ============================================================================
  // CASILLAS DE MENÚ Y TUPPERS
  // ============================================================================

  async addCasilla(menuId: number, user: JwtPayload, dto: CreateCasillaDto) {
    const menu = await this.getMenuOrThrow(menuId, user);
    const fecha = toDateOnly(dto.fecha);

    if (fecha < menu.fechaIni || fecha > menu.fechaFin) {
      throw new BadRequestException(
        `La fecha ${toIsoDay(fecha)} debe estar entre ${toIsoDay(menu.fechaIni)} y ${toIsoDay(menu.fechaFin)}.`,
      );
    }

    const duplicada = await this.prisma.casillaMenu.findUnique({
      where: {
        menuId_fecha_tipoComida_tipoPlato: {
          menuId,
          fecha,
          tipoComida: dto.tipoComida,
          tipoPlato: dto.tipoPlato,
        },
      },
      select: { id: true },
    });

    if (duplicada) {
      throw new ConflictException(
        'Ya existe una casilla para esa fecha, tipo de comida y tipo de plato.',
      );
    }

    let recetaIdFinal = dto.recetaId ?? null;
    let racionesFinal = dto.racionesCocinar ?? 1;

    if (dto.casillaOrigenId != null) {
      const origen = await this.prisma.casillaMenu.findFirst({
        where: { id: dto.casillaOrigenId, menuId },
        select: { id: true, casillaOrigenId: true, recetaId: true },
      });

      if (!origen) {
        throw new BadRequestException(
          `La casilla origen ${dto.casillaOrigenId} no existe en este menú.`,
        );
      }

      if (origen.casillaOrigenId !== null) {
        throw new BadRequestException(
          'No se puede encadenar un tupper sobre otro tupper.',
        );
      }

      racionesFinal = 0;
      if (recetaIdFinal === null) {
        recetaIdFinal = origen.recetaId;
      }
    }

    if (recetaIdFinal !== null) {
      const receta = await this.prisma.receta.findFirst({
        where: { id: recetaIdFinal, fechaBaja: null },
        select: { id: true },
      });

      if (!receta) {
        throw new BadRequestException(
          `La receta con ID ${recetaIdFinal} no existe o está dada de baja.`,
        );
      }
    }

    return this.prisma.casillaMenu.create({
      data: {
        menuId,
        fecha,
        tipoComida: dto.tipoComida,
        tipoPlato: dto.tipoPlato,
        numPers: dto.numPers,
        puedeCocinar: dto.puedeCocinar,
        racionesCocinar: racionesFinal,
        casillaOrigenId: dto.casillaOrigenId ?? null,
        recetaId: recetaIdFinal,
      },
      include: {
        receta: {
          select: { id: true, nombre: true, calorias: true, raciones: true },
        },
      },
    });
  }

  async updateCasilla(
    menuId: number,
    casillaId: number,
    user: JwtPayload,
    dto: UpdateCasillaDto,
  ) {
    const menu = await this.getMenuOrThrow(menuId, user);

    const actual = await this.prisma.casillaMenu.findFirst({
      where: { id: casillaId, menuId },
      include: {
        tuppersDerivados: { select: { id: true } },
      },
    });

    if (!actual) {
      throw new NotFoundException(
        `Casilla ${casillaId} no encontrada en el menú ${menuId}.`,
      );
    }

    const nuevaFecha = dto.fecha ? toDateOnly(dto.fecha) : actual.fecha;
    if (nuevaFecha < menu.fechaIni || nuevaFecha > menu.fechaFin) {
      throw new BadRequestException(
        `La fecha ${toIsoDay(nuevaFecha)} debe estar entre ${toIsoDay(menu.fechaIni)} y ${toIsoDay(menu.fechaFin)}.`,
      );
    }

    let racionesFinal = dto.racionesCocinar;
    let recetaIdFinal = dto.recetaId;

    if (dto.casillaOrigenId !== undefined && dto.casillaOrigenId !== null) {
      if (dto.casillaOrigenId === casillaId) {
        throw new BadRequestException(
          'Una casilla no puede ser su propia casilla origen.',
        );
      }

      if ((actual.tuppersDerivados?.length ?? 0) > 0) {
        throw new BadRequestException(
          'Esta casilla ya tiene tuppers asociados y no puede convertirse en tupper de otra.',
        );
      }

      const origen = await this.prisma.casillaMenu.findFirst({
        where: { id: dto.casillaOrigenId, menuId },
        select: { id: true, casillaOrigenId: true, recetaId: true },
      });

      if (!origen) {
        throw new BadRequestException(
          `La casilla origen ${dto.casillaOrigenId} no existe en este menú.`,
        );
      }

      if (origen.casillaOrigenId !== null) {
        throw new BadRequestException(
          'No se puede encadenar un tupper sobre otro tupper.',
        );
      }

      racionesFinal = 0;
      if (recetaIdFinal === undefined) {
        recetaIdFinal = origen.recetaId;
      }
    }

    if (recetaIdFinal !== undefined && recetaIdFinal !== null) {
      const receta = await this.prisma.receta.findFirst({
        where: { id: recetaIdFinal, fechaBaja: null },
        select: { id: true },
      });

      if (!receta) {
        throw new BadRequestException(
          `La receta con ID ${recetaIdFinal} no existe o está dada de baja.`,
        );
      }
    }

    const propagarRecetaATuppers =
      recetaIdFinal !== undefined &&
      recetaIdFinal !== actual.recetaId &&
      (actual.tuppersDerivados?.length ?? 0) > 0;

    if (propagarRecetaATuppers) {
      return this.prisma.$transaction(async (tx) => {
        await tx.casillaMenu.updateMany({
          where: { casillaOrigenId: casillaId },
          data: { recetaId: recetaIdFinal },
        });

        return tx.casillaMenu.update({
          where: { id: casillaId },
          data: {
            ...(dto.fecha !== undefined && { fecha: nuevaFecha }),
            ...(dto.tipoComida !== undefined && { tipoComida: dto.tipoComida }),
            ...(dto.tipoPlato !== undefined && { tipoPlato: dto.tipoPlato }),
            ...(dto.numPers !== undefined && { numPers: dto.numPers }),
            ...(dto.puedeCocinar !== undefined && {
              puedeCocinar: dto.puedeCocinar,
            }),
            ...(racionesFinal !== undefined && {
              racionesCocinar: racionesFinal,
            }),
            ...(dto.casillaOrigenId !== undefined && {
              casillaOrigenId: dto.casillaOrigenId,
            }),
            recetaId: recetaIdFinal,
          },
          include: {
            receta: {
              select: { id: true, nombre: true, calorias: true, raciones: true },
            },
          },
        });
      });
    }

    return this.prisma.casillaMenu.update({
      where: { id: casillaId },
      data: {
        ...(dto.fecha !== undefined && { fecha: nuevaFecha }),
        ...(dto.tipoComida !== undefined && { tipoComida: dto.tipoComida }),
        ...(dto.tipoPlato !== undefined && { tipoPlato: dto.tipoPlato }),
        ...(dto.numPers !== undefined && { numPers: dto.numPers }),
        ...(dto.puedeCocinar !== undefined && {
          puedeCocinar: dto.puedeCocinar,
        }),
        ...(racionesFinal !== undefined && { racionesCocinar: racionesFinal }),
        ...(dto.casillaOrigenId !== undefined && {
          casillaOrigenId: dto.casillaOrigenId,
        }),
        ...(recetaIdFinal !== undefined && { recetaId: recetaIdFinal }),
      },
      include: {
        receta: {
          select: { id: true, nombre: true, calorias: true, raciones: true },
        },
      },
    });
  }

  async removeCasilla(menuId: number, casillaId: number, user: JwtPayload) {
    await this.getMenuOrThrow(menuId, user);

    const actual = await this.prisma.casillaMenu.findFirst({
      where: { id: casillaId, menuId },
      include: {
        tuppersDerivados: {
          select: { id: true, numPers: true },
        },
      },
    });

    if (!actual) {
      throw new NotFoundException(
        `Casilla ${casillaId} no encontrada en el menú ${menuId}.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      // Si es un tupper, restamos sus raciones de la casilla origen
      if (actual.casillaOrigenId !== null) {
        const origen = await tx.casillaMenu.findUnique({
          where: { id: actual.casillaOrigenId },
          select: { id: true, numPers: true, racionesCocinar: true },
        });
        if (origen) {
          const nuevasRaciones = Math.max(
            origen.numPers,
            origen.racionesCocinar - actual.numPers,
          );
          await tx.casillaMenu.update({
            where: { id: origen.id },
            data: { racionesCocinar: nuevasRaciones },
          });
        }
      }

      // Si es origen con tuppers derivados, los independizamos para evitar platos fantasma (racionesCocinar=0)
      for (const tupper of actual.tuppersDerivados ?? []) {
        await tx.casillaMenu.update({
          where: { id: tupper.id },
          data: {
            casillaOrigenId: null,
            racionesCocinar: tupper.numPers,
          },
        });
      }

      await tx.casillaMenu.delete({ where: { id: casillaId } });
    });

    return { mensaje: `Casilla ${casillaId} eliminada correctamente.` };
  }

  // ============================================================================
  // LISTA DE LA COMPRA INTELIGENTE (ALGORITMO 5)
  // ============================================================================

  async generarListaCompra(menuId: number, user: JwtPayload) {
    const menu = await this.getMenuOrThrow(menuId, user);
    const listaPrevia =
      (menu.listaCompra as unknown as ListaCompraGenerada | null) ?? null;

    return this.recalcularListaCompraTx(this.prisma, menuId, listaPrevia);
  }

  async updateItemListaCompra(
    menuId: number,
    ingredienteId: number,
    user: JwtPayload,
    dto: UpdateListaCompraItemDto,
  ) {
    const menu = await this.getMenuOrThrow(menuId, user);
    const lista =
      (menu.listaCompra as unknown as ListaCompraGenerada | null) ?? null;

    if (!lista || !Array.isArray(lista.items)) {
      throw new NotFoundException(
        'Este menú todavía no tiene una lista de la compra generada.',
      );
    }

    const index = lista.items.findIndex(
      (i) => i.ingredienteId === ingredienteId,
    );
    if (index === -1) {
      throw new NotFoundException(
        `Ingrediente ${ingredienteId} no encontrado en la lista de la compra.`,
      );
    }

    const actual = lista.items[index];
    const nuevosExtra =
      dto.gramosExtra !== undefined
        ? round2(dto.gramosExtra)
        : round2(actual.gramosExtra ?? 0);
    const nuevosEnCasa =
      dto.gramosEnCasa !== undefined
        ? round2(dto.gramosEnCasa)
        : actual.gramosEnCasa;
    const gramosRestantes = round2(
      Math.max(0, actual.gramosNecesarios + nuevosExtra - nuevosEnCasa),
    );

    const mediciones = await this.prisma.medicionAlternativa.findMany({
      where: { ingredientId: ingredienteId },
      select: { id: true, nombre: true, gramos: true },
      orderBy: { id: 'asc' },
    });

    const { textoMostrado, unidadSugerida } = formatearCantidadCompra(
      gramosRestantes,
      mediciones.map((m) => ({
        id: m.id,
        nombre: m.nombre,
        gramos: Number(m.gramos),
      })),
    );

    const actualizado = {
      ...actual,
      gramosExtra: nuevosExtra,
      gramosEnCasa: nuevosEnCasa,
      gramos: gramosRestantes,
      textoMostrado,
      unidadSugerida,
      comprado: dto.comprado !== undefined ? dto.comprado : actual.comprado,
    };

    const itemsActualizados = [...lista.items];
    itemsActualizados[index] = actualizado;

    const nuevaLista: ListaCompraGenerada = {
      ...lista,
      items: itemsActualizados,
    };

    await this.prisma.menu.update({
      where: { id: menuId },
      data: {
        listaCompra: nuevaLista as unknown as Prisma.InputJsonValue,
      },
    });

    return actualizado;
  }
}