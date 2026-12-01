import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { validarDietasCompatibles } from '../algorithm/engine/biometrics.engine.js';
import { AddAlergiasGrupoDto } from './dto/add-alergias-grupo.dto.js';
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
    const { fechaNacimiento, horarioSemanal, nombre, dieta, ...rest } = dto;

    let nombreLimpio: string | undefined;
    if (nombre !== undefined) {
      nombreLimpio = nombre.trim();
      if (nombreLimpio.length === 0) {
        throw new BadRequestException('El nombre no puede estar vacío.');
      }
    }

    if (dieta !== undefined) {
      const errorDieta = validarDietasCompatibles(dieta);
      if (errorDieta) {
        throw new BadRequestException(errorDieta);
      }
    }

    return this.prisma.usuario.update({
      where: { id: userId },
      data: {
        ...rest,
        ...(nombreLimpio !== undefined && { nombre: nombreLimpio }),
        ...(dieta !== undefined && { dieta }),
        ...(fechaNacimiento !== undefined && {
          fechaNacimiento: new Date(fechaNacimiento),
        }),
        ...(horarioSemanal !== undefined && {
          horarioSemanal: horarioSemanal as unknown as Prisma.InputJsonValue,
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

  async addAlergiasPorGrupo(userId: number, dto: AddAlergiasGrupoDto) {
    const categoryIds = dto.categoryIds ?? [];
    const subcategoryIds = dto.subcategoryIds ?? [];

    if (categoryIds.length === 0 && subcategoryIds.length === 0) {
      throw new BadRequestException(
        'Debes indicar al menos una categoría o subcategoría para bloquear.',
      );
    }

    const filtrosSub: Prisma.SubCategoriaWhereInput[] = [];
    if (categoryIds.length > 0) {
      filtrosSub.push({ categoryId: { in: categoryIds } });
    }
    if (subcategoryIds.length > 0) {
      filtrosSub.push({ id: { in: subcategoryIds } });
    }

    const subcategoriasValidas = await this.prisma.subCategoria.findMany({
      where: { OR: filtrosSub },
      select: { id: true },
    });

    const subIdsArray = subcategoriasValidas.map((s) => s.id);
    if (subIdsArray.length === 0) {
      throw new NotFoundException(
        'No se encontraron subcategorías válidas para los IDs indicados.',
      );
    }

    // Búsqueda de doble vía (Seguridad Clínica: primaria + trazas secundarias)
    const ingredientes = await this.prisma.ingrediente.findMany({
      where: {
        OR: [
          { subcategoryId: { in: subIdsArray } },
          {
            subcategoriasSecundarias: {
              some: { subcategoryId: { in: subIdsArray } },
            },
          },
        ],
      },
      select: { id: true, name: true },
    });

    if (ingredientes.length === 0) {
      return {
        totalCoincidencias: 0,
        totalBloqueadosNuevos: 0,
        ingredientes: [],
      };
    }

    const res = await this.prisma.noPuedeTomar.createMany({
      data: ingredientes.map((ing) => ({
        userId,
        ingredienteId: ing.id,
      })),
      skipDuplicates: true,
    });

    return {
      totalCoincidencias: ingredientes.length,
      totalBloqueadosNuevos: res.count,
      ingredientes,
    };
  }
}