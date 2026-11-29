import {
  FrecuenciaCompra,
  NivelInteres,
  ObjetivoCalorico,
  TipoComida,
  TipoPlato,
  UtensilioCocina,
} from '../../generated/prisma/client.js';

export type DiaSemana =
  | 'lunes'
  | 'martes'
  | 'miercoles'
  | 'jueves'
  | 'viernes'
  | 'sabado'
  | 'domingo';

export interface ComidaConfig {
  tipoComida: TipoComida;
  tipoPlato: TipoPlato;
  numPers: number;
  requiereTupper: boolean;
}

export interface DiaHorarioConfig {
  puedeCocinar: boolean;
  tiempoDisponible?: number;
  comidas: ComidaConfig[];
}

export type HorarioSemanal = Record<DiaSemana, DiaHorarioConfig>;

/** % mínimo de recetas guardadas (LeGusta) según NivelInteres */
export const PCT_GUARDADAS_POR_INTERES: Record<NivelInteres, number> = {
  [NivelInteres.NULO]: 1.0,
  [NivelInteres.BAJO]: 0.7,
  [NivelInteres.MEDIO]: 0.4,
  [NivelInteres.ALTO]: 0.1,
};

/** Semanas generadas según frecuencia de compra */
export const SEMANAS_POR_FRECUENCIA: Record<FrecuenciaCompra, number> = {
  [FrecuenciaCompra.SEMANAL]: 1,
  [FrecuenciaCompra.QUINCENAL]: 2,
  [FrecuenciaCompra.MENSUAL]: 4,
};

/** Número de ejecuciones en RAM del Algoritmo 2 ("El mejor de 5") */
export const INTENTOS_MULTI_START = 5;

const DIA_ESTANDAR: DiaHorarioConfig = {
  puedeCocinar: true,
  comidas: [
    {
      tipoComida: TipoComida.DESAYUNO,
      tipoPlato: TipoPlato.PLATO_LIGERO,
      numPers: 1,
      requiereTupper: false,
    },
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

/** Plantilla por defecto si Usuario.horarioSemanal es null o entra un invitado */
export const HORARIO_SEMANAL_DEFAULT: HorarioSemanal = {
  lunes: DIA_ESTANDAR,
  martes: DIA_ESTANDAR,
  miercoles: DIA_ESTANDAR,
  jueves: DIA_ESTANDAR,
  viernes: DIA_ESTANDAR,
  sabado: DIA_ESTANDAR,
  domingo: DIA_ESTANDAR,
};

/** Perfil base para usuarios invitados (sin cuenta) */
export const PERFIL_INVITADO_DEFAULT = {
  tiempoMaxCocina: 45,
  interesEnAprender: NivelInteres.ALTO, // Sin guardadas -> 100% catálogo
  frecCompra: FrecuenciaCompra.SEMANAL,
  objetivoCalorico: ObjetivoCalorico.MANTENER,
  dieta: [],
  utensiliosCocina: [
    UtensilioCocina.SARTEN,
    UtensilioCocina.OLLA,
    UtensilioCocina.OLLA_EXPRES,
    UtensilioCocina.HORNO,
    UtensilioCocina.MICROONDAS,
  ],
  horarioSemanal: HORARIO_SEMANAL_DEFAULT,
};