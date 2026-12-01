export type TipoEventoAfinidad =
  | 'GUARDAR'
  | 'COCINADA'
  | 'RESENA'
  | 'REROLL'
  | 'DISLIKE';

export const AFINIDAD_DEFAULT = 60;
export const SUELO_INGREDIENTE = 5;

function clamp(valor: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, valor));
}

/**
 * Actualiza la afinidad de una receta (rango 0..100).
 * En RESENA usa delta respecto a `notaAnterior` (3 si es primera reseña) para evitar farmeo al editar.
 */
export function calcularNuevaAfinidadReceta(
  notaActual: number = AFINIDAD_DEFAULT,
  evento: TipoEventoAfinidad,
  notaResena?: number,
  notaAnterior?: number,
): number {
  let nueva = notaActual;

  switch (evento) {
    case 'GUARDAR':
      nueva = notaActual + Math.max(8, Math.round(notaActual * 0.1));
      break;
    case 'COCINADA':
      nueva = notaActual + Math.max(3, Math.round(notaActual * 0.05));
      break;
    case 'RESENA': {
      const nota = clamp(notaResena ?? 3, 1, 5);
      const referencia =
        notaAnterior !== undefined ? clamp(notaAnterior, 1, 5) : 3;
      nueva = notaActual + (nota - referencia) * 10;
      break;
    }
    case 'REROLL':
      nueva = notaActual - 10;
      break;
    case 'DISLIKE':
      nueva = notaActual - 25;
      break;
  }

  return clamp(Math.round(nueva), 0, 100);
}

/**
 * Actualiza la afinidad de un ingrediente (rango 5..100).
 * El suelo en 5 evita el problema del cero absorbente en subidas multiplicativas.
 */
export function calcularNuevaAfinidadIngrediente(
  notaActual: number = AFINIDAD_DEFAULT,
  evento: TipoEventoAfinidad,
  notaResena?: number,
  notaAnterior?: number,
): number {
  let nueva = notaActual;

  switch (evento) {
    case 'GUARDAR':
      nueva = notaActual * 1.05;
      break;
    case 'COCINADA':
      nueva = notaActual * 1.03;
      break;
    case 'RESENA': {
      const nota = clamp(notaResena ?? 3, 1, 5);
      const referencia =
        notaAnterior !== undefined ? clamp(notaAnterior, 1, 5) : 3;
      nueva = notaActual + (nota - referencia) * 3;
      break;
    }
    case 'REROLL':
      nueva = notaActual * 0.95;
      break;
    case 'DISLIKE':
      nueva = notaActual * 0.9;
      break;
  }

  return clamp(Math.round(nueva), SUELO_INGREDIENTE, 100);
}

/**
 * Número pseudoaleatorio determinista en [0, 1) a partir de (recetaId, sessionSeed).
 * Permite paginar el feed en lotes de 30 sin repetir ni alterar el orden en la sesión.
 */
export function pseudoRandomSeeded(recetaId: number, sessionSeed: number): number {
  let x = (recetaId * 2654435761) ^ (sessionSeed * 1597334677);
  x = Math.imul(x ^ (x >>> 16), 2246822507);
  x = Math.imul(x ^ (x >>> 13), 3266489909);
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

export interface FeedScoreInput {
  recetaId: number;
  puntuacionReceta?: number | null;
  puntuacionesIngredientes: number[];
  esCreadorSeguido: boolean;
  notaMedia?: number | null;
  numGuardados: number;
  fechaCreacion: Date;
  sessionSeed: number;
  ahora?: Date;
}

/**
 * Calcula scoreFeed (0..100):
 * 0.45 afinidadPersonal + 0.20 bonusCreadorSeguido + 0.20 popularidad + 0.15 frescura/aleatoriedad.
 */
export function calcularScoreFeed(input: FeedScoreInput): number {
  const notaReceta = input.puntuacionReceta ?? AFINIDAD_DEFAULT;
  const mediaIngredientes =
    input.puntuacionesIngredientes.length > 0
      ? input.puntuacionesIngredientes.reduce((a, b) => a + b, 0) /
        input.puntuacionesIngredientes.length
      : AFINIDAD_DEFAULT;

  const afinidadPersonal = 0.6 * notaReceta + 0.4 * mediaIngredientes;
  const bonusCreadorSeguido = input.esCreadorSeguido ? 100 : 0;

  const notaNormalizada =
    input.notaMedia != null ? clamp((input.notaMedia / 5) * 100, 0, 100) : 60;
  const guardadosNormalizados = Math.min(
    100,
    Math.log10(Math.max(0, input.numGuardados) + 1) * 40,
  );
  const popularidad = 0.6 * notaNormalizada + 0.4 * guardadosNormalizados;

  const ahoraMs = (input.ahora ?? new Date()).getTime();
  const diasDesdeCreacion = Math.max(
    0,
    (ahoraMs - input.fechaCreacion.getTime()) / (1000 * 60 * 60 * 24),
  );
  const frescura = Math.max(0, 100 * Math.exp(-diasDesdeCreacion / 30));
  const azarControlado = pseudoRandomSeeded(input.recetaId, input.sessionSeed) * 100;
  const frescuraYAzar = 0.5 * frescura + 0.5 * azarControlado;

  const score =
    0.45 * afinidadPersonal +
    0.2 * bonusCreadorSeguido +
    0.2 * popularidad +
    0.15 * frescuraYAzar;

  return Math.round(score * 100) / 100;
}