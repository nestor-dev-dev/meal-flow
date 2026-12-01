export interface MedicionAlternativaInput {
  id: number;
  nombre: string;
  gramos: number | string;
}

export interface CasillaParaCompraInput {
  fecha: Date | string;
  racionesCocinar: number;
  receta: {
    id: number;
    raciones: number;
    ingredientes: {
      ingredienteId: number;
      cantidad: number | string;
      ingrediente: {
        id: number;
        name: string;
        subcategoria: {
          name: string;
          categoria: { id?: number; name: string };
        };
        medicionesAlternativas?: MedicionAlternativaInput[];
      };
    }[];
  } | null;
}

export interface UnidadSugeridaCompra {
  nombre: string;
  cantidad: number;
}

export interface ItemListaCompra {
  ingredienteId: number;
  nombre: string;
  categoria: string;
  subcategoria: string;
  gramosNecesarios: number;
  gramosExtra: number;
  gramosEnCasa: number;
  gramos: number; // gramos restantes por comprar = max(0, gramosNecesarios + gramosExtra - gramosEnCasa)
  textoMostrado: string;
  unidadSugerida: UnidadSugeridaCompra | null;
  fechaPrimerCocinado: string | null;
  comprado: boolean;
}

export interface ListaCompraGenerada {
  generadaEn: string;
  totalIngredientes: number;
  items: ItemListaCompra[];
}

const PATRON_LIQUIDO = /mililitro|\(ml\)/i;
const PATRON_CONTABLE_ENTERO =
  /^(?:\d+(?:[.,]\d+)?\s+)?(unidad|pieza|diente|cabeza|lata|bote|paquete|sobre|rebanada|filete|rama|huevo|brick|tarrina|yogur|manzana|pl[aá]tano|tomate|cebolla|patata)/i;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function toIsoDay(input: Date | string): string {
  return input instanceof Date
    ? input.toISOString().slice(0, 10)
    : input.slice(0, 10);
}

/**
 * Formatea una cantidad en gramos a formato de supermercado:
 * - Líquidos (si tienen 'Mililitro (ml)'): ml o L.
 * - Sólidos: mg (< 1 g), g (< 1000 g) o kg (>= 1000 g).
 * - Si tiene unidad contable entera: añade sugerencia redondeada hacia arriba (~N uds).
 */
export function formatearCantidadCompra(
  gramosAComprar: number,
  mediciones: MedicionAlternativaInput[] = [],
): { textoMostrado: string; unidadSugerida: UnidadSugeridaCompra | null } {
  const gramos = Math.max(0, round2(gramosAComprar));

  const medicionMl = mediciones.find((m) => PATRON_LIQUIDO.test(m.nombre));
  let textoBase: string;

  if (medicionMl && Number(medicionMl.gramos) > 0) {
    const ml = gramos / Number(medicionMl.gramos);
    if (ml >= 1000) {
      textoBase = `${round2(ml / 1000)} L`;
    } else if (ml > 0 && ml < 10) {
      textoBase = `${round2(ml)} ml`;
    } else {
      textoBase = `${Math.round(ml)} ml`;
    }
  } else if (gramos > 0 && gramos < 1) {
    textoBase = `${Math.round(gramos * 1000)} mg`;
  } else if (gramos >= 1000) {
    textoBase = `${round2(gramos / 1000)} kg`;
  } else {
    textoBase = `${gramos} g`;
  }

  // Unidad contable entera (ordenada por menor id = unidad más habitual)
  const contables = [...mediciones]
    .sort((a, b) => a.id - b.id)
    .find(
      (m) =>
        !PATRON_LIQUIDO.test(m.nombre) &&
        PATRON_CONTABLE_ENTERO.test(m.nombre.trim()) &&
        Number(m.gramos) > 0,
    );

  if (contables && gramos > 0) {
    const cantidad = Math.ceil(gramos / Number(contables.gramos));
    const etiqueta = cantidad === 1 ? 'ud' : 'uds';
    return {
      textoMostrado: `${textoBase} (~${cantidad} ${etiqueta})`,
      unidadSugerida: { nombre: contables.nombre, cantidad },
    };
  }

  return { textoMostrado: textoBase, unidadSugerida: null };
}

