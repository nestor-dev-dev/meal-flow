import { describe, expect, it } from 'vitest';
import {
  FrecuenciaCompra,
  NivelInteres,
  TipoComida,
  TipoPlato,
} from '../../../generated/prisma/client.js';
import { calcularObjetivosDiarios } from './biometrics.engine.js';
import {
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