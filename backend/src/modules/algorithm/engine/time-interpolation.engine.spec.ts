import { describe, expect, it } from 'vitest';
import {
  calcularTiempoInterpolado,
  procesarVotoTiempo,
} from './time-interpolation.engine.js';

describe('time-interpolation.engine (Algoritmo 7)', () => {
  it('interpola linealmente entre T1 y T2 y soporta T1 === T2 sin fallar', () => {
    expect(
      calcularTiempoInterpolado(
        { raciones: 2, tiempoMedio: 20, tiempoDobleMedio: 30 },
        3,
      ),
    ).toBe(25);

    // T1 === T2 (ej. receta de horno)
    expect(
      calcularTiempoInterpolado(
        { raciones: 10, tiempoMedio: 15, tiempoDobleMedio: 15 },
        20,
      ),
    ).toBe(15);
  });

  it('aplica estimación segura (+35% al duplicar) si T2 es 0 y devuelve 0 en recetas sin cocinado', () => {
    expect(
      calcularTiempoInterpolado(
        { raciones: 2, tiempoMedio: 20, tiempoDobleMedio: 0 },
        4,
      ),
    ).toBe(27);

    expect(
      calcularTiempoInterpolado(
        { raciones: 1, tiempoMedio: 0, tiempoDobleMedio: 0 },
        4,
      ),
    ).toBe(0);
  });

  it('clasifica tramo SIMPLE vs DOBLE y aplica clamping anti-trolls [0.3x, 3.0x]', () => {
    const votoNormal = procesarVotoTiempo(
      { raciones: 2, tiempoMedio: 20, tiempoDobleMedio: 30 },
      2,
      24,
    );
    expect(votoNormal.tramo).toBe('SIMPLE');
    expect(votoNormal.tiempoAceptado).toBe(24);
    expect(votoNormal.fueRecortadoPorAntiTroll).toBe(false);

    const votoTroll = procesarVotoTiempo(
      { raciones: 2, tiempoMedio: 20, tiempoDobleMedio: 30 },
      4, // > 1.5 * 2 -> DOBLE
      500, // absurdo frente a 30 min -> se recorta a 30 * 3 = 90
    );
    expect(votoTroll.tramo).toBe('DOBLE');
    expect(votoTroll.tiempoAceptado).toBe(90);
    expect(votoTroll.fueRecortadoPorAntiTroll).toBe(true);
  });

  it('ancla el primer voto del tramo DOBLE (T2=0) a T1*1.35 para bloquear trolls', () => {
    const primerVotoDobleTroll = procesarVotoTiempo(
      { raciones: 2, tiempoMedio: 20, tiempoDobleMedio: 0 },
      4,
      600, // referencia implícita = round(20 * 1.35) = 27 -> tope 3x = 81
    );

    expect(primerVotoDobleTroll.tramo).toBe('DOBLE');
    expect(primerVotoDobleTroll.tiempoAceptado).toBe(81);
    expect(primerVotoDobleTroll.fueRecortadoPorAntiTroll).toBe(true);
  });
});