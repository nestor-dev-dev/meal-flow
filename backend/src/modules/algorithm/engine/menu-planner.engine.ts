import {
  FrecuenciaCompra,
  NivelInteres,
  TipoComida,
  TipoPlato,
} from '../../../generated/prisma/client.js';
import { AFINIDAD_DEFAULT } from './affinity.engine.js';
import { ObjetivosNutricionalesDiarios } from './biometrics.engine.js';
import {
  construirListaCompra,
  ListaCompraGenerada,
  MedicionAlternativaInput,
} from './shopping-list.engine.js';
import { calcularTiempoInterpolado } from './time-interpolation.engine.js';

export type DiaSemanaKey =
  | 'lunes'
  | 'martes'
  | 'miercoles'
  | 'jueves'
  | 'viernes'
  | 'sabado'
  | 'domingo';

export type BucketPool =
  | 'DESAYUNO'
  | 'PLATO_PRINCIPAL'
  | 'PLATO_LIGERO'
  | 'POSTRE';

export interface ComidaHorario {
  tipoComida: TipoComida;
  tipoPlato: TipoPlato;
  numPers: number;
  requiereTupper: boolean;
}

export interface DiaHorario {
  puedeCocinar: boolean;
  tiempoDisponible?: number;
  comidas: ComidaHorario[];
}

export type HorarioSemanal = Partial<Record<DiaSemanaKey, DiaHorario>>;

export interface IngredientePool {
  ingredienteId: number;
  cantidad: number;
  nombre: string;
  categoriaId: number;
  categoriaNombre: string;
  subcategoriaNombre: string;
  medicionesAlternativas: MedicionAlternativaInput[];
}

export interface RecetaNutricionInput {
  calorias: number;
  proteinas: number;
  carbohidratos: number;
  grasas: number;
  grasasSaturadas?: number;
  azucares: number;
  fibra: number;
  sodio: number;
  hierro: number;
}

export interface RecetaPool extends RecetaNutricionInput {
  id: number;
  nombre: string;
  foto: string | null;
  grasasSaturadas: number;
  raciones: number;
  tiempoMedio: number;
  tiempoDobleMedio: number;
  maxNevera: number;
  esCongelable: boolean;
  tipoComida: TipoComida[];
  tipoPlato: TipoPlato;
  notaMedia: number | null;
  puntuacionSalud: number;
  esGuardada: boolean;
  ingredientes: IngredientePool[];
}

export interface PoolRecetas {
  DESAYUNO: RecetaPool[];
  PLATO_PRINCIPAL: RecetaPool[];
  PLATO_LIGERO: RecetaPool[];
  POSTRE: RecetaPool[];
}

export interface CasillaPlanificada {
  tempId: string;
  origenTempId: string | null;
  fecha: string; // YYYY-MM-DD
  tipoComida: TipoComida;
  tipoPlato: TipoPlato;
  numPers: number;
  puedeCocinar: boolean;
  racionesCocinar: number;
  recetaId: number;
  recetaNombre: string;
  caloriasPorRacion: number;
  avisoCongelar: boolean;
  bloqueada: boolean;
}

export interface PlanMenuResultado {
  fechaIni: string;
  fechaFin: string;
  semanas: number;
  errorGlobal: number;
  avisos: string[];
  casillas: CasillaPlanificada[];
  listaCompra: ListaCompraGenerada;
}