/**
 * Construye la lista de la compra inteligente con auto-escalado, fechaPrimerCocinado
 * y merge con la lista previa para conservar `comprado`, `gramosExtra` y `gramosEnCasa`.
 */
export function construirListaCompra(
  casillas: CasillaParaCompraInput[],
  listaPrevia?: ListaCompraGenerada | null,
): ListaCompraGenerada {
  const previosPorId = new Map<number, ItemListaCompra>();
  if (listaPrevia?.items) {
    for (const item of listaPrevia.items) {
      previosPorId.set(item.ingredienteId, item);
    }
  }

  const acumulador = new Map<
    number,
    {
      ingredienteId: number;
      nombre: string;
      categoria: string;
      subcategoria: string;
      gramosNecesarios: number;
      fechaPrimerCocinado: string | null;
      mediciones: MedicionAlternativaInput[];
    }
  >();

  for (const casilla of casillas) {
    if (
      casilla.racionesCocinar <= 0 ||
      !casilla.receta ||
      casilla.receta.raciones <= 0
    ) {
      continue;
    }

    const factor = casilla.racionesCocinar / casilla.receta.raciones;
    const fechaDia = casilla.fecha ? toIsoDay(casilla.fecha) : null;

    for (const item of casilla.receta.ingredientes) {
      const gramosSuma = Number(item.cantidad) * factor;
      const existente = acumulador.get(item.ingredienteId);

      if (existente) {
        existente.gramosNecesarios = round2(
          existente.gramosNecesarios + gramosSuma,
        );
        if (
          fechaDia &&
          (!existente.fechaPrimerCocinado ||
            fechaDia < existente.fechaPrimerCocinado)
        ) {
          existente.fechaPrimerCocinado = fechaDia;
        }
      } else {
        acumulador.set(item.ingredienteId, {
          ingredienteId: item.ingredienteId,
          nombre: item.ingrediente.name,
          categoria: item.ingrediente.subcategoria.categoria.name,
          subcategoria: item.ingrediente.subcategoria.name,
          gramosNecesarios: round2(gramosSuma),
          fechaPrimerCocinado: fechaDia,
          mediciones: item.ingrediente.medicionesAlternativas ?? [],
        });
      }
    }
  }

  const items: ItemListaCompra[] = Array.from(acumulador.values())
    .sort(
      (a, b) =>
        a.categoria.localeCompare(b.categoria) ||
        a.nombre.localeCompare(b.nombre),
    )
    .map((acc) => {
      const previo = previosPorId.get(acc.ingredienteId);
      const gramosExtra = round2(Math.max(0, previo?.gramosExtra ?? 0));
      let gramosEnCasa = previo?.gramosEnCasa ?? 0;
      let comprado = previo?.comprado ?? false;

      // Si el ítem ya estaba comprado pero tras un reroll sube el total requerido,
      // movemos lo ya comprado a gramosEnCasa para pedir solo la diferencia extra
      const totalPrevioRequerido = round2(
        (previo?.gramosNecesarios ?? previo?.gramos ?? 0) +
          (previo?.gramosExtra ?? 0),
      );
      const totalNuevoRequerido = round2(acc.gramosNecesarios + gramosExtra);

      if (comprado && totalNuevoRequerido > totalPrevioRequerido) {
        gramosEnCasa = Math.max(gramosEnCasa, totalPrevioRequerido);
        comprado = false;
      }

      const gramosRestantes = round2(
        Math.max(0, totalNuevoRequerido - gramosEnCasa),
      );
      const { textoMostrado, unidadSugerida } = formatearCantidadCompra(
        gramosRestantes,
        acc.mediciones,
      );

      return {
        ingredienteId: acc.ingredienteId,
        nombre: acc.nombre,
        categoria: acc.categoria,
        subcategoria: acc.subcategoria,
        gramosNecesarios: acc.gramosNecesarios,
        gramosExtra,
        gramosEnCasa: round2(gramosEnCasa),
        gramos: gramosRestantes,
        textoMostrado,
        unidadSugerida,
        fechaPrimerCocinado: acc.fechaPrimerCocinado,
        comprado,
      };
    });

  return {
    generadaEn: new Date().toISOString(),
    totalIngredientes: items.length,
    items,
  };
}