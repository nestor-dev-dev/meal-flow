import { describe, expect, it } from 'vitest';
import {
  calcularNuevaAfinidadIngrediente,
  calcularNuevaAfinidadReceta,
  calcularScoreFeed,
  pseudoRandomSeeded,
} from './affinity.engine.js';

describe('affinity.engine (Algoritmo 6)', () => {
  it('actualiza afinidad de receta (0..100), aplica delta en reseñas editadas y mantiene suelo en 5 para ingredientes', () => {
    expect(calcularNuevaAfinidadReceta(60, 'GUARDAR')).toBe(68);
    expect(calcularNuevaAfinidadReceta(60, 'REROLL')).toBe(50);
    expect(calcularNuevaAfinidadReceta(10, 'DISLIKE')).toBe(0);

    // Reseña inicial vs edición sin farmeo
    expect(calcularNuevaAfinidadReceta(60, 'RESENA', 5)).toBe(80);
    expect(calcularNuevaAfinidadReceta(80, 'RESENA', 5, 5)).toBe(80);
    expect(calcularNuevaAfinidadReceta(80, 'RESENA', 2, 5)).toBe(50);

    // Suelo en 5: evita cero absorbente en ingredientes
    expect(calcularNuevaAfinidadIngrediente(5, 'DISLIKE')).toBe(5);
    expect(calcularNuevaAfinidadIngrediente(5, 'REROLL')).toBe(5);
    expect(calcularNuevaAfinidadIngrediente(60, 'GUARDAR')).toBe(63);
  });

  it('produce aleatoriedad determinista con el mismo sessionSeed y premia creadores seguidos', () => {
    expect(pseudoRandomSeeded(42, 12345)).toBe(pseudoRandomSeeded(42, 12345));
    expect(pseudoRandomSeeded(42, 12345)).not.toBe(
      pseudoRandomSeeded(42, 99999),
    );

    const ahora = new Date('2026-12-01T00:00:00.000Z');
    const scoreSeguido = calcularScoreFeed({
      recetaId: 10,
      puntuacionReceta: 60,
      puntuacionesIngredientes: [60],
      esCreadorSeguido: true,
      notaMedia: 4.5,
      numGuardados: 10,
      fechaCreacion: ahora,
      sessionSeed: 12345,
      ahora,
    });
    const scoreNoSeguido = calcularScoreFeed({
      recetaId: 10,
      puntuacionReceta: 60,
      puntuacionesIngredientes: [60],
      esCreadorSeguido: false,
      notaMedia: 4.5,
      numGuardados: 10,
      fechaCreacion: ahora,
      sessionSeed: 12345,
      ahora,
    });

    expect(scoreSeguido).toBeGreaterThan(scoreNoSeguido);
  });
});