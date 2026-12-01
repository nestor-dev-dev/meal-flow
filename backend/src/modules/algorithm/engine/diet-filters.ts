import { Dieta, Prisma } from '../../../generated/prisma/client.js';

/**
 * Construye el filtro Prisma de exclusión para dietas estrictas (VEGANA / VEGETARIANA)
 * comprobando tanto la subcategoría principal como las trazas secundarias.
 *
 * Taxonomía BEDCA:
 * - Cat 1: Carnes y derivados
 * - Cat 2: Pescados y mariscos
 * - Cat 3: Huevos y lácteos (exceptuando alternativas vegetales)
 */
export function buildStrictDietExcludeWhere(
  dietas: Dieta[] = [],
): Prisma.RecetaWhereInput[] {
  const filtros: Prisma.RecetaWhereInput[] = [];
  const esVegana = dietas.includes(Dieta.VEGANA);
  const esVegetariana = esVegana || dietas.includes(Dieta.VEGETARIANA);

  if (esVegetariana) {
    const categoriasAnimales = [1, 2];
    filtros.push({
      ingredientes: {
        none: {
          ingrediente: {
            OR: [
              { subcategoria: { categoryId: { in: categoriasAnimales } } },
              {
                subcategoriasSecundarias: {
                  some: {
                    subcategoria: { categoryId: { in: categoriasAnimales } },
                  },
                },
              },
            ],
          },
        },
      },
    });
  }

  if (esVegana) {
    filtros.push({
      ingredientes: {
        none: {
          ingrediente: {
            OR: [
              {
                subcategoria: {
                  categoryId: 3,
                  NOT: { name: { contains: 'vegetal', mode: 'insensitive' } },
                },
              },
              {
                subcategoriasSecundarias: {
                  some: {
                    subcategoria: {
                      categoryId: 3,
                      NOT: {
                        name: { contains: 'vegetal', mode: 'insensitive' },
                      },
                    },
                  },
                },
              },
            ],
          },
        },
      },
    });
  }

  return filtros;
}