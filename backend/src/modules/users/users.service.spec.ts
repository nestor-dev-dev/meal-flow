import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Dieta,
  TipoComida,
  TipoPlato,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    usuario: {
      update: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
    };
    sigue: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    subCategoria: {
      findMany: ReturnType<typeof vi.fn>;
    };
    ingrediente: {
      findUnique: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
    };
    noPuedeTomar: {
      findMany: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      createMany: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      usuario: { update: vi.fn(), findUnique: vi.fn() },
      sigue: { findUnique: vi.fn(), create: vi.fn(), delete: vi.fn() },
      subCategoria: { findMany: vi.fn() },
      ingrediente: { findUnique: vi.fn(), findMany: vi.fn() },
      noPuedeTomar: {
        findMany: vi.fn(),
        upsert: vi.fn(),
        delete: vi.fn(),
        createMany: vi.fn(),
      },
      $transaction: vi.fn().mockResolvedValue([]),
    };
    service = new UsersService(prisma as unknown as PrismaService);
  });

  describe('updateMe', () => {
    it('convierte fechaNacimiento a Date, recorta nombre y pasa horarioSemanal correctamente', async () => {
      prisma.usuario.update.mockResolvedValue({ id: 2, altura: 180 });

      const horario = {
        lunes: {
          puedeCocinar: true,
          tiempoDisponible: 40,
          comidas: [
            {
              tipoComida: TipoComida.COMIDA,
              tipoPlato: TipoPlato.PLATO_PRINCIPAL,
              numPers: 1,
              requiereTupper: false,
            },
          ],
        },
      };

      await service.updateMe(2, {
        nombre: '  Néstor  ',
        altura: 180,
        fechaNacimiento: '1999-05-15',
        horarioSemanal: horario,
      });

      const call = prisma.usuario.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 2 });
      expect(call.data.nombre).toBe('Néstor');
      expect(call.data.fechaNacimiento).toBeInstanceOf(Date);
      expect(call.data.horarioSemanal).toEqual(horario);
    });

    it('rechaza dietas contradictorias (KETO + BAJA_EN_GRASA) y nombres solo con espacios (400)', async () => {
      await expect(
        service.updateMe(2, { dieta: [Dieta.KETO, Dieta.BAJA_EN_GRASA] }),
      ).rejects.toThrow(BadRequestException);

      await expect(service.updateMe(2, { nombre: '   ' })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getPublicProfile', () => {
    it('lanza 404 si el usuario no existe', async () => {
      prisma.usuario.findUnique.mockResolvedValue(null);
      await expect(service.getPublicProfile('nadie', null)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('devuelve loSigo=false para invitados sin consultar tabla sigue', async () => {
      prisma.usuario.findUnique.mockResolvedValue({ id: 5, usuario: 'chef' });

      const res = await service.getPublicProfile('  CHEF  ', null);
      expect(res.loSigo).toBe(false);
      expect(prisma.sigue.findUnique).not.toHaveBeenCalled();
    });

    it('devuelve loSigo=false al consultar su propio perfil', async () => {
      prisma.usuario.findUnique.mockResolvedValue({ id: 5, usuario: 'chef' });

      const res = await service.getPublicProfile('chef', 5);
      expect(res.loSigo).toBe(false);
      expect(prisma.sigue.findUnique).not.toHaveBeenCalled();
    });

    it('devuelve loSigo=true cuando el usuario autenticado lo sigue', async () => {
      prisma.usuario.findUnique.mockResolvedValue({ id: 5, usuario: 'chef' });
      prisma.sigue.findUnique.mockResolvedValue({ seguidorId: 2 });

      const res = await service.getPublicProfile('chef', 2);
      expect(res.loSigo).toBe(true);
    });
  });

  describe('alergias', () => {
    it('getAlergias aplana la lista de ingredientes', async () => {
      prisma.noPuedeTomar.findMany.mockResolvedValue([
        { ingrediente: { id: 680, name: 'Bacón' } },
      ]);
      await expect(service.getAlergias(2)).resolves.toEqual([
        { id: 680, name: 'Bacón' },
      ]);
    });

    it('addAlergia lanza 404 si el ingrediente no existe', async () => {
      prisma.ingrediente.findUnique.mockResolvedValue(null);
      await expect(service.addAlergia(2, 99999)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('addAlergia hace upsert idempotente cuando el ingrediente existe', async () => {
      prisma.ingrediente.findUnique.mockResolvedValue({ id: 680, name: 'Bacón' });
      prisma.noPuedeTomar.upsert.mockResolvedValue({});

      const res = await service.addAlergia(2, 680);
      expect(res.ingrediente).toEqual({ id: 680, name: 'Bacón' });
      expect(prisma.noPuedeTomar.upsert).toHaveBeenCalledTimes(1);
    });

    it('removeAlergia elimina la relación por clave compuesta', async () => {
      prisma.noPuedeTomar.delete.mockResolvedValue({});
      await service.removeAlergia(2, 680);

      expect(prisma.noPuedeTomar.delete).toHaveBeenCalledWith({
        where: { userId_ingredienteId: { userId: 2, ingredienteId: 680 } },
      });
    });

    it('addAlergiasPorGrupo lanza 404 si los subcategoryIds no existen en BD', async () => {
      prisma.subCategoria.findMany.mockResolvedValue([]);

      await expect(
        service.addAlergiasPorGrupo(2, { subcategoryIds: [9999] }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('followUser / unfollowUser', () => {
    it('lanza 400 al intentar seguirse a sí mismo', async () => {
      await expect(service.followUser(2, 2)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('lanza 404 si el usuario objetivo no existe', async () => {
      prisma.usuario.findUnique.mockResolvedValue(null);
      await expect(service.followUser(2, 99)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lanza 409 si ya sigue al usuario', async () => {
      prisma.usuario.findUnique.mockResolvedValue({ id: 99 });
      prisma.sigue.findUnique.mockResolvedValue({ seguidorId: 2 });

      await expect(service.followUser(2, 99)).rejects.toThrow(
        ConflictException,
      );
    });

    it('ejecuta transacción atómica al seguir (crea relación + incrementa ambos contadores)', async () => {
      prisma.usuario.findUnique.mockResolvedValue({ id: 99 });
      prisma.sigue.findUnique.mockResolvedValue(null);

      await service.followUser(2, 99);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.sigue.create).toHaveBeenCalledWith({
        data: { seguidorId: 2, seguidoId: 99 },
      });
      expect(prisma.usuario.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { numSeguidos: { increment: 1 } },
      });
      expect(prisma.usuario.update).toHaveBeenCalledWith({
        where: { id: 99 },
        data: { numSeguidores: { increment: 1 } },
      });
    });

    it('lanza 400 al intentar dejar de seguirse a sí mismo', async () => {
      await expect(service.unfollowUser(2, 2)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('lanza 404 al dejar de seguir a alguien que no sigues', async () => {
      prisma.sigue.findUnique.mockResolvedValue(null);
      await expect(service.unfollowUser(2, 99)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('ejecuta transacción atómica al dejar de seguir (borra relación + decrementa contadores)', async () => {
      prisma.sigue.findUnique.mockResolvedValue({ seguidorId: 2 });

      await service.unfollowUser(2, 99);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.usuario.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { numSeguidos: { decrement: 1 } },
      });
      expect(prisma.usuario.update).toHaveBeenCalledWith({
        where: { id: 99 },
        data: { numSeguidores: { decrement: 1 } },
      });
    });
  });
});