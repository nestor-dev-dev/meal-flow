import { describe, expect, it } from 'vitest';
import {
  Dieta,
  FrecuenciaCompra,
  NivelInteres,
  TipoComida,
  TipoPlato,
} from '../../../generated/prisma/client.js';
import { calcularObjetivosDiarios } from './biometrics.engine.js';
import {
  calcularErrorDia,
  planificarMenuEnMemoria,
  PoolRecetas,
  RecetaPool,
} from './menu-planner.engine.js';

function crearRecetaMock(overrides: Partial<RecetaPool> = {}): RecetaPool {
  return {
    id: 1,
    nombre: 'Arroz con pollo',
    foto: null,
    calorias: 600,
    proteinas: 40,
    carbohidratos: 65,
    grasas: 15,
    grasasSaturadas: 3,
    azucares: 3,
    fibra: 8,
    sodio: 400,
    hierro: 4,
    raciones: 2,
    tiempoMedio: 25,
    tiempoDobleMedio: 30,
    maxNevera: 3,
    esCongelable: true,
    tipoComida: [TipoComida.COMIDA, TipoComida.CENA],
    tipoPlato: TipoPlato.PLATO_PRINCIPAL,
    notaMedia: 4.5,
    puntuacionSalud: 90,
    esGuardada: false,
    ingredientes: [
      {
        ingredienteId: 2297,
        cantidad: 300,
        nombre: 'Pollo',
        categoriaId: 1,
        categoriaNombre: 'Carnes y derivados',
        subcategoriaNombre: 'Aves',
        medicionesAlternativas: [],
      },
    ],
    ...overrides,
  };
}

