import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  CreateCategoryDto,
  CreateSubcategoryDto,
  UpdateCategoryDto,
  UpdateSubcategoryDto,
} from './dto/category.dto.js';
import { CreateIngredientDto } from './dto/create-ingredient.dto.js';
import { CreateSolicitudDto } from './dto/create-solicitud.dto.js';
import { CreateMedicionDto, UpdateMedicionDto } from './dto/medicion.dto.js';
import { SearchIngredientsDto } from './dto/search-ingredients.dto.js';
import { UpdateIngredientDto } from './dto/update-ingredient.dto.js';

@Injectable()
export class IngredientsService {
  constructor(private readonly prisma: PrismaService) {}

  // ============================================================================
  // CATEGORÍAS Y SUBCATEGORÍAS
  // ============================================================================

  async getCategories() {
    return this.prisma.categoria.findMany({
      orderBy: { id: 'asc' },
      include: {
        subcategorias: {
          orderBy: { id: 'asc' },
          select: {
            id: true,
            name: true,
            examples: true,
          },
        },
      },
    });
  }

  async createCategory(dto: CreateCategoryDto) {
    const nombreLimpio = dto.name.trim();
    const existente = await this.prisma.categoria.findFirst({
      where: { name: { equals: nombreLimpio, mode: 'insensitive' } },
      select: { id: true },
    });

    if (existente) {
      throw new ConflictException(`La categoría "${nombreLimpio}" ya existe.`);
    }

    return this.prisma.categoria.create({
      data: {
        name: nombreLimpio,
        examples: dto.examples?.trim(),
      },
    });
  }

  async updateCategory(id: number, dto: UpdateCategoryDto) {
    const categoria = await this.prisma.categoria.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!categoria) {
      throw new NotFoundException(`Categoría con ID ${id} no encontrada.`);
    }

    const nombreLimpio = dto.name?.trim();
    if (nombreLimpio !== undefined) {
      const duplicada = await this.prisma.categoria.findFirst({
        where: {
          name: { equals: nombreLimpio, mode: 'insensitive' },
          id: { not: id },
        },
        select: { id: true },
      });

      if (duplicada) {
        throw new ConflictException(
          `Ya existe otra categoría llamada "${nombreLimpio}".`,
        );
      }
    }

