import {
  Dieta,
  NivelActividad,
  ObjetivoCalorico,
  Sexo,
} from '../../../generated/prisma/client.js';

export interface PerfilBiometricoInput {
  peso?: number | null;
  altura?: number | null;
  fechaNacimiento?: Date | string | null;
  sexo?: Sexo | null;
  nivelActividad?: NivelActividad | null;
  objetivoCalorico?: ObjetivoCalorico | null;
  ritmoVarianzaPeso?: number | null;
  dieta?: Dieta[];
}

export interface RangoNutriente {
  min?: number;
  max?: number;
  pesoPenalizacion: number;
}

export interface ObjetivosNutricionalesDiarios {
  esPerfilEstandar: boolean;
  kcalObjetivo: number;
  rangos: {
    proteinasG: RangoNutriente;
    carbohidratosG: RangoNutriente;
    grasasG: RangoNutriente;
    grasasSaturadasG: RangoNutriente;
    azucaresG: RangoNutriente;
    fibraG: RangoNutriente;
    sodioMg: RangoNutriente;
    hierroMg: RangoNutriente;
  };
  dietasEstrictas: Dieta[];
}

const FACTOR_ACTIVIDAD: Record<NivelActividad, number> = {
  SEDENTARIO: 1.2,
  LIGERO: 1.375,
  MODERADO: 1.55,
  ACTIVO: 1.725,
  MUY_ACTIVO: 1.9,
};

function clamp(valor: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, valor));
}

/**
 * Valida que las etiquetas de dieta elegidas no sean mutuamente excluyentes.
 * Devuelve un mensaje de error si hay contradicción, o `null` si son compatibles.
 */
export function validarDietasCompatibles(dietas: Dieta[] = []): string | null {
  const set = new Set(dietas);

  if (set.has(Dieta.KETO) && set.has(Dieta.BAJA_EN_GRASA)) {
    return 'Las dietas KETO y BAJA_EN_GRASA son incompatibles entre sí.';
  }

  if (
    set.has(Dieta.OMNIVORA) &&
    (set.has(Dieta.VEGANA) || set.has(Dieta.VEGETARIANA))
  ) {
    return 'La dieta OMNIVORA es incompatible con VEGANA o VEGETARIANA.';
  }

  return null;
}

function calcularEdad(fechaNacimiento: Date | string, hoy = new Date()): number {
  const nac =
    fechaNacimiento instanceof Date
      ? fechaNacimiento
      : new Date(fechaNacimiento);

  if (Number.isNaN(nac.getTime())) {
    return 30;
  }

  let edad = hoy.getUTCFullYear() - nac.getUTCFullYear();
  const mesDiff = hoy.getUTCMonth() - nac.getUTCMonth();
  if (
    mesDiff < 0 ||
    (mesDiff === 0 && hoy.getUTCDate() < nac.getUTCDate())
  ) {
    edad -= 1;
  }
  return clamp(edad, 10, 120);
}

