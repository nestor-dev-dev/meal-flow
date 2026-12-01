import { describe, expect, it } from 'vitest';
import {
  Dieta,
  NivelActividad,
  ObjetivoCalorico,
  Sexo,
} from '../../../generated/prisma/client.js';
import {
  calcularObjetivosDiarios,
  validarDietasCompatibles,
} from './biometrics.engine.js';

describe('biometrics.engine (Algoritmo 1)', () => {
  const HOY = new Date('2026-11-30T00:00:00.000Z');

  it('devuelve perfil estándar de 2000 kcal si faltan datos biométricos o la fecha es inválida', () => {
    const res = calcularObjetivosDiarios({ dieta: [] }, HOY);
    expect(res.esPerfilEstandar).toBe(true);
    expect(res.kcalObjetivo).toBe(2000);
    expect(res.rangos.fibraG.min).toBe(25);
    expect(res.rangos.grasasSaturadasG.max).toBe(22);

    const resFechaInvalida = calcularObjetivosDiarios(
      {
        peso: 80,
        altura: 180,
        sexo: Sexo.HOMBRE,
        fechaNacimiento: 'fecha-invalida',
      },
      HOY,
    );
    expect(resFechaInvalida.esPerfilEstandar).toBe(true);
    expect(resFechaInvalida.kcalObjetivo).toBe(2000);
  });

  it('calcula Mifflin-St Jeor + TDEE + déficit saludable con suelo de 1200 kcal', () => {
    const res = calcularObjetivosDiarios(
      {
        peso: 80,
        altura: 180,
        fechaNacimiento: '2001-11-30', // 25 años exactos
        sexo: Sexo.HOMBRE,
        nivelActividad: NivelActividad.MODERADO,
        objetivoCalorico: ObjetivoCalorico.PERDER_PESO,
        ritmoVarianzaPeso: 0.5, // -550 kcal
      },
      HOY,
    );

    // TMB = 800 + 1125 - 125 + 5 = 1805; TDEE = 1805 * 1.55 = 2797.75; -550 = 2248
    expect(res.esPerfilEstandar).toBe(false);
    expect(res.kcalObjetivo).toBe(2248);
  });

  it('respeta el suelo clínico de 1200 kcal incluso con déficit extremo', () => {
    const res = calcularObjetivosDiarios(
      {
        peso: 45,
        altura: 150,
        fechaNacimiento: '1990-01-01',
        sexo: Sexo.MUJER,
        nivelActividad: NivelActividad.SEDENTARIO,
        objetivoCalorico: ObjetivoCalorico.PERDER_PESO,
        ritmoVarianzaPeso: 5.0, // se acota a 1.0 kg/sem (-1100 kcal)
      },
      HOY,
    );

    expect(res.kcalObjetivo).toBe(1200);
    expect(res.rangos.hierroMg.min).toBe(18);
  });

  it('aplica modificadores de dieta (KETO, BAJA_EN_GRASA, BAJA_EN_SODIO, VEGANA)', () => {
    const resKeto = calcularObjetivosDiarios(
      {
        dieta: [Dieta.KETO, Dieta.BAJA_EN_SODIO, Dieta.VEGANA],
      },
      HOY,
    );

    expect(resKeto.rangos.carbohidratosG.max).toBe(50);
    expect(resKeto.rangos.carbohidratosG.pesoPenalizacion).toBe(3.0);
    expect(resKeto.rangos.grasasSaturadasG.max).toBe(33);
    expect(resKeto.rangos.sodioMg.max).toBe(1500);
    expect(resKeto.dietasEstrictas).toEqual([Dieta.VEGANA]);

    const resBajaGrasa = calcularObjetivosDiarios(
      { dieta: [Dieta.BAJA_EN_GRASA] },
      HOY,
    );
    expect(resBajaGrasa.rangos.grasasSaturadasG.max).toBe(13);
    expect(resBajaGrasa.rangos.grasasSaturadasG.pesoPenalizacion).toBe(2.5);
  });

  it('detecta combinaciones de dietas contradictorias con validarDietasCompatibles', () => {
    expect(
      validarDietasCompatibles([Dieta.KETO, Dieta.BAJA_EN_GRASA]),
    ).toMatch(/incompatibles/i);
    expect(
      validarDietasCompatibles([Dieta.OMNIVORA, Dieta.VEGANA]),
    ).toMatch(/incompatible/i);
    expect(
      validarDietasCompatibles([Dieta.VEGETARIANA, Dieta.ALTA_PROTEINA]),
    ).toBeNull();
  });
});