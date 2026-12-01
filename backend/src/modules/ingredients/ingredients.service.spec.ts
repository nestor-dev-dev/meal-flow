import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../prisma/prisma.service.js';
import { IngredientsService } from './ingredients.service.js';

describe('IngredientsService', () => {
  let service: IngredientsService;
  let prisma: {
    categoria: {
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    subCategoria: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    ingrediente: {
      count: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    ingredienteSubcategoriaSecundaria: {
      upsert: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
      createMany: ReturnType<typeof vi.fn>;
    };
    medicionAlternativa: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    solicitudIngrediente: {
      findFirst: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      categoria: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      subCategoria: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      ingrediente: {
        count: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      ingredienteSubcategoriaSecundaria: {
        upsert: vi.fn(),
        findUnique: vi.fn(),
        delete: vi.fn(),
        deleteMany: vi.fn(),
        createMany: vi.fn(),
      },
      medicionAlternativa: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      solicitudIngrediente: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      $transaction: vi.fn(),
    };

    service = new IngredientsService(prisma as unknown as PrismaService);
  });

  describe('Categorías y Subcategorías', () => {
    it('createCategory lanza 409 si ya existe una con el mismo nombre', async () => {
      prisma.categoria.findFirst.mockResolvedValue({ id: 1 });
      await expect(
        service.createCategory({ name: 'Carnes' }),
      ).rejects.toThrow(ConflictException);
    });

    it('removeCategory lanza 409 si alguna subcategoría tiene ingredientes primarios o secundarios', async () => {
      prisma.categoria.findUnique.mockResolvedValue({
        id: 1,
        subcategorias: [
          { id: 10, _count: { ingredientes: 0, ingredientesSecundaria: 2 } },
        ],
      });

      await expect(service.removeCategory(1)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.categoria.delete).not.toHaveBeenCalled();
    });

    it('createSubcategory lanza 404 si la categoría padre no existe', async () => {
      prisma.categoria.findUnique.mockResolvedValue(null);
      await expect(
        service.createSubcategory({ categoryId: 999, name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('removeSubcategory lanza 409 si tiene ingredientes asociados', async () => {
      prisma.subCategoria.findUnique.mockResolvedValue({
        id: 5,
        _count: { ingredientes: 1, ingredientesSecundaria: 0 },
      });

      await expect(service.removeSubcategory(5)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('Ingredientes CRUD y búsqueda', () => {
    it('search aplica filtros combinados (primaria y secundaria) y calcula totalPages', async () => {
      prisma.$transaction.mockResolvedValue([25, [{ id: 2297, name: 'Pollo' }]]);

      const res = await service.search({
        q: 'pollo',
        categoryId: 1,
        subcategoryId: 2,
        nutriscore: 'A',
        page: 2,
        limit: 10,
      });

      expect(res.total).toBe(25);
      expect(res.totalPages).toBe(3);
      expect(prisma.ingrediente.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 10, take: 10 }),
      );
    });

    it('create elimina duplicados en secondarySubcategoryIds y excluye la subcategoría principal', async () => {
      prisma.ingrediente.findFirst.mockResolvedValue(null);
      prisma.ingrediente.create.mockResolvedValue({ id: 3000 });

      await service.create({
        name: '  Demo  ',
        nutriscoreAprox: 'A',
        subcategoryId: 100,
        secondarySubcategoryIds: [100, 101, 101, 102],
      });

      const arg = prisma.ingrediente.create.mock.calls[0][0];
      expect(arg.data.name).toBe('Demo');
      expect(arg.data.subcategoriasSecundarias.create).toEqual([
        { subcategoryId: 101 },
        { subcategoryId: 102 },
      ]);
    });

    it('create lanza 409 si el nombre ya existe (case-insensitive)', async () => {
      prisma.ingrediente.findFirst.mockResolvedValue({ id: 2660 });

      await expect(
        service.create({
          name: 'arroz',
          nutriscoreAprox: 'A',
          subcategoryId: 10,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('update reemplaza subcategorías secundarias en transacción excluyendo la principal', async () => {
      prisma.ingrediente.findUnique.mockResolvedValue({
        id: 3000,
        subcategoryId: 100,
      });
      prisma.$transaction.mockImplementation(async (cb) => cb(prisma));
      prisma.ingrediente.update.mockResolvedValue({ id: 3000 });

      await service.update(3000, {
        subcategoryId: 101,
        secondarySubcategoryIds: [101, 102, 102],
      });

      expect(
        prisma.ingredienteSubcategoriaSecundaria.deleteMany,
      ).toHaveBeenCalledWith({ where: { ingredientId: 3000 } });
      expect(
        prisma.ingredienteSubcategoriaSecundaria.createMany,
      ).toHaveBeenCalledWith({
        data: [{ ingredientId: 3000, subcategoryId: 102 }],
      });
    });

    it('update limpia la nueva subcategoría principal de secundarias si no se envía secondarySubcategoryIds', async () => {
      prisma.ingrediente.findUnique.mockResolvedValue({
        id: 3000,
        subcategoryId: 100,
      });
      prisma.$transaction.mockImplementation(async (cb) => cb(prisma));
      prisma.ingrediente.update.mockResolvedValue({ id: 3000 });

      await service.update(3000, { subcategoryId: 101 });

      expect(
        prisma.ingredienteSubcategoriaSecundaria.deleteMany,
      ).toHaveBeenCalledWith({
        where: { ingredientId: 3000, subcategoryId: 101 },
      });
    });

    it('findOne y remove lanzan 404 si el ingrediente no existe', async () => {
      prisma.ingrediente.findUnique.mockResolvedValue(null);
      await expect(service.findOne(9999)).rejects.toThrow(NotFoundException);
      await expect(service.remove(9999)).rejects.toThrow(NotFoundException);
    });

    it('remove lanza 409 si el ingrediente está en uso en recetas, alergias o afinidades', async () => {
      prisma.ingrediente.findUnique.mockResolvedValue({
        id: 2297,
        _count: {
          recetas: 2,
          usuariosNoPuedenTomar: 0,
          algoritmoUsuarios: 0,
        },
      });

      await expect(service.remove(2297)).rejects.toThrow(ConflictException);
      expect(prisma.ingrediente.delete).not.toHaveBeenCalled();
    });
  });

  describe('Subcategorías secundarias y Mediciones', () => {
    it('addSecondarySubcategory lanza 400 si coincide con la subcategoría principal', async () => {
      prisma.ingrediente.findUnique.mockResolvedValue({
        id: 3000,
        name: 'Demo',
        subcategoryId: 100,
      });

      await expect(service.addSecondarySubcategory(3000, 100)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('addMedicion lanza 409 si ya existe una medición con el mismo nombre', async () => {
      prisma.ingrediente.findUnique.mockResolvedValue({ id: 3000 });
      prisma.medicionAlternativa.findUnique.mockResolvedValue({ id: 1000 });

      await expect(
        service.addMedicion(3000, { nombre: '1 taza', gramos: 200 }),
      ).rejects.toThrow(ConflictException);
    });

    it('removeMedicion lanza 404 si la medición no pertenece al ingrediente', async () => {
      prisma.medicionAlternativa.findFirst.mockResolvedValue(null);
      await expect(service.removeMedicion(3000, 999)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('Solicitudes', () => {
    it('lanza 409 si el ingrediente solicitado ya existe en el catálogo BEDCA', async () => {
      prisma.ingrediente.findFirst.mockResolvedValue({
        id: 2297,
        name: 'Pollo, pechuga, plancha',
      });

      await expect(
        service.createSolicitud({ nombre: 'pollo, pechuga, plancha' }),
      ).rejects.toThrow(ConflictException);
    });

    it('incrementa vecesSolicitado si ya había una solicitud previa', async () => {
      prisma.ingrediente.findFirst.mockResolvedValue(null);
      prisma.solicitudIngrediente.findFirst.mockResolvedValue({
        id: 1,
        nombre: 'Bebida de avena',
        vecesSolicitado: 1,
      });
      prisma.solicitudIngrediente.update.mockResolvedValue({
        id: 1,
        vecesSolicitado: 2,
      });

      const res = await service.createSolicitud({ nombre: 'BEBIDA DE AVENA' });
      expect(res.vecesSolicitado).toBe(2);
      expect(prisma.solicitudIngrediente.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { vecesSolicitado: { increment: 1 } },
      });
    });
  });
});