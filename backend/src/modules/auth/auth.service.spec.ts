import {
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    usuario: {
      findFirst: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
  };
  let jwtService: { signAsync: ReturnType<typeof vi.fn> };
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.NODE_ENV = 'development';
    prisma = {
      usuario: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
      },
    };
    jwtService = {
      signAsync: vi.fn().mockResolvedValue('signed-jwt-token'),
    };
    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService as unknown as JwtService,
    );
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    vi.restoreAllMocks();
  });

  describe('register', () => {
    it('normaliza correo y usuario, hashea la contraseña y devuelve token + user', async () => {
      prisma.usuario.findFirst.mockResolvedValue(null);
      prisma.usuario.create.mockImplementation(async ({ data }) => ({
        id: 10,
        nombre: data.nombre,
        usuario: data.usuario,
        correo: data.correo,
        esAdmin: false,
      }));

      const res = await service.register({
        nombre: '  Ana López  ',
        usuario: '  Ana_Cook  ',
        correo: '  ANA@Ejemplo.COM ',
        contrasena: 'Password123!',
      });

      const createArg = prisma.usuario.create.mock.calls[0][0];
      expect(createArg.data.nombre).toBe('Ana López');
      expect(createArg.data.usuario).toBe('ana_cook');
      expect(createArg.data.correo).toBe('ana@ejemplo.com');
      expect(createArg.data.contrasenaHash).not.toBe('Password123!');
      await expect(
        bcrypt.compare('Password123!', createArg.data.contrasenaHash),
      ).resolves.toBe(true);

      expect(res.accessToken).toBe('signed-jwt-token');
      expect(service.getLastDevAdminToken()).toBeNull();
    });

    it('lanza 409 si el correo ya existe', async () => {
      prisma.usuario.findFirst.mockResolvedValue({
        correo: 'ana@ejemplo.com',
        usuario: 'otro',
      });

      await expect(
        service.register({
          nombre: 'Ana',
          usuario: 'ana',
          correo: 'ANA@ejemplo.com',
          contrasena: 'Password123!',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('lanza 409 si el nombre de usuario ya existe', async () => {
      prisma.usuario.findFirst.mockResolvedValue({
        correo: 'otro@ejemplo.com',
        usuario: 'ana',
      });

      await expect(
        service.register({
          nombre: 'Ana',
          usuario: 'ANA',
          correo: 'nueva@ejemplo.com',
          contrasena: 'Password123!',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('inicia sesión con contraseña válida, usa select sin googleId, oculta contrasenaHash y guarda token en development', async () => {
      const hash = await bcrypt.hash('ClaveAdmin123', 4);
      prisma.usuario.findFirst.mockResolvedValue({
        id: 1,
        nombre: 'Admin',
        usuario: 'admin',
        correo: 'admin@ejemplo.com',
        contrasenaHash: hash,
        esAdmin: true,
      });

      const res = await service.login({
        identificador: ' ADMIN@Ejemplo.com ',
        contrasena: 'ClaveAdmin123',
      });

      const queryArg = prisma.usuario.findFirst.mock.calls[0][0];
      expect(queryArg.select).toBeDefined();
      expect(queryArg.select.googleId).toBeUndefined();
      expect(res.accessToken).toBe('signed-jwt-token');
      expect('contrasenaHash' in res.user).toBe(false);
      expect(service.getLastDevAdminToken()).toBe('signed-jwt-token');
    });

    it('no expone getLastDevAdminToken en producción ni si NODE_ENV no es development', async () => {
      const hash = await bcrypt.hash('ClaveAdmin123', 4);
      prisma.usuario.findFirst.mockResolvedValue({
        id: 1,
        usuario: 'admin',
        correo: 'admin@ejemplo.com',
        contrasenaHash: hash,
        esAdmin: true,
      });

      process.env.NODE_ENV = 'production';
      await service.login({
        identificador: 'admin',
        contrasena: 'ClaveAdmin123',
      });
      expect(service.getLastDevAdminToken()).toBeNull();

      delete process.env.NODE_ENV;
      await service.login({
        identificador: 'admin',
        contrasena: 'ClaveAdmin123',
      });
      expect(service.getLastDevAdminToken()).toBeNull();
    });

    it('lanza 401 si el usuario no existe o no tiene contrasenaHash (cuenta Google)', async () => {
      prisma.usuario.findFirst.mockResolvedValue({
        id: 2,
        contrasenaHash: null,
      });

      await expect(
        service.login({ identificador: 'google@user.com', contrasena: '123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lanza 401 si la contraseña no coincide', async () => {
      const hash = await bcrypt.hash('Correcta123', 4);
      prisma.usuario.findFirst.mockResolvedValue({
        id: 2,
        usuario: 'user',
        correo: 'u@e.com',
        contrasenaHash: hash,
        esAdmin: false,
      });

      await expect(
        service.login({ identificador: 'user', contrasena: 'Incorrecta' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('getMe', () => {
    it('devuelve el perfil si el usuario existe', async () => {
      prisma.usuario.findUnique.mockResolvedValue({ id: 2, usuario: 'demo' });
      await expect(service.getMe(2)).resolves.toEqual({
        id: 2,
        usuario: 'demo',
      });
    });

    it('lanza 404 si el usuario no existe', async () => {
      prisma.usuario.findUnique.mockResolvedValue(null);
      await expect(service.getMe(999)).rejects.toThrow(NotFoundException);
    });
  });
});