export function calcularObjetivosDiarios(
  perfil: PerfilBiometricoInput,
  fechaReferencia = new Date(),
): ObjetivosNutricionalesDiarios {
  const fechaValida =
    perfil.fechaNacimiento != null &&
    !Number.isNaN(new Date(perfil.fechaNacimiento).getTime());

  const tieneBiometria =
    perfil.peso != null &&
    Number(perfil.peso) > 0 &&
    perfil.altura != null &&
    Number(perfil.altura) > 0 &&
    fechaValida &&
    perfil.sexo != null;

  let kcalObjetivo = 2000;
  let esPerfilEstandar = true;

  if (tieneBiometria) {
    esPerfilEstandar = false;
    const peso = Number(perfil.peso);
    const altura = Number(perfil.altura);
    const edad = calcularEdad(perfil.fechaNacimiento!, fechaReferencia);

    // Ecuación de Mifflin-St Jeor
    const base = 10 * peso + 6.25 * altura - 5 * edad;
    const ajusteSexo =
      perfil.sexo === Sexo.HOMBRE
        ? 5
        : perfil.sexo === Sexo.MUJER
          ? -161
          : -78;
    const tmb = base + ajusteSexo;

    const actividad = perfil.nivelActividad ?? NivelActividad.MODERADO;
    const tdee = tmb * FACTOR_ACTIVIDAD[actividad];

    const objetivo = perfil.objetivoCalorico ?? ObjetivoCalorico.MANTENER;
    let delta = 0;

    if (objetivo === ObjetivoCalorico.PERDER_PESO) {
      const ritmo = clamp(Number(perfil.ritmoVarianzaPeso ?? 0.5), 0.2, 1.0);
      delta = -ritmo * 1100;
    } else if (objetivo === ObjetivoCalorico.GANAR_MASA) {
      const ritmo = clamp(Number(perfil.ritmoVarianzaPeso ?? 0.25), 0.1, 0.5);
      delta = ritmo * 1100;
    }

    kcalObjetivo = Math.max(1200, Math.round(tdee + delta));
  }

  // Rangos base de dieta equilibrada
  const rangos: ObjetivosNutricionalesDiarios['rangos'] = {
    proteinasG: {
      min: Math.round((kcalObjetivo * 0.15) / 4),
      max: Math.round((kcalObjetivo * 0.25) / 4),
      pesoPenalizacion: 1.0,
    },
    carbohidratosG: {
      min: Math.round((kcalObjetivo * 0.45) / 4),
      max: Math.round((kcalObjetivo * 0.55) / 4),
      pesoPenalizacion: 1.0,
    },
    grasasG: {
      min: Math.round((kcalObjetivo * 0.25) / 9),
      max: Math.round((kcalObjetivo * 0.35) / 9),
      pesoPenalizacion: 1.0,
    },
    grasasSaturadasG: {
      max: Math.round((kcalObjetivo * 0.1) / 9),
      pesoPenalizacion: 1.0,
    },
    azucaresG: {
      max: Math.round((kcalObjetivo * 0.1) / 4),
      pesoPenalizacion: 1.0,
    },
    fibraG: {
      min: 25,
      pesoPenalizacion: 1.0,
    },
    sodioMg: {
      max: 2300,
      pesoPenalizacion: 1.0,
    },
    hierroMg: {
      min: perfil.sexo === Sexo.MUJER ? 18 : 8,
      pesoPenalizacion: 1.0,
    },
  };

  const dietas = new Set(perfil.dieta ?? []);

  if (dietas.has(Dieta.ALTA_PROTEINA)) {
    rangos.proteinasG.min = Math.round((kcalObjetivo * 0.25) / 4);
    rangos.proteinasG.max = Math.round((kcalObjetivo * 0.35) / 4);
    rangos.proteinasG.pesoPenalizacion = 2.5;
  }

  if (dietas.has(Dieta.KETO)) {
    rangos.carbohidratosG.min = 0;
    rangos.carbohidratosG.max = 50;
    rangos.carbohidratosG.pesoPenalizacion = 3.0;
    rangos.grasasG.min = Math.round((kcalObjetivo * 0.65) / 9);
    rangos.grasasG.max = Math.round((kcalObjetivo * 0.75) / 9);
    rangos.grasasG.pesoPenalizacion = 3.0;
    rangos.grasasSaturadasG.max = Math.round((kcalObjetivo * 0.15) / 9);
  } else if (dietas.has(Dieta.BAJA_EN_GRASA)) {
    rangos.grasasG.min = Math.round((kcalObjetivo * 0.1) / 9);
    rangos.grasasG.max = Math.round((kcalObjetivo * 0.2) / 9);
    rangos.grasasG.pesoPenalizacion = 2.5;
    rangos.grasasSaturadasG.max = Math.round((kcalObjetivo * 0.06) / 9);
    rangos.grasasSaturadasG.pesoPenalizacion = 2.5;
  }

  if (dietas.has(Dieta.BAJA_EN_AZUCARES)) {
    rangos.azucaresG.max = 25;
    rangos.azucaresG.pesoPenalizacion = 2.5;
  }

  if (dietas.has(Dieta.ALTA_EN_FIBRA)) {
    rangos.fibraG.min = 35;
    rangos.fibraG.pesoPenalizacion = 2.0;
  }

  if (dietas.has(Dieta.ALTA_EN_HIERRO)) {
    rangos.hierroMg.min = 18;
    rangos.hierroMg.pesoPenalizacion = 2.0;
  }

  if (dietas.has(Dieta.BAJA_EN_SODIO)) {
    rangos.sodioMg.max = 1500;
    rangos.sodioMg.pesoPenalizacion = 2.5;
  }

  const dietasEstrictas = Array.from(dietas).filter(
    (d) => d === Dieta.VEGANA || d === Dieta.VEGETARIANA,
  );

  return {
    esPerfilEstandar,
    kcalObjetivo,
    rangos,
    dietasEstrictas,
  };
}