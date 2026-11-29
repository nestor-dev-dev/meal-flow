import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';

const USER_PROFILE_SELECT = {
  id: true,
  nombre: true,
  usuario: true,
  correo: true,
  esAdmin: true,
  fotoPerfil: true,
  fotoApaisada: true,
  peso: true,
  fechaNacimiento: true,
  sexo: true,
  altura: true,
  nivelActividad: true,
  tiempoMaxCocina: true,
  interesEnAprender: true,
  frecCompra: true,
  objetivoCalorico: true,
  ritmoVarianzaPeso: true,
  dieta: true,
  utensiliosCocina: true,
  horarioSemanal: true,
  numSeguidores: true,
  numSeguidos: true,
  fechaCreacion: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async updateMe(userId: number, dto: UpdateProfileDto) {
    const { fechaNacimiento, horarioSemanal, ...rest } = dto;

    return this.prisma.usuario.update({
      where: { id: userId },
      data: {
        ...rest,
        ...(fechaNacimiento !== undefined && {
          fechaNacimiento: new Date(fechaNacimiento),
        }),
        ...(horarioSemanal !== undefined && {
          horarioSemanal: horarioSemanal as Prisma.InputJsonValue,
        }),
      },
      select: USER_PROFILE_SELECT,
    });
  }

  async getPublicProfile(username: string, currentUserId: number | null) {
    const usuarioNormalizado = username.trim().toLowerCase();

    const perfil = await this.prisma.usuario.findUnique({
      where: { usuario: usuarioNormalizado },
      select: {
        id: true,
        nombre: true,
        usuario: true,
        fotoPerfil: true,
        fotoApaisada: true,
        numSeguidores: true,
        numSeguidos: true,
        fechaCreacion: true,
      },
    });

    if (!perfil) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    let loSigo = false;
    if (currentUserId && currentUserId !== perfil.id) {
      const relacion = await this.prisma.sigue.findUnique({
        where: {
          seguidorId_seguidoId: {
            seguidorId: currentUserId,
            seguidoId: perfil.id,
          },
        },
        select: { seguidorId: true },
      });
      loSigo = Boolean(relacion);
    }

    return { ...perfil, loSigo };
  }

  async getAlergias(userId: number) {
    const registros = await this.prisma.noPuedeTomar.findMany({
      where: { userId },
      select: {
        ingrediente: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    return registros.map((r) => r.ingrediente);
  }

  async addAlergia(userId: number, ingredienteId: number) {
    const ingrediente = await this.prisma.ingrediente.findUnique({
      where: { id: ingredienteId },
      select: { id: true, name: true },
    });

    if (!ingrediente) {
      throw new NotFoundException('Ingrediente no encontrado.');
    }

    await this.prisma.noPuedeTomar.upsert({
      where: {
        userId_ingredienteId: { userId, ingredienteId },
      },
      create: { userId, ingredienteId },
      update: {},
    });

    return {
      mensaje: 'Ingrediente añadido a tus restricciones.',
      ingrediente,
    };
  }

  async removeAlergia(userId: number, ingredienteId: number) {
    await this.prisma.noPuedeTomar.delete({
      where: {
        userId_ingredienteId: { userId, ingredienteId },
      },
    });

    return { mensaje: 'Restricción eliminada correctamente.' };
  }

  async followUser(currentUserId: number, targetUserId: number) {
    if (currentUserId === targetUserId) {
      throw new BadRequestException('No puedes seguirte a ti mismo.');
    }

    const objetivo = await this.prisma.usuario.findUnique({
      where: { id: targetUserId },
      select: { id: true },
    });

    if (!objetivo) {
      throw new NotFoundException('El usuario que intentas seguir no existe.');
    }

    const yaLoSigue = await this.prisma.sigue.findUnique({
      where: {
        seguidorId_seguidoId: {
          seguidorId: currentUserId,
          seguidoId: targetUserId,
        },
      },
      select: { seguidorId: true },
    });

    if (yaLoSigue) {
      throw new ConflictException('Ya sigues a este usuario.');
    }

    await this.prisma.$transaction([
      this.prisma.sigue.create({
        data: {
          seguidorId: currentUserId,
          seguidoId: targetUserId,
        },
      }),
      this.prisma.usuario.update({
        where: { id: currentUserId },
        data: { numSeguidos: { increment: 1 } },
      }),
      this.prisma.usuario.update({
        where: { id: targetUserId },
        data: { numSeguidores: { increment: 1 } },
      }),
    ]);

    return { mensaje: 'Ahora sigues a este usuario.' };
  }

  async unfollowUser(currentUserId: number, targetUserId: number) {
    if (currentUserId === targetUserId) {
      throw new BadRequestException('Operación inválida sobre tu propia cuenta.');
    }

    const relacion = await this.prisma.sigue.findUnique({
      where: {
        seguidorId_seguidoId: {
          seguidorId: currentUserId,
          seguidoId: targetUserId,
        },
      },
      select: { seguidorId: true },
    });

    if (!relacion) {
      throw new NotFoundException('No sigues a este usuario.');
    }

    await this.prisma.$transaction([
      this.prisma.sigue.delete({
        where: {
          seguidorId_seguidoId: {
            seguidorId: currentUserId,
            seguidoId: targetUserId,
          },
        },
      }),
      this.prisma.usuario.update({
        where: { id: currentUserId },
        data: { numSeguidos: { decrement: 1 } },
      }),
      this.prisma.usuario.update({
        where: { id: targetUserId },
        data: { numSeguidores: { decrement: 1 } },
      }),
    ]);

    return { mensaje: 'Has dejado de seguir a este usuario.' };
  }
}