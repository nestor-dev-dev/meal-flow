import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { JwtPayload } from '../interfaces/jwt-payload.interface.js';

type RequestWithUser = Request & { user?: JwtPayload | null };

export const CurrentUser = createParamDecorator(
  (
    data: keyof JwtPayload | undefined,
    ctx: ExecutionContext,
  ): JwtPayload | JwtPayload[keyof JwtPayload] | null => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    const user = request.user ?? null;

    if (!user) {
      return null;
    }

    return data ? user[data] : user;
  },
);