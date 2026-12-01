import { BadRequestException, Injectable } from '@nestjs/common';
import {
  Dieta,
  FrecuenciaCompra,
  NivelInteres,
  Prisma,
  TipoComida,
  TipoPlato,
  UtensilioCocina,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ObjetivosNutricionalesDiarios } from './engine/biometrics.engine.js';
import { buildStrictDietExcludeWhere } from './engine/diet-filters.js';
import {
  bucketDeComida,
  BucketPool,
  HorarioSemanal,
  normalizarHorarioSemanal,
  PoolRecetas,
  porcentajeGuardadasPorInteres,
  RecetaPool,
  semanasPorFrecuencia,
} from './engine/menu-planner.engine.js';

export interface ConstruirPoolInput {
  userId: number | null;
  alergiasIds: number[];
  guardadasIds: number[];
  dieta: Dieta[];
  utensiliosCocina: UtensilioCocina[];
  frecCompra: FrecuenciaCompra;
  interesEnAprender: NivelInteres;
  horarioSemanal: HorarioSemanal | null | undefined;
  tiempoMaxCocina: number;
  objetivos: ObjetivosNutricionalesDiarios;
}

const RECETA_POOL_SELECT = {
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
  tipoComida: true,
  tipoPlato: true,
  utensiliosCocina: true,
  notaMedia: true,
  puntuacionSalud: true,
  ingredientes: {
    select: {
      ingredienteId: true,
      cantidad: true,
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
            orderBy: { id: 'asc' as const },
          },
        },
      },
    },
  },
} as const;

type RecetaDbRow = Prisma.RecetaGetPayload<{ select: typeof RECETA_POOL_SELECT }>;

function mapRecetaToPool(row: RecetaDbRow, esGuardada: boolean): RecetaPool {
  return {
    id: row.id,
    nombre: row.nombre,
    foto: row.foto,
    calorias: Number(row.calorias),
    proteinas: Number(row.proteinas),
    carbohidratos: Number(row.carbohidratos),
    grasas: Number(row.grasas),
    grasasSaturadas: Number(row.grasasSaturadas),
    azucares: Number(row.azucares),
    fibra: Number(row.fibra),
    sodio: Number(row.sodio),
    hierro: Number(row.hierro),
    raciones: row.raciones,
    tiempoMedio: row.tiempoMedio,
    tiempoDobleMedio: row.tiempoDobleMedio,
    maxNevera: row.maxNevera,
    esCongelable: row.esCongelable,
    tipoComida: row.tipoComida,
    tipoPlato: row.tipoPlato,
    notaMedia: row.notaMedia !== null ? Number(row.notaMedia) : null,
    puntuacionSalud: row.puntuacionSalud,
    esGuardada,
    ingredientes: row.ingredientes.map((ri) => ({
      ingredienteId: ri.ingredienteId,
      cantidad: Number(ri.cantidad),
      nombre: ri.ingrediente.name,
      categoriaId: ri.ingrediente.subcategoria.categoria.id,
      categoriaNombre: ri.ingrediente.subcategoria.categoria.name,
      subcategoriaNombre: ri.ingrediente.subcategoria.name,
      medicionesAlternativas: ri.ingrediente.medicionesAlternativas.map((m) => ({
        id: m.id,
        nombre: m.nombre,
        gramos: Number(m.gramos),
      })),
    })),
  };
}

function wherePorBucket(bucket: BucketPool): Prisma.RecetaWhereInput {
  switch (bucket) {
    case 'DESAYUNO':
      return { tipoComida: { has: TipoComida.DESAYUNO } };
    case 'PLATO_PRINCIPAL':
      return { tipoPlato: TipoPlato.PLATO_PRINCIPAL };
    case 'PLATO_LIGERO':
      return { tipoPlato: TipoPlato.PLATO_LIGERO };
    case 'POSTRE':
      return { tipoPlato: TipoPlato.POSTRE };
  }
}

function techoCaloriasPorBucket(
  bucket: BucketPool,
  kcalObjetivo: number,
): number {
  switch (bucket) {
    case 'PLATO_PRINCIPAL':
      return kcalObjetivo * 0.65;
    case 'POSTRE':
      return kcalObjetivo * 0.25;
    case 'DESAYUNO':
    case 'PLATO_LIGERO':
      return kcalObjetivo * 0.45;
  }
}