export interface PlanificarMenuInput {
  pool: PoolRecetas;
  objetivos: ObjetivosNutricionalesDiarios;
  horarioSemanal: HorarioSemanal | null | undefined;
  tiempoMaxCocina: number;
  frecCompra: FrecuenciaCompra;
  fechaInicio: Date;
  interesEnAprender: NivelInteres;
  esInvitado: boolean;
  afinidadesReceta?: Map<number, number>;
  afinidadesIngrediente?: Map<number, number>;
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

// Categorías BEDCA consideradas frescos/perecederos para Desperdicio Cero
// 1: Carnes, 2: Pescados, 3: Huevos y lácteos, 4: Vegetales
export const CATEGORIAS_FRESCOS = new Set([1, 2, 3, 4]);

const PORCENTAJE_GUARDADAS: Record<NivelInteres, number> = {
  NULO: 1.0,
  BAJO: 0.7,
  MEDIO: 0.4,
  ALTO: 0.1,
};

const ORDEN_RELLENO: BucketPool[] = [
  'PLATO_PRINCIPAL',
  'DESAYUNO',
  'PLATO_LIGERO',
  'POSTRE',
];

export function semanasPorFrecuencia(frec: FrecuenciaCompra): number {
  if (frec === FrecuenciaCompra.MENSUAL) return 4;
  if (frec === FrecuenciaCompra.QUINCENAL) return 2;
  return 1;
}

export function porcentajeGuardadasPorInteres(
  interes: NivelInteres,
  esInvitado: boolean,
): number {
  if (esInvitado) return 0;
  return PORCENTAJE_GUARDADAS[interes] ?? 0.4;
}

export function bucketDeComida(
  tipoComida: TipoComida,
  tipoPlato: TipoPlato,
): BucketPool {
  if (tipoComida === TipoComida.DESAYUNO) return 'DESAYUNO';
  if (tipoPlato === TipoPlato.POSTRE) return 'POSTRE';
  if (tipoPlato === TipoPlato.PLATO_LIGERO) return 'PLATO_LIGERO';
  return 'PLATO_PRINCIPAL';
}

function bucketsCompatiblesTupper(
  origenBucket: BucketPool,
  tupperBucket: BucketPool,
): boolean {
  if (tupperBucket === 'DESAYUNO') return origenBucket === 'DESAYUNO';
  if (tupperBucket === 'POSTRE') return origenBucket === 'POSTRE';
  return (
    origenBucket === 'PLATO_PRINCIPAL' || origenBucket === 'PLATO_LIGERO'
  );
}

export function normalizarHorarioSemanal(
  horario: HorarioSemanal | null | undefined,
  tiempoMaxCocina = 45,
): Record<DiaSemanaKey, DiaHorario> {
  const dias: DiaSemanaKey[] = [
    'lunes',
    'martes',
    'miercoles',
    'jueves',
    'viernes',
    'sabado',
    'domingo',
  ];

  const tieneAlgunDia =
    horario != null &&
    Object.values(horario).some(
      (d) => d && (d.puedeCocinar || (d.comidas && d.comidas.length > 0)),
    );

  if (!tieneAlgunDia) {
    const estandar = {} as Record<DiaSemanaKey, DiaHorario>;
    for (const dia of dias) {
      estandar[dia] = {
        puedeCocinar: true,
        tiempoDisponible: tiempoMaxCocina,
        comidas: [
          {
            tipoComida: TipoComida.COMIDA,
            tipoPlato: TipoPlato.PLATO_PRINCIPAL,
            numPers: 1,
            requiereTupper: false,
          },
          {
            tipoComida: TipoComida.CENA,
            tipoPlato: TipoPlato.PLATO_LIGERO,
            numPers: 1,
            requiereTupper: false,
          },
        ],
      };
    }
    return estandar;
  }

  const resultado = {} as Record<DiaSemanaKey, DiaHorario>;
  for (const dia of dias) {
    const cfg = horario?.[dia];
    resultado[dia] = {
      puedeCocinar: cfg?.puedeCocinar ?? false,
      tiempoDisponible: cfg?.tiempoDisponible ?? tiempoMaxCocina,
      comidas: Array.isArray(cfg?.comidas) ? cfg.comidas : [],
    };
  }
  return resultado;
}

function addDaysUtc(base: Date, days: number): Date {
  const d = new Date(base.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function toIsoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function getDiaKey(d: Date): DiaSemanaKey {
  return DIAS_POR_UTCDAY[d.getUTCDay()];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface SlotTrabajo {
  tempId: string;
  origenTempId: string | null;
  dayIndex: number;
  fecha: string;
  tipoComida: TipoComida;
  tipoPlato: TipoPlato;
  bucket: BucketPool;
  numPers: number;
  puedeCocinar: boolean;
  tiempoDisponible: number;
  requiereTupper: boolean;
  racionesCocinar: number;
  receta: RecetaPool | null;
  avisoCongelar: boolean;
  bloqueada: boolean;
}

export function calcularErrorDia(
  recetasDia: RecetaNutricionInput[],
  objetivos: ObjetivosNutricionalesDiarios,
  evaluarMinimos: boolean,
): number {
  let kcal = 0;
  let prot = 0;
  let carb = 0;
  let gras = 0;
  let sat = 0;
  let azuc = 0;
  let fibr = 0;
  let sodi = 0;
  let hier = 0;

  for (const r of recetasDia) {
    kcal += r.calorias;
    prot += r.proteinas;
    carb += r.carbohidratos;
    gras += r.grasas;
    sat += r.grasasSaturadas ?? 0;
    azuc += r.azucares;
    fibr += r.fibra;
    sodi += r.sodio;
    hier += r.hierro;
  }

  const { kcalObjetivo, rangos } = objetivos;
  let error = 0;

  // Penalización por excesos (SIEMPRE suma)
  if (kcal > kcalObjetivo * 1.1) {
    error += ((kcal - kcalObjetivo * 1.1) / kcalObjetivo) * 100 * 2.0;
  }
  if (rangos.proteinasG.max && prot > rangos.proteinasG.max) {
    error +=
      ((prot - rangos.proteinasG.max) / rangos.proteinasG.max) *
      35 *
      rangos.proteinasG.pesoPenalizacion;
  }
  if (rangos.carbohidratosG.max && carb > rangos.carbohidratosG.max) {
    error +=
      ((carb - rangos.carbohidratosG.max) / rangos.carbohidratosG.max) *
      40 *
      rangos.carbohidratosG.pesoPenalizacion;
  }
  if (rangos.grasasG.max && gras > rangos.grasasG.max) {
    error +=
      ((gras - rangos.grasasG.max) / rangos.grasasG.max) *
      40 *
      rangos.grasasG.pesoPenalizacion;
  }
  if (rangos.grasasSaturadasG?.max && sat > rangos.grasasSaturadasG.max) {
    error +=
      ((sat - rangos.grasasSaturadasG.max) / rangos.grasasSaturadasG.max) *
      35 *
      rangos.grasasSaturadasG.pesoPenalizacion;
  }
  if (rangos.azucaresG.max && azuc > rangos.azucaresG.max) {
    error +=
      ((azuc - rangos.azucaresG.max) / rangos.azucaresG.max) *
      45 *
      rangos.azucaresG.pesoPenalizacion;
  }
  if (rangos.sodioMg.max && sodi > rangos.sodioMg.max) {
    error +=
      ((sodi - rangos.sodioMg.max) / rangos.sodioMg.max) *
      40 *
      rangos.sodioMg.pesoPenalizacion;
  }

  // Penalización por mínimos (SOLO al cerrar la última comida del día)
  if (evaluarMinimos) {
    if (kcal < kcalObjetivo * 0.85) {
      error += ((kcalObjetivo * 0.85 - kcal) / kcalObjetivo) * 80;
    }
    if (rangos.proteinasG.min && prot < rangos.proteinasG.min) {
      error +=
        ((rangos.proteinasG.min - prot) / rangos.proteinasG.min) *
        50 *
        rangos.proteinasG.pesoPenalizacion;
    }
    if (rangos.carbohidratosG.min && carb < rangos.carbohidratosG.min) {
      error +=
        ((rangos.carbohidratosG.min - carb) / rangos.carbohidratosG.min) *
        35 *
        rangos.carbohidratosG.pesoPenalizacion;
    }
    if (rangos.grasasG.min && gras < rangos.grasasG.min) {
      error +=
        ((rangos.grasasG.min - gras) / rangos.grasasG.min) *
        40 *
        rangos.grasasG.pesoPenalizacion;
    }
    if (rangos.fibraG.min && fibr < rangos.fibraG.min) {
      error +=
        ((rangos.fibraG.min - fibr) / rangos.fibraG.min) *
        30 *
        rangos.fibraG.pesoPenalizacion;
    }
    if (rangos.hierroMg.min && hier < rangos.hierroMg.min) {
      error +=
        ((rangos.hierroMg.min - hier) / rangos.hierroMg.min) *
        25 *
        rangos.hierroMg.pesoPenalizacion;
    }
  }

  return Math.round(error * 100) / 100;
}

function bonusAfinidadReceta(
  receta: RecetaPool,
  afinidadesReceta: Map<number, number>,
  afinidadesIngrediente: Map<number, number>,
): number {
  const notaReceta = afinidadesReceta.get(receta.id) ?? AFINIDAD_DEFAULT;
  const mediaIng =
    receta.ingredientes.length > 0
      ? receta.ingredientes.reduce(
          (acc, i) =>
            acc + (afinidadesIngrediente.get(i.ingredienteId) ?? AFINIDAD_DEFAULT),
          0,
        ) / receta.ingredientes.length
      : AFINIDAD_DEFAULT;
  const notaPublica = receta.notaMedia != null ? receta.notaMedia * 20 : 60;

  const afinidadGlobal = 0.5 * notaReceta + 0.3 * mediaIng + 0.2 * notaPublica;
  return ((afinidadGlobal - 50) / 50) * 10;
}

export function extraerFrescosIds(
  ingredientes: { ingredienteId: number; categoriaId: number }[],
): number[] {
  return ingredientes
    .filter((i) => CATEGORIAS_FRESCOS.has(i.categoriaId))
    .map((i) => i.ingredienteId);
}

/**
 * Algoritmo 3: Planificador de Menú 100% en RAM (Tuppers + Desperdicio Cero + Mejor de 5 + Swap).
 */
export function planificarMenuEnMemoria(
  input: PlanificarMenuInput,
): PlanMenuResultado {
  const horario = normalizarHorarioSemanal(
    input.horarioSemanal,
    input.tiempoMaxCocina,
  );

  const algunDiaCocinable = Object.values(horario).some((d) => d.puedeCocinar);
  if (!algunDiaCocinable) {
    throw new Error(
      'No se puede planificar un menú casero: necesitas al menos 1 día disponible para cocinar.',
    );
  }

  const semanas = semanasPorFrecuencia(input.frecCompra);
  const totalDias = 7 * semanas;
  const minRatioGuardadas = porcentajeGuardadasPorInteres(
    input.interesEnAprender,
    input.esInvitado,
  );
  const afRecetas = input.afinidadesReceta ?? new Map<number, number>();
  const afIngs = input.afinidadesIngrediente ?? new Map<number, number>();

  // 1. Calcular ventana de 7×N días empezando en el primer día cocinable >= fechaInicio
  let dia1 = new Date(
    Date.UTC(
      input.fechaInicio.getUTCFullYear(),
      input.fechaInicio.getUTCMonth(),
      input.fechaInicio.getUTCDate(),
    ),
  );
  for (let offset = 0; offset < 7; offset++) {
    const candidato = addDaysUtc(dia1, offset);
    if (horario[getDiaKey(candidato)].puedeCocinar) {
      dia1 = candidato;
      break;
    }
  }

  const fechaIni = toIsoDay(dia1);
  const fechaFin = toIsoDay(addDaysUtc(dia1, totalDias - 1));

  // 2. Bucle "El Mejor de 5"
  let mejorIntento: {
    errorGlobal: number;
    slots: SlotTrabajo[];
    avisos: string[];
  } | null = null;

  for (let intento = 0; intento < 5; intento++) {
    const poolBarajada: PoolRecetas = {
      DESAYUNO: shuffle(input.pool.DESAYUNO),
      PLATO_PRINCIPAL: shuffle(input.pool.PLATO_PRINCIPAL),
      PLATO_LIGERO: shuffle(input.pool.PLATO_LIGERO),
      POSTRE: shuffle(input.pool.POSTRE),
    };

    const slotsCiclo: SlotTrabajo[] = [];
    const avisosIntento = new Set<string>();
    let errorGlobal = 0;

    for (let sem = 0; sem < semanas; sem++) {
      const usadosSemana = new Set<number>();
      const frescosSemana = new Set<number>();
      const slotsSemana: SlotTrabajo[] = [];

      // Instanciar los 7 días de esta semana (deduplicando tipoComida + tipoPlato por día)
      for (let d = 0; d < 7; d++) {
        const fechaDate = addDaysUtc(dia1, sem * 7 + d);
        const fechaIso = toIsoDay(fechaDate);
        const cfgDia = horario[getDiaKey(fechaDate)];
        const clavesDia = new Set<string>();

        for (const comida of cfgDia.comidas) {
          if (comida.numPers <= 0) continue;
          const clave = `${comida.tipoComida}_${comida.tipoPlato}`;
          if (clavesDia.has(clave)) continue;
          clavesDia.add(clave);

          const bucket = bucketDeComida(comida.tipoComida, comida.tipoPlato);
          slotsSemana.push({
            tempId: `w${sem}_d${d}_${clave}`,
            origenTempId: null,
            dayIndex: d,
            fecha: fechaIso,
            tipoComida: comida.tipoComida,
            tipoPlato: comida.tipoPlato,
            bucket,
            numPers: comida.numPers,
            puedeCocinar: cfgDia.puedeCocinar,
            tiempoDisponible: cfgDia.tiempoDisponible ?? input.tiempoMaxCocina,
            // En un día no cocinable, cualquier comida requiere tupper de un día anterior
            requiereTupper: comida.requiereTupper || !cfgDia.puedeCocinar,
            racionesCocinar: 0,
            receta: null,
            avisoCongelar: false,
            bloqueada: false,
          });
        }
      }

      // ----------------------------------------------------------------------
      // A) FASE DE TUPPERS (prioridad absoluta)
      // ----------------------------------------------------------------------
      const diasCocinablesSemana = new Set<number>();
      for (let d = 0; d < 7; d++) {
        const fechaDate = addDaysUtc(dia1, sem * 7 + d);
        if (horario[getDiaKey(fechaDate)].puedeCocinar) {
          diasCocinablesSemana.add(d);
        }
      }

      const slotsTupper = slotsSemana.filter((s) => s.requiereTupper);
      for (const tupper of slotsTupper) {
        const candidatosDia: number[] = [];
        for (const delta of [2, 3, 1]) {
          const prev = tupper.dayIndex - delta;
          if (prev >= 0 && diasCocinablesSemana.has(prev)) {
            candidatosDia.push(prev);
          }
        }
        for (let prev = tupper.dayIndex - 1; prev >= 0; prev--) {
          if (diasCocinablesSemana.has(prev) && !candidatosDia.includes(prev)) {
            candidatosDia.push(prev);
          }
        }

        // Buscar el mejor día cocinable previo que tenga un plato base compatible
        let origenDayIndex: number | undefined;
        let slotOrigen: SlotTrabajo | undefined;

        for (const candDay of candidatosDia) {
          const posible =
            slotsSemana.find(
              (s) =>
                s.dayIndex === candDay &&
                !s.requiereTupper &&
                s.bucket === tupper.bucket,
            ) ??
            slotsSemana.find(
              (s) =>
                s.dayIndex === candDay &&
                !s.requiereTupper &&
                bucketsCompatiblesTupper(s.bucket, tupper.bucket),
            );

          if (posible) {
            origenDayIndex = candDay;
            slotOrigen = posible;
            break;
          }
        }

        if (origenDayIndex === undefined || !slotOrigen) {
          tupper.requiereTupper = false;
          continue;
        }

        const diasConservacion = tupper.dayIndex - origenDayIndex;
        const tuppersYaVinculados = slotsSemana.filter(
          (s) => s.origenTempId === slotOrigen.tempId,
        );
        const racionesNuevasOrigen =
          slotOrigen.numPers +
          tuppersYaVinculados.reduce((acc, t) => acc + t.numPers, 0) +
          tupper.numPers;
        const maxDiasGrupo = Math.max(
          diasConservacion,
          ...tuppersYaVinculados.map((t) => t.dayIndex - origenDayIndex),
        );

        // ¿El origen ya tiene receta válida que aguanta todo el grupo y cabe en tiempo?
        if (
          slotOrigen.receta &&
          (slotOrigen.receta.maxNevera >= maxDiasGrupo ||
            slotOrigen.receta.esCongelable) &&
          calcularTiempoInterpolado(slotOrigen.receta, racionesNuevasOrigen) <=
            slotOrigen.tiempoDisponible
        ) {
          slotOrigen.racionesCocinar = racionesNuevasOrigen;
          slotOrigen.bloqueada = true;
          tupper.receta = slotOrigen.receta;
          tupper.origenTempId = slotOrigen.tempId;
          tupper.racionesCocinar = 0;
          tupper.avisoCongelar =
            diasConservacion > slotOrigen.receta.maxNevera;
          tupper.bloqueada = true;
          continue;
        }

        // Elegir nueva receta compatible con el origen + TODOS sus tuppers vinculados + el nuevo
        const listaBucket = poolBarajada[slotOrigen.bucket];
        if (listaBucket.length === 0) continue;

        const recetaPreviaOrigen = slotOrigen.receta;
        const noUsadas = listaBucket.filter((r) => !usadosSemana.has(r.id));
        const baseCandidatas = noUsadas.length > 0 ? noUsadas : listaBucket;

        const cumplenConservacion = baseCandidatas.filter(
          (r) =>
            (r.maxNevera >= maxDiasGrupo || r.esCongelable) &&
            calcularTiempoInterpolado(r, racionesNuevasOrigen) <=
              slotOrigen.tiempoDisponible,
        );

        let elegida: RecetaPool;
        if (cumplenConservacion.length > 0) {
          elegida = cumplenConservacion[0];
        } else {
          elegida = [...baseCandidatas].sort(
            (a, b) => b.maxNevera - a.maxNevera,
          )[0];
          avisosIntento.add(
            `El tupper del ${tupper.fecha} supera la conservación recomendada (${maxDiasGrupo} días). Revisa si conviene congelarlo o cocinar un día más cerca.`,
          );
        }

        slotOrigen.receta = elegida;
        slotOrigen.racionesCocinar = racionesNuevasOrigen;
        slotOrigen.bloqueada = true;

        // Mantener sincronizados TODOS los tuppers del grupo (evita tuppers huérfanos)
        for (const t of [...tuppersYaVinculados, tupper]) {
          t.receta = elegida;
          t.origenTempId = slotOrigen.tempId;
          t.racionesCocinar = 0;
          t.avisoCongelar = t.dayIndex - origenDayIndex > elegida.maxNevera;
          t.bloqueada = true;
        }

        if (recetaPreviaOrigen && recetaPreviaOrigen.id !== elegida.id) {
          const sigueEnUso = slotsSemana.some(
            (s) => s.receta?.id === recetaPreviaOrigen.id,
          );
          if (!sigueEnUso) usadosSemana.delete(recetaPreviaOrigen.id);
        }

        usadosSemana.add(elegida.id);
        for (const f of extraerFrescosIds(elegida.ingredientes)) {
          frescosSemana.add(f);
        }
      }

      // ----------------------------------------------------------------------
      // B) FASE DE RELLENO DEL RESTO DE CASILLAS (Día 0 al 6)
      // ----------------------------------------------------------------------
      const totalSlotsActivos = slotsSemana.length;
      const objetivoGuardadasSemana = Math.ceil(
        totalSlotsActivos * minRatioGuardadas,
      );

      for (let d = 0; d < 7; d++) {
        const slotsDia = slotsSemana
          .filter((s) => s.dayIndex === d && !s.receta)
          .sort(
            (a, b) =>
              ORDEN_RELLENO.indexOf(a.bucket) - ORDEN_RELLENO.indexOf(b.bucket),
          );

        for (let idx = 0; idx < slotsDia.length; idx++) {
          const slot = slotsDia[idx];
          const listaBucket = poolBarajada[slot.bucket];
          if (listaBucket.length === 0) continue;

          const esUltimaComidaDia = idx === slotsDia.length - 1;
          const recetasYaEnDia = slotsSemana
            .filter((s) => s.dayIndex === d && s.receta !== null)
            .map((s) => s.receta!);

          const guardadasAsignadas = slotsSemana.filter(
            (s) => s.receta?.esGuardada,
          ).length;
          const huecosRestantes = slotsSemana.filter(
            (s) => s.receta === null,
          ).length;
          const faltanGuardadas = Math.max(
            0,
            objetivoGuardadasSemana - guardadasAsignadas,
          );

          let candidatas = listaBucket.filter((r) => !usadosSemana.has(r.id));
          if (candidatas.length === 0) candidatas = listaBucket;

          const compatiblesComida = candidatas.filter(
            (r) =>
              r.tipoComida.length === 0 ||
              r.tipoComida.includes(slot.tipoComida),
          );
          if (compatiblesComida.length > 0) candidatas = compatiblesComida;

          if (!slot.puedeCocinar) {
            // Día sin cocinado y sin plato base previo para tupper: priorizar platos sin cocción (0 min)
            const sinCocinado = candidatas.filter((r) => r.tiempoMedio === 0);
            if (sinCocinado.length > 0) {
              candidatas = sinCocinado;
            } else {
              avisosIntento.add(
                `El ${slot.fecha} no puedes cocinar y no hay plato compatible en días cocinables anteriores para generar tupper (${slot.tipoComida}). Revísalo en tu horario.`,
              );
            }
          } else {
            const cabenTiempo = candidatas.filter(
              (r) =>
                calcularTiempoInterpolado(r, slot.numPers) <=
                slot.tiempoDisponible,
            );
            if (cabenTiempo.length > 0) candidatas = cabenTiempo;
          }

          if (faltanGuardadas >= huecosRestantes && faltanGuardadas > 0) {
            const soloGuardadas = candidatas.filter((r) => r.esGuardada);
            if (soloGuardadas.length > 0) {
              candidatas = soloGuardadas;
            }
          }

          let ganadora = candidatas[0];
          let mejorScore = Number.POSITIVE_INFINITY;

          for (const cand of candidatas) {
            const errorNutri = calcularErrorDia(
              [...recetasYaEnDia, cand],
              input.objetivos,
              esUltimaComidaDia,
            );

            const frescosCand = extraerFrescosIds(cand.ingredientes);
            const frescosCompartidos = frescosCand.filter((id) =>
              frescosSemana.has(id),
            ).length;
            const bonusDesperdicio = Math.min(18, frescosCompartidos * 6);

            const bonusAfinidad = bonusAfinidadReceta(cand, afRecetas, afIngs);
            const score = errorNutri - bonusDesperdicio - bonusAfinidad;

            if (score < mejorScore) {
              mejorScore = score;
              ganadora = cand;
            }
          }

          slot.receta = ganadora;
          slot.racionesCocinar = slot.numPers;
          usadosSemana.add(ganadora.id);
          for (const f of extraerFrescosIds(ganadora.ingredientes)) {
            frescosSemana.add(f);
          }
        }
      }

      // ----------------------------------------------------------------------
      // C) PULIDO LOCAL POR INTERCAMBIO (SWAP)
      // ----------------------------------------------------------------------
      const errorDeDia = (dia: number) => {
        const recs = slotsSemana
          .filter((s) => s.dayIndex === dia && s.receta !== null)
          .map((s) => s.receta!);
        return recs.length > 0
          ? calcularErrorDia(recs, input.objetivos, true)
          : 0;
      };

      for (let d1 = 0; d1 < 7; d1++) {
        if (errorDeDia(d1) <= 15) continue;
        const moviblesD1 = slotsSemana.filter(
          (s) =>
            s.dayIndex === d1 &&
            !s.bloqueada &&
            s.puedeCocinar &&
            s.receta !== null,
        );

        for (const s1 of moviblesD1) {
          for (let d2 = d1 + 1; d2 < 7; d2++) {
            const s2 = slotsSemana.find(
              (s) =>
                s.dayIndex === d2 &&
                !s.bloqueada &&
                s.puedeCocinar &&
                s.receta !== null &&
                s.bucket === s1.bucket,
            );
            if (!s2 || !s1.receta || !s2.receta) continue;

            const comidaValida =
              (s1.receta.tipoComida.length === 0 ||
                s1.receta.tipoComida.includes(s2.tipoComida)) &&
              (s2.receta.tipoComida.length === 0 ||
                s2.receta.tipoComida.includes(s1.tipoComida));
            if (!comidaValida) continue;

            if (
              calcularTiempoInterpolado(s1.receta, s2.numPers) >
                s2.tiempoDisponible ||
              calcularTiempoInterpolado(s2.receta, s1.numPers) >
                s1.tiempoDisponible
            ) {
              continue;
            }

            const errorAntes = errorDeDia(d1) + errorDeDia(d2);
            const tmp = s1.receta;
            s1.receta = s2.receta;
            s2.receta = tmp;
            const errorDespues = errorDeDia(d1) + errorDeDia(d2);

            if (errorDespues >= errorAntes) {
              s2.receta = s1.receta;
              s1.receta = tmp;
            }
          }
        }
      }

      for (let d = 0; d < 7; d++) {
        errorGlobal += errorDeDia(d);
      }
      slotsCiclo.push(...slotsSemana);
    }

    const errorRedondeado = Math.round(errorGlobal * 100) / 100;
    if (!mejorIntento || errorRedondeado < mejorIntento.errorGlobal) {
      mejorIntento = {
        errorGlobal: errorRedondeado,
        slots: slotsCiclo,
        avisos: Array.from(avisosIntento),
      };
    }
  }

  const ganador = mejorIntento!;
  const casillasConReceta = ganador.slots.filter((s) => s.receta !== null);

  // 3. Generar Lista de la Compra llamando al Algoritmo 5
  const listaCompra = construirListaCompra(
    casillasConReceta.map((c) => ({
      fecha: c.fecha,
      racionesCocinar: c.racionesCocinar,
      receta: c.receta
        ? {
            id: c.receta.id,
            raciones: c.receta.raciones,
            ingredientes: c.receta.ingredientes.map((ing) => ({
              ingredienteId: ing.ingredienteId,
              cantidad: ing.cantidad,
              ingrediente: {
                id: ing.ingredienteId,
                name: ing.nombre,
                subcategoria: {
                  name: ing.subcategoriaNombre,
                  categoria: {
                    id: ing.categoriaId,
                    name: ing.categoriaNombre,
                  },
                },
                medicionesAlternativas: ing.medicionesAlternativas,
              },
            })),
          }
        : null,
    })),
  );

  const casillas: CasillaPlanificada[] = casillasConReceta.map((c) => ({
    tempId: c.tempId,
    origenTempId: c.origenTempId,
    fecha: c.fecha,
    tipoComida: c.tipoComida,
    tipoPlato: c.tipoPlato,
    numPers: c.numPers,
    puedeCocinar: c.puedeCocinar,
    racionesCocinar: c.racionesCocinar,
    recetaId: c.receta!.id,
    recetaNombre: c.receta!.nombre,
    caloriasPorRacion: c.receta!.calorias,
    avisoCongelar: c.avisoCongelar,
    bloqueada: c.bloqueada,
  }));

  return {
    fechaIni,
    fechaFin,
    semanas,
    errorGlobal: ganador.errorGlobal,
    avisos: ganador.avisos,
    casillas,
    listaCompra,
  };
}