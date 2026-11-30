import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreateIngredientDto } from './dto/create-ingredient.dto.js';
import { CreateSolicitudDto } from './dto/create-solicitud.dto.js';
import { SearchIngredientsDto } from './dto/search-ingredients.dto.js';
import { UpdateIngredientDto } from './dto/update-ingredient.dto.js';

@Injectable()
export class IngredientsService {
  constructor(private readonly prisma: PrismaService) {}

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
    return this.prisma.ingrediente.create({
      data: {
        ...dto,
        name: dto.name.trim(),
      },
    });
  }

  async update(id: number, dto: UpdateIngredientDto) {
    return this.prisma.ingrediente.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.name !== undefined && { name: dto.name.trim() }),
      },
    });
  }

  async remove(id: number) {
    await this.prisma.ingrediente.delete({
      where: { id },
    });

    return { mensaje: `Ingrediente ${id} eliminado correctamente.` };
  }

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
    await this.prisma.solicitudIngrediente.delete({
      where: { id },
    });

    return { mensaje: `Solicitud ${id} eliminada correctamente.` };
  }
}