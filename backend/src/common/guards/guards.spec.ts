import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IS_ADMIN_ONLY_KEY } from '../decorators/admin-only.decorator.js';
import { IS_OPTIONAL_AUTH_KEY } from '../decorators/optional-auth.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { AdminGuard } from './admin.guard.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

function createMockContext(request: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwtService: { verifyAsync: ReturnType<typeof vi.fn> };
  let configService: { getOrThrow: ReturnType<typeof vi.fn> };
  let reflector: { getAllAndOverride: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    jwtService = { verifyAsync: vi.fn() };
    configService = { getOrThrow: vi.fn().mockReturnValue('test-secret') };
    reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) };

    guard = new JwtAuthGuard(
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      reflector as unknown as Reflector,
    );
  });

  it('permite acceso inmediato en rutas @Public()', async () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === IS_PUBLIC_KEY ? true : false,
    );
    const req: Record<string, unknown> = { headers: {} };

    await expect(guard.canActivate(createMockContext(req))).resolves.toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('lanza 401 si falta cabecera Authorization en ruta privada', async () => {
    const req: Record<string, unknown> = { headers: {} };

    await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('lanza 401 si el esquema no es Bearer', async () => {
    const req: Record<string, unknown> = {
      headers: { authorization: 'Basic abc123' },
    };

    await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('permite acceso con user=null en rutas @OptionalAuth() sin token', async () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === IS_OPTIONAL_AUTH_KEY ? true : false,
    );
    const req: Record<string, unknown> = { headers: {} };

    await expect(guard.canActivate(createMockContext(req))).resolves.toBe(true);
    expect(req.user).toBeNull();
  });

  it('permite acceso con user=null en rutas @OptionalAuth() si el token está expirado o corrupto', async () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === IS_OPTIONAL_AUTH_KEY ? true : false,
    );
    jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));
    const req: Record<string, unknown> = {
      headers: { authorization: 'Bearer token-roto' },
    };

    await expect(guard.canActivate(createMockContext(req))).resolves.toBe(true);
    expect(req.user).toBeNull();
  });

  it('lanza 401 en ruta privada si el token es inválido o expirado', async () => {
    jwtService.verifyAsync.mockRejectedValue(new Error('invalid signature'));
    const req: Record<string, unknown> = {
      headers: { authorization: 'Bearer token-invalido' },
    };

    await expect(guard.canActivate(createMockContext(req))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('inyecta el payload en request.user cuando el token es válido', async () => {
    const payload = {
      sub: 2,
      usuario: 'demo',
      correo: 'demo@ejemplo.com',
      esAdmin: true,
    };
    jwtService.verifyAsync.mockResolvedValue(payload);
    const req: Record<string, unknown> = {
      headers: { authorization: 'Bearer token-valido' },
    };

    await expect(guard.canActivate(createMockContext(req))).resolves.toBe(true);
    expect(req.user).toEqual(payload);
    expect(jwtService.verifyAsync).toHaveBeenCalledWith('token-valido', {
      secret: 'test-secret',
    });
  });
});

describe('AdminGuard', () => {
  let guard: AdminGuard;
  let reflector: { getAllAndOverride: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    reflector = { getAllAndOverride: vi.fn().mockReturnValue(false) };
    guard = new AdminGuard(reflector as unknown as Reflector);
  });

  it('permite pasar si la ruta no tiene @AdminOnly()', () => {
    const req: Record<string, unknown> = { user: { esAdmin: false } };
    expect(guard.canActivate(createMockContext(req))).toBe(true);
  });

  it('lanza 403 si es @AdminOnly() y el usuario no es admin', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === IS_ADMIN_ONLY_KEY ? true : false,
    );
    const req: Record<string, unknown> = { user: { sub: 5, esAdmin: false } };

    expect(() => guard.canActivate(createMockContext(req))).toThrow(
      ForbiddenException,
    );
  });

  it('lanza 403 si es @AdminOnly() y no hay usuario en la request', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === IS_ADMIN_ONLY_KEY ? true : false,
    );
    const req: Record<string, unknown> = { user: null };

    expect(() => guard.canActivate(createMockContext(req))).toThrow(
      ForbiddenException,
    );
  });

  it('permite acceso si es @AdminOnly() y user.esAdmin es true', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === IS_ADMIN_ONLY_KEY ? true : false,
    );
    const req: Record<string, unknown> = { user: { sub: 1, esAdmin: true } };

    expect(guard.canActivate(createMockContext(req))).toBe(true);
  });
});