@Injectable()
export class PoolBuilderService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Muestreo uniforme sin sesgo por ID: consulta solo IDs compatibles, baraja en RAM
   * y carga los campos completos únicamente para las filas seleccionadas.
   */
  private async findManyRandom(
    where: Prisma.RecetaWhereInput,
    take: number,
  ): Promise<RecetaDbRow[]> {
    if (take <= 0) return [];

    const idRows = await this.prisma.receta.findMany({
      where,
      select: { id: true },
    });

    if (idRows.length === 0) return [];

    const ids = idRows.map((r) => r.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }

    const seleccionados = ids.slice(0, take);
    return this.prisma.receta.findMany({
      where: { id: { in: seleccionados } },
      select: RECETA_POOL_SELECT,
    });
  }

  async construirPool(input: ConstruirPoolInput): Promise<PoolRecetas> {
    const horario = normalizarHorarioSemanal(
      input.horarioSemanal,
      input.tiempoMaxCocina,
    );
    const semanas = semanasPorFrecuencia(input.frecCompra);
    const ratioGuardadas = porcentajeGuardadasPorInteres(
      input.interesEnAprender,
      input.userId === null,
    );

    const casillasPorBucket: Record<BucketPool, number> = {
      DESAYUNO: 0,
      PLATO_PRINCIPAL: 0,
      PLATO_LIGERO: 0,
      POSTRE: 0,
    };
    let maxTiempoSemana = input.tiempoMaxCocina;

    for (const dia of Object.values(horario)) {
      if (dia.puedeCocinar && dia.tiempoDisponible != null) {
        maxTiempoSemana = Math.max(maxTiempoSemana, dia.tiempoDisponible);
      }
      for (const comida of dia.comidas) {
        if (comida.numPers <= 0) continue;
        const b = bucketDeComida(comida.tipoComida, comida.tipoPlato);
        casillasPorBucket[b] += 1;
      }
    }

    const bucketsActivos = (
      Object.keys(casillasPorBucket) as BucketPool[]
    ).filter((b) => casillasPorBucket[b] > 0);

    const guardadasSet = new Set(input.guardadasIds);

    // Filtros duros de seguridad (NUNCA se relajan) -> todos empujados a PostgreSQL SQL
    const filtrosSeguridad: Prisma.RecetaWhereInput[] = [
      { fechaBaja: null },
      ...buildStrictDietExcludeWhere(input.dieta),
    ];

    if (input.alergiasIds.length > 0) {
      filtrosSeguridad.push({
        ingredientes: { none: { ingredienteId: { in: input.alergiasIds } } },
      });
    }

    // utensilios_receta ⊆ utensilios_usuario <=> NOT (utensilios_receta && utensilios_faltantes)
    // Si utensiliosCocina es [], todos los utensilios faltan -> solo pasan recetas sin utensilios.
    const utensiliosUsuario = new Set(input.utensiliosCocina);
    const utensiliosFaltantes = Object.values(UtensilioCocina).filter(
      (u) => !utensiliosUsuario.has(u),
    );
    if (utensiliosFaltantes.length > 0) {
      filtrosSeguridad.push({
        NOT: { utensiliosCocina: { hasSome: utensiliosFaltantes } },
      });
    }

    // Podas de techo por nutrientes críticos (80% del tope diario)
    const filtrosNutrientesCriticos: Prisma.RecetaWhereInput[] = [];
    if (
      input.dieta.includes(Dieta.BAJA_EN_AZUCARES) &&
      input.objetivos.rangos.azucaresG.max
    ) {
      filtrosNutrientesCriticos.push({
        azucares: { lte: input.objetivos.rangos.azucaresG.max * 0.8 },
      });
    }
    if (
      input.dieta.includes(Dieta.BAJA_EN_SODIO) &&
      input.objetivos.rangos.sodioMg.max
    ) {
      filtrosNutrientesCriticos.push({
        sodio: { lte: input.objetivos.rangos.sodioMg.max * 0.8 },
      });
    }
    if (
      input.dieta.includes(Dieta.KETO) &&
      input.objetivos.rangos.carbohidratosG.max
    ) {
      filtrosNutrientesCriticos.push({
        carbohidratos: {
          lte: input.objetivos.rangos.carbohidratosG.max * 0.8,
        },
      });
    }
    if (input.dieta.includes(Dieta.BAJA_EN_GRASA)) {
      if (input.objetivos.rangos.grasasG.max) {
        filtrosNutrientesCriticos.push({
          grasas: { lte: input.objetivos.rangos.grasasG.max * 0.8 },
        });
      }
      if (input.objetivos.rangos.grasasSaturadasG.max) {
        filtrosNutrientesCriticos.push({
          grasasSaturadas: {
            lte: input.objetivos.rangos.grasasSaturadasG.max * 0.8,
          },
        });
      }
    }

    const pool: PoolRecetas = {
      DESAYUNO: [],
      PLATO_PRINCIPAL: [],
      PLATO_LIGERO: [],
      POSTRE: [],
    };

    await Promise.all(
      bucketsActivos.map(async (bucket) => {
        const totalPedir = Math.ceil(
          casillasPorBucket[bucket] * 2.5 * semanas,
        );
        const cupoGuardadas = Math.ceil(totalPedir * ratioGuardadas);
        const cupoAzar = Math.max(0, totalPedir - cupoGuardadas);

        const wherePodado: Prisma.RecetaWhereInput = {
          AND: [
            ...filtrosSeguridad,
            wherePorBucket(bucket),
            {
              calorias: {
                lte: techoCaloriasPorBucket(
                  bucket,
                  input.objetivos.kcalObjetivo,
                ),
              },
            },
            { tiempoMedio: { lte: maxTiempoSemana } },
            ...filtrosNutrientesCriticos,
          ],
        };

        const excluirGuardadasEnAzar =
          cupoGuardadas > 0 && input.guardadasIds.length > 0;

        const [rowsGuardadas, rowsAzar] = await Promise.all([
          cupoGuardadas > 0 && input.guardadasIds.length > 0
            ? this.findManyRandom(
                { AND: [wherePodado, { id: { in: input.guardadasIds } }] },
                cupoGuardadas,
              )
            : Promise.resolve([] as RecetaDbRow[]),
          cupoAzar > 0
            ? this.findManyRandom(
                excluirGuardadasEnAzar
                  ? {
                      AND: [
                        wherePodado,
                        { id: { notIn: input.guardadasIds } },
                      ],
                    }
                  : wherePodado,
                cupoAzar,
              )
            : Promise.resolve([] as RecetaDbRow[]),
        ]);

        const mapa = new Map<number, RecetaPool>();
        for (const r of rowsGuardadas) {
          mapa.set(r.id, mapRecetaToPool(r, true));
        }
        for (const r of rowsAzar) {
          if (!mapa.has(r.id)) {
            mapa.set(r.id, mapRecetaToPool(r, guardadasSet.has(r.id)));
          }
        }

        // Rescate 1: completar hasta cubrir al menos 1 semana dentro de las podas
        if (mapa.size < casillasPorBucket[bucket]) {
          const excluidos = Array.from(mapa.keys());
          const rescate = await this.findManyRandom(
            {
              AND: [
                wherePodado,
                ...(excluidos.length > 0 ? [{ id: { notIn: excluidos } }] : []),
              ],
            },
            casillasPorBucket[bucket] * 2,
          );
          for (const r of rescate) {
            if (!mapa.has(r.id)) {
              mapa.set(r.id, mapRecetaToPool(r, guardadasSet.has(r.id)));
            }
          }
        }

        // Rescate 2: si sigue vacío, relaja podas de techo manteniendo SIEMPRE seguridad (alergias/dieta/utensilios)
        if (mapa.size === 0) {
          const rescateRelajado = await this.findManyRandom(
            { AND: [...filtrosSeguridad, wherePorBucket(bucket)] },
            Math.max(5, casillasPorBucket[bucket]),
          );
          for (const r of rescateRelajado) {
            if (!mapa.has(r.id)) {
              mapa.set(r.id, mapRecetaToPool(r, guardadasSet.has(r.id)));
            }
          }
        }

        pool[bucket] = Array.from(mapa.values());
      }),
    );

    const vacios = bucketsActivos.filter((b) => pool[b].length === 0);
    if (vacios.length > 0) {
      throw new BadRequestException(
        `No hay recetas compatibles disponibles para: ${vacios.join(', ')}. Revisa tus alergias, dieta o utensilios de cocina.`,
      );
    }

    return pool;
  }
}