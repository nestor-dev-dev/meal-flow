import { describe, expect, it } from 'vitest';
import {
  construirListaCompra,
  formatearCantidadCompra,
} from './shopping-list.engine.js';

describe('shopping-list.engine (Algoritmo 5)', () => {
  it('auto-escala sólidos (mg / g / kg) y líquidos (ml / L) + redondea unidades con o sin prefijo numérico', () => {
    expect(formatearCantidadCompra(0.5).textoMostrado).toBe('500 mg');
    expect(formatearCantidadCompra(450).textoMostrado).toBe('450 g');
    expect(formatearCantidadCompra(1250).textoMostrado).toBe('1.25 kg');

    // Líquido (aceite de oliva: 0.915 g/ml)
    const aceite = formatearCantidadCompra(915, [
      { id: 1, nombre: 'Mililitro (ml)', gramos: 0.915 },
    ]);
    expect(aceite.textoMostrado).toBe('1 L');

    // Contable entero (huevos talla M = 52 g -> 265 g => ceil(5.09) = 6 uds)
    const huevos = formatearCantidadCompra(265, [
      { id: 10, nombre: 'Unidad talla M', gramos: 52 },
    ]);
    expect(huevos.textoMostrado).toBe('265 g (~6 uds)');
    expect(huevos.unidadSugerida).toEqual({
      nombre: 'Unidad talla M',
      cantidad: 6,
    });

    // Contable con prefijo numérico creado por admin ("1 unidad mediana")
    const tomate = formatearCantidadCompra(265, [
      { id: 11, nombre: '1 unidad mediana', gramos: 100 },
    ]);
    expect(tomate.textoMostrado).toBe('265 g (~3 uds)');
    expect(tomate.unidadSugerida).toEqual({
      nombre: '1 unidad mediana',
      cantidad: 3,
    });
  });

  it('conserva comprado, gramosEnCasa y gramosExtra en merge y solo pide la diferencia tras reroll', () => {
    const casillaBase = (gramosPollo: number, fecha: string) => [
      {
        fecha,
        racionesCocinar: 2,
        receta: {
          id: 1,
          raciones: 2,
          ingredientes: [
            {
              ingredienteId: 2297,
              cantidad: gramosPollo,
              ingrediente: {
                id: 2297,
                name: 'Pollo',
                subcategoria: {
                  name: 'Aves',
                  categoria: { name: 'Carnes y derivados' },
                },
                medicionesAlternativas: [],
              },
            },
          ],
        },
      },
    ];

    const lista1 = construirListaCompra(casillaBase(300, '2026-12-15'));
    lista1.items[0].comprado = true; // El usuario ya compró 300 g

    // Tras reroll, ahora necesita 500 g el día anterior (2026-12-14)
    const lista2 = construirListaCompra(casillaBase(500, '2026-12-14'), lista1);

    expect(lista2.items[0].comprado).toBe(false);
    expect(lista2.items[0].gramosEnCasa).toBe(300);
    expect(lista2.items[0].gramosNecesarios).toBe(500);
    expect(lista2.items[0].gramosExtra).toBe(0);
    expect(lista2.items[0].gramos).toBe(200);
    expect(lista2.items[0].textoMostrado).toBe('200 g');
    expect(lista2.items[0].fechaPrimerCocinado).toBe('2026-12-14');

    // Si añade 100 g extra y vuelve a recalcular, gramosExtra persiste sin perderse
    lista2.items[0].gramosExtra = 100;
    const lista3 = construirListaCompra(casillaBase(500, '2026-12-14'), lista2);
    expect(lista3.items[0].gramosExtra).toBe(100);
    expect(lista3.items[0].gramos).toBe(300); // 500 + 100 extra - 300 en casa
  });
});