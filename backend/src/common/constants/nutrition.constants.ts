import { Dieta } from '../../generated/prisma/client.js';

export interface RangoNutriente {
  min: number;
  max: number;
  peso: number;
}

export type ClaveNutriente =
  | 'calorias'
  | 'proteinas'
  | 'carbohidratos'
  | 'grasas'
  | 'azucares'
  | 'fibra'
  | 'grasasSaturadas'
  | 'sodio'
  | 'hierro';

export type ObjetivoNutricional = Record<ClaveNutriente, RangoNutriente>;

/** Objetivo calórico diario si el usuario no ha rellenado sus datos biométricos */
export const KCAL_DIARIAS_DEFAULT = 2000;

/** Porcentajes de poda de techo aplicados en SQL (Algoritmo 1) */
export const PODAS_ALGORITMO_1 = {
  MAX_PCT_KCAL_PLATO_PRINCIPAL: 0.65,
  MAX_PCT_KCAL_DESAYUNO_O_LIGERO: 0.45,
  MAX_PCT_NUTRIENTE_CRITICO: 0.8,
  FACTOR_MARGEN_POOL: 2.5,
} as const;

/** Rangos diarios base (dieta equilibrada estándar sobre 2.000 kcal) */
export const DIETA_EQUILIBRADA_DEFAULT: ObjetivoNutricional = {
  calorias: { min: 1850, max: 2150, peso: 3.0 },
  proteinas: { min: 75, max: 150, peso: 2.0 }, // gramos
  carbohidratos: { min: 200, max: 300, peso: 1.5 }, // gramos
  grasas: { min: 50, max: 75, peso: 1.5 }, // gramos
  azucares: { min: 0, max: 35, peso: 1.5 }, // gramos
  fibra: { min: 25, max: 60, peso: 1.0 }, // gramos
  grasasSaturadas: { min: 0, max: 22, peso: 1.5 }, // gramos
  sodio: { min: 0, max: 2300, peso: 1.0 }, // mg
  hierro: { min: 10, max: 45, peso: 1.0 }, // mg
};

/** Ajustes que se aplican sobre la dieta base por cada etiqueta en Usuario.dieta[] */
export const MODIFICADORES_DIETA: Partial<
  Record<Dieta, Partial<ObjetivoNutricional>>
> = {
  [Dieta.ALTA_PROTEINA]: {
    proteinas: { min: 130, max: 220, peso: 4.0 },
  },
  [Dieta.KETO]: {
    carbohidratos: { min: 0, max: 40, peso: 5.0 },
    grasas: { min: 110, max: 165, peso: 2.5 },
  },
  [Dieta.BAJA_EN_GRASA]: {
    grasas: { min: 25, max: 45, peso: 4.0 },
    grasasSaturadas: { min: 0, max: 12, peso: 3.5 },
  },
  [Dieta.BAJA_EN_AZUCARES]: {
    azucares: { min: 0, max: 15, peso: 4.5 },
  },
  [Dieta.ALTA_EN_HIERRO]: {
    hierro: { min: 18, max: 45, peso: 3.5 },
  },
  [Dieta.ALTA_EN_FIBRA]: {
    fibra: { min: 35, max: 70, peso: 3.0 },
  },
  [Dieta.BAJA_EN_SODIO]: {
    sodio: { min: 0, max: 1500, peso: 4.0 },
  },
};