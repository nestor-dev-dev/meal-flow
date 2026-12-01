import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TipoComida, TipoPlato } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PoolBuilderService } from '../algorithm/pool-builder.service.js';
import { MenusService } from './menus.service.js';

const OWNER = { sub: 2, usuario: 'demo', correo: 'd@e.com', esAdmin: false };
const OTHER = { sub: 9, usuario: 'otro', correo: 'o@e.com', esAdmin: false };
const ADMIN = { sub: 1, usuario: 'admin', correo: 'a@e.com', esAdmin: true };

const BASE_MENU = {
  id: 1,
  userId: 2,
  fechaIni: new Date('2026-12-07T00:00:00.000Z'),
  fechaFin: new Date('2026-12-13T00:00:00.000Z'),
  listaCompra: null,
};

describe('MenusService', () => {
  let service: MenusService;
  let prisma: {
    menu: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    casillaMenu: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    receta: {
      findFirst: ReturnType<typeof vi.fn>;
    };
    medicionAlternativa: {
      findMany: ReturnType<typeof vi.fn>;
    };
  };
  let poolBuilder: { construirPool: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    prisma = {
      menu: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      casillaMenu: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      receta: {
        findFirst: vi.fn(),
      },
      medicionAlternativa: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    poolBuilder = { construirPool: vi.fn() };
    service = new MenusService(
      prisma as unknown as PrismaService,
      poolBuilder as unknown as PoolBuilderService,
    );
  });

  describe('Menús CRUD y permisos', () => {
    it('create lanza 400 si fechaFin es anterior a fechaIni', async () => {
      await expect(
        service.create(2, { fechaIni: '2026-12-13', fechaFin: '2026-12-07' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('create lanza 409 si ya existe un menú con la misma fechaIni', async () => {
      prisma.menu.findUnique.mockResolvedValue({ id: 1 });
      await expect(
        service.create(2, { fechaIni: '2026-12-07', fechaFin: '2026-12-13' }),
      ).rejects.toThrow(ConflictException);
    });

    it('findOne lanza 403 si otro usuario no admin intenta ver el menú', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      await expect(service.findOne(1, OTHER)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('findOne permite acceso a un admin aunque no sea el dueño', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      await expect(service.findOne(1, ADMIN)).resolves.toEqual(BASE_MENU);
    });

    it('remove lanza 404 si el menú no existe', async () => {
      prisma.menu.findUnique.mockResolvedValue(null);
      await expect(service.remove(99, OWNER)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('Casillas y Tuppers', () => {
    it('addCasilla lanza 400 si la fecha está fuera del rango del menú', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);

      await expect(
        service.addCasilla(1, OWNER, {
          fecha: '2026-12-20',
          tipoComida: TipoComida.COMIDA,
          tipoPlato: TipoPlato.PLATO_PRINCIPAL,
          numPers: 1,
          puedeCocinar: true,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('addCasilla lanza 409 si ya existe la misma casilla (fecha + comida + plato)', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findUnique.mockResolvedValue({ id: 10 });

      await expect(
        service.addCasilla(1, OWNER, {
          fecha: '2026-12-07',
          tipoComida: TipoComida.COMIDA,
          tipoPlato: TipoPlato.PLATO_PRINCIPAL,
          numPers: 1,
          puedeCocinar: true,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('addCasilla bloquea encadenar un tupper sobre otro tupper (400)', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findUnique.mockResolvedValue(null);
      prisma.casillaMenu.findFirst.mockResolvedValue({
        id: 2,
        casillaOrigenId: 1,
        recetaId: 5,
      });

      await expect(
        service.addCasilla(1, OWNER, {
          fecha: '2026-12-09',
          tipoComida: TipoComida.COMIDA,
          tipoPlato: TipoPlato.PLATO_PRINCIPAL,
          numPers: 1,
          puedeCocinar: false,
          casillaOrigenId: 2,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('addCasilla fuerza racionesCocinar=0 y hereda recetaId del origen cuando es tupper', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findUnique.mockResolvedValue(null);
      prisma.casillaMenu.findFirst.mockResolvedValue({
        id: 1,
        casillaOrigenId: null,
        recetaId: 7,
      });
      prisma.receta.findFirst.mockResolvedValue({ id: 7 });
      prisma.casillaMenu.create.mockImplementation(async ({ data }) => data);

      const res = await service.addCasilla(1, OWNER, {
        fecha: '2026-12-08',
        tipoComida: TipoComida.COMIDA,
        tipoPlato: TipoPlato.PLATO_PRINCIPAL,
        numPers: 1,
        puedeCocinar: false,
        racionesCocinar: 3,
        casillaOrigenId: 1,
      });

      expect(res.racionesCocinar).toBe(0);
      expect(res.recetaId).toBe(7);
    });

    it('addCasilla lanza 400 si la receta no existe o está dada de baja', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findUnique.mockResolvedValue(null);
      prisma.receta.findFirst.mockResolvedValue(null);

      await expect(
        service.addCasilla(1, OWNER, {
          fecha: '2026-12-07',
          tipoComida: TipoComida.COMIDA,
          tipoPlato: TipoPlato.PLATO_PRINCIPAL,
          numPers: 1,
          puedeCocinar: true,
          recetaId: 1,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updateCasilla bloquea asignarse a sí misma como casillaOrigenId', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findFirst.mockResolvedValue({
        id: 1,
        menuId: 1,
        fecha: new Date('2026-12-07T00:00:00.000Z'),
      });

      await expect(
        service.updateCasilla(1, 1, OWNER, { casillaOrigenId: 1 }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('generarListaCompra (Algoritmo 5)', () => {
    it('escala cantidades, calcula textoMostrado y fechaPrimerCocinado y ordena por categoría', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findMany.mockResolvedValue([
        {
          fecha: new Date('2026-12-09T00:00:00.000Z'),
          racionesCocinar: 2,
          receta: {
            id: 10,
            raciones: 2,
            ingredientes: [
              {
                ingredienteId: 2297,
                cantidad: '300',
                ingrediente: {
                  id: 2297,
                  name: 'Pollo',
                  subcategoria: {
                    name: 'Aves',
                    categoria: { id: 1, name: 'Carnes y derivados' },
                  },
                  medicionesAlternativas: [],
                },
              },
              {
                ingredienteId: 2660,
                cantidad: '160',
                ingrediente: {
                  id: 2660,
                  name: 'Arroz',
                  subcategoria: {
                    name: 'Cereales',
                    categoria: { id: 2, name: 'Cereales y derivados' },
                  },
                  medicionesAlternativas: [],
                },
              },
            ],
          },
        },
        {
          fecha: new Date('2026-12-07T00:00:00.000Z'),
          racionesCocinar: 3,
          receta: {
            id: 11,
            raciones: 2,
            ingredientes: [
              {
                ingredienteId: 2297,
                cantidad: '200',
                ingrediente: {
                  id: 2297,
                  name: 'Pollo',
                  subcategoria: {
                    name: 'Aves',
                    categoria: { id: 1, name: 'Carnes y derivados' },
                  },
                  medicionesAlternativas: [],
                },
              },
              {
                ingredienteId: 2376,
                cantidad: '100',
                ingrediente: {
                  id: 2376,
                  name: 'Calabacín',
                  subcategoria: {
                    name: 'Verduras',
                    categoria: { id: 3, name: 'Verduras y hortalizas' },
                  },
                  medicionesAlternativas: [],
                },
              },
            ],
          },
        },
      ]);
      prisma.menu.update.mockResolvedValue({});

      const lista = await service.generarListaCompra(1, OWNER);

      expect(lista.totalIngredientes).toBe(3);
      expect(lista.items[0]).toMatchObject({
        ingredienteId: 2297,
        nombre: 'Pollo',
        gramos: 600,
        gramosNecesarios: 600,
        gramosEnCasa: 0,
        textoMostrado: '600 g',
        fechaPrimerCocinado: '2026-12-07',
        comprado: false,
      });
      expect(prisma.menu.update).toHaveBeenCalledTimes(1);
    });
  });
});