describe('menu-planner.engine (Algoritmo 3)', () => {
  const objetivos = calcularObjetivosDiarios({ dieta: [] });

  it('detiene y lanza error si el usuario no tiene ningún día cocinable', () => {
    const pool: PoolRecetas = {
      DESAYUNO: [],
      PLATO_PRINCIPAL: [crearRecetaMock()],
      PLATO_LIGERO: [],
      POSTRE: [],
    };

    expect(() =>
      planificarMenuEnMemoria({
        pool,
        objetivos,
        horarioSemanal: {
          lunes: {
            puedeCocinar: false,
            comidas: [
              {
                tipoComida: TipoComida.COMIDA,
                tipoPlato: TipoPlato.PLATO_PRINCIPAL,
                numPers: 1,
                requiereTupper: false,
              },
            ],
          },
        },
        tiempoMaxCocina: 45,
        frecCompra: FrecuenciaCompra.SEMANAL,
        fechaInicio: new Date('2026-12-07T00:00:00.000Z'),
        interesEnAprender: NivelInteres.MEDIO,
        esInvitado: false,
      }),
    ).toThrow(/al menos 1 día disponible para cocinar/i);
  });

  it('enlaza tuppers al día cocinable anterior, suma racionesCocinar y no duplica en listaCompra', () => {
    const pool: PoolRecetas = {
      DESAYUNO: [],
      PLATO_PRINCIPAL: [crearRecetaMock({ id: 10, raciones: 2 })],
      PLATO_LIGERO: [],
      POSTRE: [],
    };

    const plan = planificarMenuEnMemoria({
      pool,
      objetivos,
      horarioSemanal: {
        lunes: {
          puedeCocinar: true,
          tiempoDisponible: 45,
          comidas: [
            {
              tipoComida: TipoComida.COMIDA,
              tipoPlato: TipoPlato.PLATO_PRINCIPAL,
              numPers: 2,
              requiereTupper: false,
            },
          ],
        },
        miercoles: {
          puedeCocinar: false,
          comidas: [
            {
              tipoComida: TipoComida.COMIDA,
              tipoPlato: TipoPlato.PLATO_PRINCIPAL,
              numPers: 2,
              requiereTupper: true,
            },
          ],
        },
      },
      tiempoMaxCocina: 45,
      frecCompra: FrecuenciaCompra.SEMANAL,
      fechaInicio: new Date('2026-12-07T00:00:00.000Z'), // lunes
      interesEnAprender: NivelInteres.MEDIO,
      esInvitado: false,
    });

    const lunes = plan.casillas.find((c) => c.fecha === '2026-12-07')!;
    const miercoles = plan.casillas.find((c) => c.fecha === '2026-12-09')!;

    expect(lunes.racionesCocinar).toBe(4); // 2 del lunes + 2 del tupper del miércoles
    expect(miercoles.racionesCocinar).toBe(0);
    expect(miercoles.origenTempId).toBe(lunes.tempId);
    // 300 g / 2 raciones * 4 racionesCocinar = 600 g (sin duplicar por el tupper)
    expect(plan.listaCompra.items[0].gramosNecesarios).toBe(600);
  });

  it('no mezcla POSTRE con PLATO_PRINCIPAL al buscar tupper y avisa si un día no cocinable no tiene plato base compatible', () => {
    const pool: PoolRecetas = {
      DESAYUNO: [],
      PLATO_PRINCIPAL: [crearRecetaMock({ id: 10, tiempoMedio: 25 })],
      PLATO_LIGERO: [],
      POSTRE: [
        crearRecetaMock({
          id: 99,
          nombre: 'Flan',
          tipoPlato: TipoPlato.POSTRE,
          tiempoMedio: 15,
        }),
      ],
    };

    const plan = planificarMenuEnMemoria({
      pool,
      objetivos,
      horarioSemanal: {
        lunes: {
          puedeCocinar: true,
          tiempoDisponible: 45,
          comidas: [
            {
              tipoComida: TipoComida.COMIDA,
              tipoPlato: TipoPlato.POSTRE,
              numPers: 1,
              requiereTupper: false,
            },
          ],
        },
        martes: {
          puedeCocinar: false,
          comidas: [
            {
              tipoComida: TipoComida.COMIDA,
              tipoPlato: TipoPlato.PLATO_PRINCIPAL,
              numPers: 1,
              requiereTupper: false, // día no cocinable -> intenta buscar tupper salado
            },
          ],
        },
      },
      tiempoMaxCocina: 45,
      frecCompra: FrecuenciaCompra.SEMANAL,
      fechaInicio: new Date('2026-12-07T00:00:00.000Z'),
      interesEnAprender: NivelInteres.MEDIO,
      esInvitado: false,
    });

    const martes = plan.casillas.find((c) => c.fecha === '2026-12-08')!;
    expect(martes.origenTempId).toBeNull();
    expect(martes.recetaId).toBe(10); // nunca se enlaza al postre id 99
    expect(plan.avisos.some((a) => /no puedes cocinar/i.test(a))).toBe(true);
  });

  it('penaliza grasasG.min en dieta KETO y grasasSaturadasG.max en calcularErrorDia', () => {
    const objKeto = calcularObjetivosDiarios({ dieta: [Dieta.KETO] });
    const platoSinGrasa = crearRecetaMock({
      calorias: 1950,
      proteinas: 100,
      carbohidratos: 20,
      grasas: 20, // muy por debajo del mínimo keto (~144g)
      grasasSaturadas: 5,
      fibra: 30,
      hierro: 12,
    });
    const platoKeto = crearRecetaMock({
      calorias: 1950,
      proteinas: 100,
      carbohidratos: 20,
      grasas: 155,
      grasasSaturadas: 20,
      fibra: 30,
      hierro: 12,
    });

    const errorBajoEnGrasa = calcularErrorDia([platoSinGrasa], objKeto, true);
    const errorKeto = calcularErrorDia([platoKeto], objKeto, true);
    expect(errorBajoEnGrasa).toBeGreaterThan(errorKeto);

    const objBajaGrasa = calcularObjetivosDiarios({
      dieta: [Dieta.BAJA_EN_GRASA],
    });
    const saturadasAltas = crearRecetaMock({
      calorias: 1950,
      proteinas: 100,
      carbohidratos: 260,
      grasas: 35,
      grasasSaturadas: 30, // supera tope (~13g)
      fibra: 30,
      hierro: 12,
    });
    const saturadasBajas = crearRecetaMock({
      ...saturadasAltas,
      grasasSaturadas: 5,
    });
    expect(
      calcularErrorDia([saturadasAltas], objBajaGrasa, true),
    ).toBeGreaterThan(calcularErrorDia([saturadasBajas], objBajaGrasa, true));
  });

  it('genera menú completo aunque solo haya 1 receta en la BD y 0 guardadas', () => {
    const pool: PoolRecetas = {
      DESAYUNO: [],
      PLATO_PRINCIPAL: [crearRecetaMock({ id: 1, esGuardada: false })],
      PLATO_LIGERO: [
        crearRecetaMock({
          id: 2,
          tipoPlato: TipoPlato.PLATO_LIGERO,
          esGuardada: false,
        }),
      ],
      POSTRE: [],
    };

    const plan = planificarMenuEnMemoria({
      pool,
      objetivos,
      horarioSemanal: null, // estándar 7 días × 2 comidas = 14 casillas
      tiempoMaxCocina: 45,
      frecCompra: FrecuenciaCompra.SEMANAL,
      fechaInicio: new Date('2026-12-07T00:00:00.000Z'),
      interesEnAprender: NivelInteres.NULO, // exige 100% guardadas, pero hay 0 -> no rompe
      esInvitado: false,
    });

    expect(plan.casillas).toHaveLength(14);
    expect(plan.listaCompra.totalIngredientes).toBeGreaterThan(0);
  });
});