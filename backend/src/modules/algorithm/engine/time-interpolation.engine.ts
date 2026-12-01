export interface RecetaTiempoInput {
  raciones: number;
  tiempoMedio: number;
  tiempoDobleMedio: number;
}

export interface ResultadoVotoTiempo {
  tramo: 'SIMPLE' | 'DOBLE';
  tiempoNormalizado: number;
  tiempoAceptado: number;
  fueRecortadoPorAntiTroll: boolean;
}

function clamp(valor: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, valor));
}

/**
 * Interpolación lineal de tiempo de cocinado para `n` raciones.
 * - Si T2 > 0: interpola entre (R, T1) y (2R, T2).
 * - Si T2 == 0: aplica factor seguro (+35% al duplicar raciones).
 */
export function calcularTiempoInterpolado(
  receta: RecetaTiempoInput,
  nRaciones: number,
): number {
  const { raciones: R, tiempoMedio: T1, tiempoDobleMedio: T2 } = receta;

  if (T1 === 0 && T2 === 0) return 0;
  if (R <= 0) return Math.max(0, Math.round(T1));

  const factorEscala = (nRaciones - R) / R;
  const estimado =
    T2 > 0
      ? Math.round(T1 + (T2 - T1) * factorEscala)
      : Math.round(T1 * (1 + 0.35 * factorEscala));

  return T1 > 0 ? Math.max(1, estimado) : Math.max(0, estimado);
}

/**
 * Clasifica el voto (tramo SIMPLE <= 1.5R o DOBLE > 1.5R), normaliza
 * y aplica filtro anti-trolls (clamping [0.3x, 3.0x] frente a la media actual).
 * Si es el primer voto del tramo DOBLE (T2 == 0) pero existe T1 > 0, ancla
 * la referencia a T1 * 1.35 para evitar que el primer voto contamine la media.
 */
export function procesarVotoTiempo(
  receta: RecetaTiempoInput,
  racionesCocinadas: number,
  minutosReales: number,
): ResultadoVotoTiempo {
  const R = Math.max(1, receta.raciones);
  const racionesSeguras = Math.max(1, racionesCocinadas);
  const esDoble = racionesSeguras > 1.5 * R;
  const tramo: 'SIMPLE' | 'DOBLE' = esDoble ? 'DOBLE' : 'SIMPLE';

  const tNormExacto = esDoble
    ? minutosReales * ((2 * R) / racionesSeguras)
    : minutosReales * (R / racionesSeguras);

  const tiempoNormalizado = Math.max(0, Math.round(tNormExacto));
  const tRef = esDoble
    ? receta.tiempoDobleMedio > 0
      ? receta.tiempoDobleMedio
      : receta.tiempoMedio > 0
        ? Math.round(receta.tiempoMedio * 1.35)
        : 0
    : receta.tiempoMedio;

  if (tRef > 0) {
    const minPermitido = Math.max(1, Math.round(tRef * 0.3));
    const maxPermitido = Math.round(tRef * 3.0);
    const tiempoAceptado = clamp(tiempoNormalizado, minPermitido, maxPermitido);

    return {
      tramo,
      tiempoNormalizado,
      tiempoAceptado,
      fueRecortadoPorAntiTroll: tiempoAceptado !== tiempoNormalizado,
    };
  }

  return {
    tramo,
    tiempoNormalizado,
    tiempoAceptado: tiempoNormalizado,
    fueRecortadoPorAntiTroll: false,
  };
}