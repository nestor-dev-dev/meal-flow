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

function addDaysUtc(base: Date, days: number): Date {
  const d = new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()),
  );
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function getNextMondayUtc(): Date {
  const hoy = addDaysUtc(new Date(), 0);
  const diff = (8 - hoy.getUTCDay()) % 7 || 7;
  return addDaysUtc(hoy, diff);
}

const NEXT_MONDAY = getNextMondayUtc();
const NEXT_SUNDAY = addDaysUtc(NEXT_MONDAY, 6);

const BASE_MENU = {
  id: 1,
  userId: 2,
  fechaIni: NEXT_MONDAY,
  fechaFin: NEXT_SUNDAY,
  listaCompra: null,
};

describe('MenusService', () => {
  let service: MenusService;
  let prisma: {
    usuario: { findUnique: ReturnType<typeof vi.fn> };
    noPuedeTomar: { findMany: ReturnType<typeof vi.fn> };
    algoritmoReceta: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
    };
    algoritmoIngrediente: {
      findMany: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
    };
    recetaIngrediente: { findMany: ReturnType<typeof vi.fn> };
    menu: {
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    casillaMenu: {
      count: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    receta: {
      findFirst: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
    medicionAlternativa: {
      findMany: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let poolBuilder: { construirPool: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    prisma = {
      usuario: { findUnique: vi.fn().mockResolvedValue(null) },
      noPuedeTomar: { findMany: vi.fn().mockResolvedValue([]) },
      algoritmoReceta: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
      },
      algoritmoIngrediente: {
        findMany: vi.fn().mockResolvedValue([]),
        upsert: vi.fn().mockResolvedValue({}),
      },
      recetaIngrediente: { findMany: vi.fn().mockResolvedValue([]) },
      menu: {
        findMany: vi.fn(),
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      casillaMenu: {
        count: vi.fn().mockResolvedValue(0),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        delete: vi.fn(),
      },
      receta: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
      },
      medicionAlternativa: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      $transaction: vi.fn(),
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

    it('create lanza 409 si ya existe un menú solapado en fechas', async () => {
      prisma.menu.findFirst.mockResolvedValue({
        id: 1,
        fechaIni: new Date('2026-12-07T00:00:00.000Z'),
        fechaFin: new Date('2026-12-13T00:00:00.000Z'),
      });
      await expect(
        service.create(2, { fechaIni: '2026-12-09', fechaFin: '2026-12-15' }),
      ).rejects.toThrow(ConflictException);
    });

    it('update lanza 400 si acortar las fechas deja casillas fuera de rango', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.menu.findFirst.mockResolvedValue(null);
      prisma.casillaMenu.count.mockResolvedValue(2);

      await expect(
        service.update(1, OWNER, {
          fechaFin: addDaysUtc(NEXT_MONDAY, 2).toISOString().slice(0, 10),
        }),
      ).rejects.toThrow(BadRequestException);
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
          fecha: addDaysUtc(NEXT_MONDAY, 15).toISOString().slice(0, 10),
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
          fecha: NEXT_MONDAY.toISOString().slice(0, 10),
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
          fecha: addDaysUtc(NEXT_MONDAY, 2).toISOString().slice(0, 10),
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
        fecha: addDaysUtc(NEXT_MONDAY, 1).toISOString().slice(0, 10),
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
          fecha: NEXT_MONDAY.toISOString().slice(0, 10),
          tipoComida: TipoComida.COMIDA,
          tipoPlato: TipoPlato.PLATO_PRINCIPAL,
          numPers: 1,
          puedeCocinar: true,
          recetaId: 1,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updateCasilla bloquea asignarse a sí misma o convertir en tupper una casilla que ya tiene tuppers', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findFirst.mockResolvedValueOnce({
        id: 1,
        menuId: 1,
        fecha: NEXT_MONDAY,
        tuppersDerivados: [],
      });

      await expect(
        service.updateCasilla(1, 1, OWNER, { casillaOrigenId: 1 }),
      ).rejects.toThrow(BadRequestException);

      prisma.casillaMenu.findFirst.mockResolvedValueOnce({
        id: 1,
        menuId: 1,
        fecha: NEXT_MONDAY,
        tuppersDerivados: [{ id: 2 }],
      });

      await expect(
        service.updateCasilla(1, 1, OWNER, { casillaOrigenId: 3 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('removeCasilla independiza tuppers derivados si se borra la casilla origen', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findFirst.mockResolvedValue({
        id: 1,
        casillaOrigenId: null,
        numPers: 1,
        tuppersDerivados: [{ id: 2, numPers: 2 }],
      });
      prisma.$transaction.mockImplementation(async (cb) => cb(prisma));
      prisma.casillaMenu.update.mockResolvedValue({});
      prisma.casillaMenu.delete.mockResolvedValue({});

      await service.removeCasilla(1, 1, OWNER);

      expect(prisma.casillaMenu.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { casillaOrigenId: null, racionesCocinar: 2 },
      });
      expect(prisma.casillaMenu.delete).toHaveBeenCalledWith({
        where: { id: 1 },
      });
    });
  });

  describe('generarListaCompra y updateItemListaCompra (Algoritmo 5)', () => {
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
        gramosExtra: 0,
        gramosEnCasa: 0,
        textoMostrado: '600 g',
        fechaPrimerCocinado: '2026-12-07',
        comprado: false,
      });
      expect(prisma.menu.update).toHaveBeenCalledTimes(1);
    });

    it('updateItemListaCompra guarda gramosExtra de forma idempotente sin alterar gramosNecesarios', async () => {
      prisma.menu.findUnique.mockResolvedValue({
        ...BASE_MENU,
        listaCompra: {
          generadaEn: '2026-12-01T00:00:00.000Z',
          totalIngredientes: 1,
          items: [
            {
              ingredienteId: 2297,
              nombre: 'Pollo',
              categoria: 'Carnes',
              subcategoria: 'Aves',
              gramosNecesarios: 300,
              gramosExtra: 0,
              gramosEnCasa: 50,
              gramos: 250,
              textoMostrado: '250 g',
              unidadSugerida: null,
              fechaPrimerCocinado: '2026-12-07',
              comprado: false,
            },
          ],
        },
      });
      prisma.menu.update.mockResolvedValue({});

      const actualizado = await service.updateItemListaCompra(1, 2297, OWNER, {
        gramosExtra: 100,
      });

      expect(actualizado.gramosNecesarios).toBe(300);
      expect(actualizado.gramosExtra).toBe(100);
      expect(actualizado.gramos).toBe(350); // 300 + 100 - 50
    });
  });

  describe('Reroll y Alta Puntual (Algoritmo 4)', () => {
    it('rerollCasilla redirige a casillaOrigenId si es un tupper, actualiza cascada y penaliza receta anterior', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findFirst
        .mockResolvedValueOnce({ id: 2, casillaOrigenId: 1 })
        .mockResolvedValueOnce({
          id: 1,
          menuId: 1,
          fecha: NEXT_MONDAY,
          tipoComida: TipoComida.COMIDA,
          tipoPlato: TipoPlato.PLATO_PRINCIPAL,
          numPers: 1,
          racionesCocinar: 2,
          casillaOrigenId: null,
          recetaId: 10,
          tuppersDerivados: [{ id: 2, fecha: addDaysUtc(NEXT_MONDAY, 1) }],
        });

      prisma.casillaMenu.findMany.mockResolvedValue([]);
      prisma.receta.findMany.mockResolvedValue([
        {
          id: 20,
          nombre: 'Salmón al horno',
          foto: null,
          calorias: '550',
          proteinas: '40',
          carbohidratos: '30',
          grasas: '20',
          grasasSaturadas: '4',
          azucares: '2',
          fibra: '5',
          sodio: '300',
          hierro: '3',
          raciones: 2,
          tiempoMedio: 25,
          tiempoDobleMedio: 30,
          maxNevera: 3,
          esCongelable: true,
          notaMedia: '4.5',
          ingredientes: [],
        },
      ]);
      prisma.$transaction.mockImplementation(async (cb) => cb(prisma));
      prisma.casillaMenu.update.mockResolvedValue({});
      prisma.casillaMenu.updateMany.mockResolvedValue({ count: 1 });
      prisma.menu.update.mockResolvedValue({});

      const res = await service.rerollCasilla(1, 2, OWNER, {});

      expect(res.casillaActualizadaId).toBe(1);
      expect(res.redirigidaDesdeCasillaId).toBe(2);
      expect(res.tuppersActualizados).toBe(1);
      expect(res.recetaNueva.id).toBe(20);
      expect(prisma.casillaMenu.updateMany).toHaveBeenCalledWith({
        where: { casillaOrigenId: 1 },
        data: { recetaId: 20 },
      });
      expect(prisma.algoritmoReceta.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_recetaId: { userId: 2, recetaId: 10 } },
        }),
      );
    });

    it('altaPuntual rechaza fechas pasadas con 400', async () => {
      const ayer = addDaysUtc(new Date(), -1);
      prisma.menu.findUnique.mockResolvedValue({
        ...BASE_MENU,
        fechaIni: addDaysUtc(new Date(), -3),
        fechaFin: addDaysUtc(new Date(), 3),
      });

      await expect(
        service.altaPuntual(1, OWNER, {
          fecha: ayer.toISOString().slice(0, 10),
          tipoComida: TipoComida.CENA,
          tipoPlato: TipoPlato.PLATO_PRINCIPAL,
          numPers: 1,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('altaPuntual en día cocinable crea casilla COCINADA_EN_EL_DIA sin penalizar afinidad', async () => {
      prisma.menu.findUnique.mockResolvedValue(BASE_MENU);
      prisma.casillaMenu.findUnique.mockResolvedValue(null);
      prisma.usuario.findUnique.mockResolvedValue({
        peso: null,
        altura: null,
        fechaNacimiento: null,
        sexo: null,
        nivelActividad: null,
        objetivoCalorico: null,
        ritmoVarianzaPeso: null,
        dieta: [],
        utensiliosCocina: [],
        tiempoMaxCocina: 45,
        horarioSemanal: {
          lunes: { puedeCocinar: true, tiempoDisponible: 45, comidas: [] },
        },
      });
      prisma.casillaMenu.findMany.mockResolvedValue([]);
      prisma.receta.findMany.mockResolvedValue([
        {
          id: 30,
          nombre: 'Tortilla francesa',
          foto: null,
          calorias: '350',
          proteinas: '22',
          carbohidratos: '2',
          grasas: '26',
          grasasSaturadas: '6',
          azucares: '1',
          fibra: '0',
          sodio: '250',
          hierro: '3',
          raciones: 1,
          tiempoMedio: 10,
          tiempoDobleMedio: 15,
          maxNevera: 2,
          esCongelable: false,
          notaMedia: '4.2',
          ingredientes: [],
        },
      ]);
      prisma.$transaction.mockImplementation(async (cb) => cb(prisma));
      prisma.casillaMenu.create.mockImplementation(async ({ data }) => ({
        id: 50,
        ...data,
      }));
      prisma.menu.update.mockResolvedValue({});

      const res = await service.altaPuntual(1, OWNER, {
        fecha: NEXT_MONDAY.toISOString().slice(0, 10),
        tipoComida: TipoComida.CENA,
        tipoPlato: TipoPlato.PLATO_LIGERO,
        numPers: 1,
      });

      expect(res.modalidad).toBe('COCINADA_EN_EL_DIA');
      expect(res.casilla.racionesCocinar).toBe(1);
      expect(prisma.algoritmoReceta.upsert).not.toHaveBeenCalled();
    });
  });
});