import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_ADMIN_ONLY_KEY } from '../decorators/admin-only.decorator.js';
import type { JwtPayload } from '../interfaces/jwt-payload.interface.js';

type RequestWithUser = Request & { user?: JwtPayload | null };

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isAdminOnly = this.reflector.getAllAndOverride<boolean>(
      IS_ADMIN_ONLY_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!isAdminOnly) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (!request.user?.esAdmin) {
      throw new ForbiddenException(
        'Acceso restringido a administradores.',
      );
    }

    return true;
  }
}