import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Dificultad,
  TipoComida,
  TipoPlato,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RecipesService } from './recipes.service.js';

describe('RecipesService', () => {
  let service: RecipesService;
  let prisma: {
    ingrediente: { findMany: ReturnType<typeof vi.fn> };
    receta: {
      create: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
    recetaIngrediente: {
      findMany: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
      createMany: ReturnType<typeof vi.fn>;
    };
    leGusta: {
      findUnique: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    resena: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      aggregate: ReturnType<typeof vi.fn>;
    };
    algoritmoReceta: {
      findUnique: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
    };
    algoritmoIngrediente: {
      findMany: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      ingrediente: { findMany: vi.fn() },
      receta: {
        create: vi.fn(),
        count: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      recetaIngrediente: {
        findMany: vi.fn().mockResolvedValue([]),
        deleteMany: vi.fn(),
        createMany: vi.fn(),
      },
      leGusta: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        delete: vi.fn(),
      },
      resena: {
        findMany: vi.fn(),
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn(),
        delete: vi.fn(),
        aggregate: vi.fn(),
      },
      algoritmoReceta: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
      },
      algoritmoIngrediente: {
        findMany: vi.fn().mockResolvedValue([]),
        upsert: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn(),
    };

    service = new RecipesService(prisma as unknown as PrismaService);
  });

  describe('create y cálculo nutricional', () => {
    it('calcula macros por ración, fusiona ingredientes repetidos, tolera NULL y pondera puntuacionSalud', async () => {
      prisma.ingrediente.findMany.mockResolvedValue([
        {
          id: 1,
          nutriscoreAprox: 'A',
          energyKcal: '150',
          proteinG: '20',
          carbsG: '0',
          fatG: '5',
          sugarG: null,
          fiberG: '0',
          saturatedFatG: '1',
          sodiumMg: '50',
          ironMg: '1',
        },
        {
          id: 2,
          nutriscoreAprox: 'E',
          energyKcal: '800',
          proteinG: '0',
          carbsG: '0',
          fatG: '100',
          sugarG: '0',
          fiberG: '0',
          saturatedFatG: '14',
          sodiumMg: '0',
          ironMg: '0',
        },
      ]);
      prisma.receta.create.mockImplementation(async ({ data }) => data);

      const res = await service.create(2, {
        nombre: 'Pollo al aceite',
        pasos: ['Cocinar todo'],
        dificultad: Dificultad.FACIL,
        raciones: 2,
        tiempoEstimado: 20,
        tipoPlato: TipoPlato.PLATO_PRINCIPAL,
        tipoComida: [TipoComida.COMIDA],
        ingredientes: [
          { ingredienteId: 1, cantidad: 150 },
          { ingredienteId: 1, cantidad: 150 },
          { ingredienteId: 2, cantidad: 100 },
        ],
      });

      expect(res.calorias).toBe(625);
      expect(res.proteinas).toBe(30);
      expect(res.grasas).toBe(57.5);
      expect(res.azucares).toBe(0);
      expect(res.grasasSaturadas).toBe(8.5);
      expect(res.sodio).toBe(75);
      expect(res.hierro).toBe(1.5);
      expect(res.puntuacionSalud).toBe(79);
      expect(res.tiempoMedio).toBe(20);
      const createArg = prisma.receta.create.mock.calls[0][0];
      expect(createArg.data.ingredientes.create).toEqual([
        { ingredienteId: 1, cantidad: 300 },
        { ingredienteId: 2, cantidad: 100 },
      ]);
    });

    it('lanza 400 si algún ingrediente no existe en la tabla ingredients', async () => {
      prisma.ingrediente.findMany.mockResolvedValue([{ id: 1 }]);

      await expect(
        service.create(2, {
          nombre: 'Inválida',
          pasos: ['Paso 1'],
          dificultad: Dificultad.FACIL,
          raciones: 1,
          tipoPlato: TipoPlato.PLATO_PRINCIPAL,
          tipoComida: [TipoComida.COMIDA],
          ingredientes: [
            { ingredienteId: 1, cantidad: 100 },
            { ingredienteId: 9999, cantidad: 50 },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('update y softDelete (permisos y recálculo)', () => {
    it('lanza 403 si otro usuario no admin intenta editar o borrar', async () => {
      prisma.receta.findFirst.mockResolvedValue({
        id: 1,
        userId: 10,
        raciones: 2,
        numVotosTiempo: 1,
        ingredientes: [],
      });

      const otroUsuario = {
        sub: 99,
        usuario: 'otro',
        correo: 'o@e.com',
        esAdmin: false,
      };

      await expect(
        service.update(1, otroUsuario, { nombre: 'Hack' }),
      ).rejects.toThrow(ForbiddenException);
      await expect(service.softDelete(1, otroUsuario)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('permite a un admin dar de baja lógica la receta de otro usuario', async () => {
      prisma.receta.findFirst.mockResolvedValue({ id: 1, userId: 10 });
      prisma.receta.update.mockResolvedValue({});

      const admin = {
        sub: 1,
        usuario: 'admin',
        correo: 'a@e.com',
        esAdmin: true,
      };
      await service.softDelete(1, admin);

      const updateArg = prisma.receta.update.mock.calls[0][0];
      expect(updateArg.data.fechaBaja).toBeInstanceOf(Date);
    });

    it('recalcula macros al cambiar solo las raciones', async () => {
      prisma.receta.findFirst.mockResolvedValue({
        id: 1,
        userId: 2,
        raciones: 2,
        numVotosTiempo: 5,
        ingredientes: [{ ingredienteId: 1, cantidad: '200' }],
      });
      prisma.ingrediente.findMany.mockResolvedValue([
        {
          id: 1,
          nutriscoreAprox: 'A',
          energyKcal: '200',
          proteinG: '10',
          carbsG: '20',
          fatG: '5',
          sugarG: '2',
          fiberG: '3',
          saturatedFatG: '1',
          sodiumMg: '100',
          ironMg: '2',
        },
      ]);
      prisma.$transaction.mockImplementation(async (cb) => cb(prisma));
      prisma.receta.update.mockImplementation(async ({ data }) => data);

      const owner = { sub: 2, usuario: 'u', correo: 'u@e.com', esAdmin: false };
      const res = await service.update(1, owner, {
        raciones: 4,
        tiempoEstimado: 99,
      });

      expect(res.calorias).toBe(100);
      expect(res.tiempoMedio).toBeUndefined();
    });
  });

  describe('LeGusta, Dislike y Reseñas', () => {
    it('saveRecipe lanza 409 si ya estaba guardada', async () => {
      prisma.receta.findFirst.mockResolvedValue({ id: 1 });
      prisma.leGusta.findUnique.mockResolvedValue({ userId: 2 });

      await expect(service.saveRecipe(2, 1)).rejects.toThrow(ConflictException);
    });

    it('upsertResena recalcula notaMedia redondeada a 2 decimales y actualiza afinidad', async () => {
      prisma.receta.findFirst.mockResolvedValue({ id: 1 });
      prisma.$transaction.mockImplementation(async (cb) => cb(prisma));
      prisma.resena.upsert.mockResolvedValue({
        recetaId: 1,
        userId: 2,
        nota: 4,
      });
      prisma.resena.aggregate.mockResolvedValue({ _avg: { nota: 4.333333 } });
      prisma.receta.update.mockResolvedValue({});

      const res = await service.upsertResena(1, 2, { nota: 4 });
      expect(res.notaMedia).toBe(4.33);
      expect(prisma.algoritmoReceta.upsert).toHaveBeenCalledTimes(1);
    });

    it('upsertResena no modifica afinidad si solo se edita el texto manteniendo la misma nota', async () => {
      prisma.receta.findFirst.mockResolvedValue({ id: 1 });
      prisma.$transaction.mockImplementation(async (cb) => cb(prisma));
      prisma.resena.findUnique.mockResolvedValue({ nota: 5 });
      prisma.resena.upsert.mockResolvedValue({
        recetaId: 1,
        userId: 2,
        nota: 5,
      });
      prisma.resena.aggregate.mockResolvedValue({ _avg: { nota: 5 } });
      prisma.receta.update.mockResolvedValue({});

      await service.upsertResena(1, 2, { nota: 5, descripcion: 'Corregido' });
      expect(prisma.algoritmoReceta.upsert).not.toHaveBeenCalled();
    });

    it('removeResena pone notaMedia en null cuando se borra la última reseña', async () => {
      prisma.resena.findUnique.mockResolvedValue({ recetaId: 1 });
      prisma.$transaction.mockImplementation(async (cb) => cb(prisma));
      prisma.resena.delete.mockResolvedValue({});
      prisma.resena.aggregate.mockResolvedValue({ _avg: { nota: null } });
      prisma.receta.update.mockResolvedValue({});

      const res = await service.removeResena(1, 2);
      expect(res.notaMedia).toBeNull();
    });

    it('findOne lanza 404 si la receta no existe o está dada de baja', async () => {
      prisma.receta.findFirst.mockResolvedValue(null);
      await expect(service.findOne(99, null)).rejects.toThrow(NotFoundException);
    });
  });
});