    return this.prisma.categoria.update({
      where: { id },
      data: {
        ...(nombreLimpio !== undefined && { name: nombreLimpio }),
        ...(dto.examples !== undefined && { examples: dto.examples.trim() }),
      },
    });
  }

  async removeCategory(id: number) {
    const categoria = await this.prisma.categoria.findUnique({
      where: { id },
      include: {
        subcategorias: {
          select: {
            id: true,
            _count: {
              select: { ingredientes: true, ingredientesSecundaria: true },
            },
          },
        },
      },
    });

    if (!categoria) {
      throw new NotFoundException(`Categoría con ID ${id} no encontrada.`);
    }

    const tieneIngredientes = categoria.subcategorias.some(
      (s) => s._count.ingredientes > 0 || s._count.ingredientesSecundaria > 0,
    );

    if (tieneIngredientes) {
      throw new ConflictException(
        'No se puede borrar la categoría porque alguna de sus subcategorías tiene ingredientes asociados.',
      );
    }

    await this.prisma.categoria.delete({ where: { id } });
    return { mensaje: `Categoría ${id} eliminada correctamente.` };
  }

  async createSubcategory(dto: CreateSubcategoryDto) {
    const categoria = await this.prisma.categoria.findUnique({
      where: { id: dto.categoryId },
      select: { id: true },
    });

    if (!categoria) {
      throw new NotFoundException(
        `Categoría padre con ID ${dto.categoryId} no encontrada.`,
      );
    }

    return this.prisma.subCategoria.create({
      data: {
        categoryId: dto.categoryId,
        name: dto.name.trim(),
        examples: dto.examples?.trim(),
      },
    });
  }

  async updateSubcategory(id: number, dto: UpdateSubcategoryDto) {
    const sub = await this.prisma.subCategoria.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!sub) {
      throw new NotFoundException(`Subcategoría con ID ${id} no encontrada.`);
    }

    if (dto.categoryId !== undefined) {
      const cat = await this.prisma.categoria.findUnique({
        where: { id: dto.categoryId },
        select: { id: true },
      });
      if (!cat) {
        throw new NotFoundException(
          `Categoría padre con ID ${dto.categoryId} no encontrada.`,
        );
      }
    }

    return this.prisma.subCategoria.update({
      where: { id },
      data: {
        ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.examples !== undefined && { examples: dto.examples.trim() }),
      },
    });
  }

  async removeSubcategory(id: number) {
    const sub = await this.prisma.subCategoria.findUnique({
      where: { id },
      include: {
        _count: {
          select: { ingredientes: true, ingredientesSecundaria: true },
        },
      },
    });

    if (!sub) {
      throw new NotFoundException(`Subcategoría con ID ${id} no encontrada.`);
    }

    if (sub._count.ingredientes > 0 || sub._count.ingredientesSecundaria > 0) {
      throw new ConflictException(
        'No se puede borrar la subcategoría porque hay ingredientes asociados a ella.',
      );
    }

    await this.prisma.subCategoria.delete({ where: { id } });
    return { mensaje: `Subcategoría ${id} eliminada correctamente.` };
  }

  // ============================================================================
  // INGREDIENTES (CATÁLOGO + CRUD ADMIN)
  // ============================================================================

  async search(query: SearchIngredientsDto) {
    const { q, categoryId, subcategoryId, nutriscore, page, limit } = query;
    const where: Prisma.IngredienteWhereInput = {};
    const andFilters: Prisma.IngredienteWhereInput[] = [];

    if (q?.trim()) {
      andFilters.push({
        name: { contains: q.trim(), mode: 'insensitive' },
      });
    }

    if (nutriscore) {
      andFilters.push({ nutriscoreAprox: nutriscore });
    }

    if (subcategoryId) {
      andFilters.push({
        OR: [
          { subcategoryId },
          { subcategoriasSecundarias: { some: { subcategoryId } } },
        ],
      });
    }

    if (categoryId) {
      andFilters.push({
        OR: [
          { subcategoria: { categoryId } },
          {
            subcategoriasSecundarias: {
              some: { subcategoria: { categoryId } },
            },
          },
        ],
      });
    }

    if (andFilters.length > 0) {
      where.AND = andFilters;
    }

    const skip = (page - 1) * limit;

    const [total, items] = await this.prisma.$transaction([
      this.prisma.ingrediente.count({ where }),
      this.prisma.ingrediente.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          nutriscoreAprox: true,
          energyKcal: true,
          proteinG: true,
          fatG: true,
          carbsG: true,
          subcategoryId: true,
          subcategoria: {
            select: {
              id: true,
              name: true,
              categoria: {
                select: { id: true, name: true },
              },
            },
          },
        },
      }),
    ]);

    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      items,
    };
  }

  async findOne(id: number) {
    const ingrediente = await this.prisma.ingrediente.findUnique({
      where: { id },
      include: {
        subcategoria: {
          include: {
            categoria: true,
          },
        },
        subcategoriasSecundarias: {
          select: {
            subcategoria: {
              select: { id: true, name: true, categoryId: true },
            },
          },
        },
        medicionesAlternativas: {
          orderBy: { nombre: 'asc' },
          select: { id: true, nombre: true, gramos: true },
        },
      },
    });

    if (!ingrediente) {
      throw new NotFoundException(`Ingrediente con ID ${id} no encontrado.`);
    }

    return ingrediente;
  }

  async create(dto: CreateIngredientDto) {
    const { secondarySubcategoryIds, ...data } = dto;
    const nombreLimpio = data.name.trim();

    const existente = await this.prisma.ingrediente.findFirst({
      where: { name: { equals: nombreLimpio, mode: 'insensitive' } },
      select: { id: true },
    });

    if (existente) {
      throw new ConflictException(
        `El ingrediente "${nombreLimpio}" ya existe en el catálogo.`,
      );
    }

    const secundariasUnicas = Array.from(
      new Set(
        (secondarySubcategoryIds ?? []).filter((id) => id !== dto.subcategoryId),
      ),
    );

    return this.prisma.ingrediente.create({
      data: {
        ...data,
        name: nombreLimpio,
        ...(secundariasUnicas.length > 0 && {
          subcategoriasSecundarias: {
            create: secundariasUnicas.map((subcategoryId) => ({
              subcategoryId,
            })),
          },
        }),
      },
      include: {
        subcategoriasSecundarias: {
          select: {
            subcategoria: { select: { id: true, name: true } },
          },
        },
      },
    });
  }

  async update(id: number, dto: UpdateIngredientDto) {
    const actual = await this.prisma.ingrediente.findUnique({
      where: { id },
      select: { id: true, subcategoryId: true },
    });

    if (!actual) {
      throw new NotFoundException(`Ingrediente con ID ${id} no encontrado.`);
    }

    const { secondarySubcategoryIds, ...data } = dto;
    const nombreLimpio = data.name?.trim();

    if (nombreLimpio !== undefined) {
      const duplicado = await this.prisma.ingrediente.findFirst({
        where: {
          name: { equals: nombreLimpio, mode: 'insensitive' },
          id: { not: id },
        },
        select: { id: true },
      });

      if (duplicado) {
        throw new ConflictException(
          `Ya existe otro ingrediente llamado "${nombreLimpio}".`,
        );
      }
    }

    const primarySubId = data.subcategoryId ?? actual.subcategoryId;

    return this.prisma.$transaction(async (tx) => {
      if (secondarySubcategoryIds !== undefined) {
        const secundariasUnicas = Array.from(
          new Set(
            secondarySubcategoryIds.filter((subId) => subId !== primarySubId),
          ),
        );

        await tx.ingredienteSubcategoriaSecundaria.deleteMany({
          where: { ingredientId: id },
        });

        if (secundariasUnicas.length > 0) {
          await tx.ingredienteSubcategoriaSecundaria.createMany({
            data: secundariasUnicas.map((subcategoryId) => ({
              ingredientId: id,
              subcategoryId,
            })),
          });
        }
      } else if (
        data.subcategoryId !== undefined &&
        data.subcategoryId !== actual.subcategoryId
      ) {
        // Evita que la nueva subcategoría principal quede también como secundaria
        await tx.ingredienteSubcategoriaSecundaria.deleteMany({
          where: { ingredientId: id, subcategoryId: primarySubId },
        });
      }

      return tx.ingrediente.update({
        where: { id },
        data: {
          ...data,
          ...(nombreLimpio !== undefined && { name: nombreLimpio }),
        },
        include: {
          subcategoriasSecundarias: {
            select: {
              subcategoria: { select: { id: true, name: true } },
            },
          },
        },
      });
    });
  }

  async remove(id: number) {
    const ingrediente = await this.prisma.ingrediente.findUnique({
      where: { id },
      select: {
        id: true,
        _count: {
          select: {
            recetas: true,
            usuariosNoPuedenTomar: true,
            algoritmoUsuarios: true,
          },
        },
      },
    });

    if (!ingrediente) {
      throw new NotFoundException(`Ingrediente con ID ${id} no encontrado.`);
    }

    const { recetas, usuariosNoPuedenTomar, algoritmoUsuarios } =
      ingrediente._count;
    if (recetas > 0 || usuariosNoPuedenTomar > 0 || algoritmoUsuarios > 0) {
      throw new ConflictException(
        'No se puede eliminar el ingrediente porque está en uso en recetas, alergias o preferencias de usuarios.',
      );
    }

    await this.prisma.ingrediente.delete({
      where: { id },
    });

    return { mensaje: `Ingrediente ${id} eliminado correctamente.` };
  }

  // ============================================================================
  // SUBCATEGORÍAS SECUNDARIAS DE UN INGREDIENTE
  // ============================================================================

  async addSecondarySubcategory(ingredientId: number, subcategoryId: number) {
    const ingrediente = await this.prisma.ingrediente.findUnique({
      where: { id: ingredientId },
      select: { id: true, name: true, subcategoryId: true },
    });

    if (!ingrediente) {
      throw new NotFoundException(
        `Ingrediente con ID ${ingredientId} no encontrado.`,
      );
    }

    if (ingrediente.subcategoryId === subcategoryId) {
      throw new BadRequestException(
        'Esa subcategoría ya es la subcategoría principal del ingrediente.',
      );
    }

    const subcategoria = await this.prisma.subCategoria.findUnique({
      where: { id: subcategoryId },
      select: { id: true, name: true },
    });

    if (!subcategoria) {
      throw new NotFoundException(
        `Subcategoría con ID ${subcategoryId} no encontrada.`,
      );
    }

    await this.prisma.ingredienteSubcategoriaSecundaria.upsert({
      where: {
        subcategoryId_ingredientId: { subcategoryId, ingredientId },
      },
      create: { ingredientId, subcategoryId },
      update: {},
    });

    return {
      mensaje: `Subcategoría secundaria "${subcategoria.name}" asignada a "${ingrediente.name}".`,
      ingredientId,
      subcategoria,
    };
  }

  async removeSecondarySubcategory(
    ingredientId: number,
    subcategoryId: number,
  ) {
    const relacion =
      await this.prisma.ingredienteSubcategoriaSecundaria.findUnique({
        where: {
          subcategoryId_ingredientId: { subcategoryId, ingredientId },
        },
      });

    if (!relacion) {
      throw new NotFoundException(
        `El ingrediente ${ingredientId} no tiene asignada la subcategoría secundaria ${subcategoryId}.`,
      );
    }

    await this.prisma.ingredienteSubcategoriaSecundaria.delete({
      where: {
        subcategoryId_ingredientId: { subcategoryId, ingredientId },
      },
    });

    return {
      mensaje: `Subcategoría secundaria ${subcategoryId} desvinculada del ingrediente ${ingredientId}.`,
    };
  }

  // ============================================================================
  // MEDICIONES ALTERNATIVAS DE UN INGREDIENTE
  // ============================================================================

  async addMedicion(ingredientId: number, dto: CreateMedicionDto) {
    const ingrediente = await this.prisma.ingrediente.findUnique({
      where: { id: ingredientId },
      select: { id: true },
    });

    if (!ingrediente) {
      throw new NotFoundException(
        `Ingrediente con ID ${ingredientId} no encontrado.`,
      );
    }

    const nombreLimpio = dto.nombre.trim();
    const existente = await this.prisma.medicionAlternativa.findUnique({
      where: {
        ingredientId_nombre: { ingredientId, nombre: nombreLimpio },
      },
      select: { id: true },
    });

    if (existente) {
      throw new ConflictException(
        `Ya existe la medición "${nombreLimpio}" para este ingrediente.`,
      );
    }

    return this.prisma.medicionAlternativa.create({
      data: {
        ingredientId,
        nombre: nombreLimpio,
        gramos: dto.gramos,
      },
    });
  }

  async updateMedicion(
    ingredientId: number,
    medicionId: number,
    dto: UpdateMedicionDto,
  ) {
    const medicion = await this.prisma.medicionAlternativa.findFirst({
      where: { id: medicionId, ingredientId },
    });

    if (!medicion) {
      throw new NotFoundException(
        `Medición ${medicionId} no encontrada para el ingrediente ${ingredientId}.`,
      );
    }

    return this.prisma.medicionAlternativa.update({
      where: { id: medicionId },
      data: {
        ...(dto.nombre !== undefined && { nombre: dto.nombre.trim() }),
        ...(dto.gramos !== undefined && { gramos: dto.gramos }),
      },
    });
  }

  async removeMedicion(ingredientId: number, medicionId: number) {
    const medicion = await this.prisma.medicionAlternativa.findFirst({
      where: { id: medicionId, ingredientId },
    });

    if (!medicion) {
      throw new NotFoundException(
        `Medición ${medicionId} no encontrada para el ingrediente ${ingredientId}.`,
      );
    }

    await this.prisma.medicionAlternativa.delete({
      where: { id: medicionId },
    });

    return { mensaje: `Medición ${medicionId} eliminada correctamente.` };
  }

  // ============================================================================
  // SOLICITUDES DE NUEVOS INGREDIENTES
  // ============================================================================

  async createSolicitud(dto: CreateSolicitudDto) {
    const nombreLimpio = dto.nombre.trim();

    const yaExisteEnCatalogo = await this.prisma.ingrediente.findFirst({
      where: { name: { equals: nombreLimpio, mode: 'insensitive' } },
      select: { id: true, name: true },
    });

    if (yaExisteEnCatalogo) {
      throw new ConflictException(
        `El ingrediente "${yaExisteEnCatalogo.name}" ya existe en el catálogo (ID ${yaExisteEnCatalogo.id}).`,
      );
    }

    const solicitudExistente = await this.prisma.solicitudIngrediente.findFirst(
      {
        where: { nombre: { equals: nombreLimpio, mode: 'insensitive' } },
      },
    );

    if (solicitudExistente) {
      return this.prisma.solicitudIngrediente.update({
        where: { id: solicitudExistente.id },
        data: { vecesSolicitado: { increment: 1 } },
      });
    }

    return this.prisma.solicitudIngrediente.create({
      data: { nombre: nombreLimpio },
    });
  }

  async getSolicitudes() {
    return this.prisma.solicitudIngrediente.findMany({
      orderBy: [{ vecesSolicitado: 'desc' }, { fechaCreacion: 'asc' }],
    });
  }

  async removeSolicitud(id: number) {
    const existe = await this.prisma.solicitudIngrediente.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!existe) {
      throw new NotFoundException(`Solicitud ${id} no encontrada.`);
    }

    await this.prisma.solicitudIngrediente.delete({
      where: { id },
    });

    return { mensaje: `Solicitud ${id} eliminada correctamente.` };
  }
}