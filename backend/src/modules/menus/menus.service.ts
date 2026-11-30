import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../../common/interfaces/jwt-payload.interface.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreateCasillaDto } from './dto/create-casilla.dto.js';
import { CreateMenuDto } from './dto/create-menu.dto.js';
import { UpdateCasillaDto } from './dto/update-casilla.dto.js';
import { UpdateMenuDto } from './dto/update-menu.dto.js';

function toDateOnly(input: string | Date): Date {
  const iso =
    input instanceof Date
      ? input.toISOString().slice(0, 10)
      : input.slice(0, 10);
  return new Date(`${iso}T00:00:00.000Z`);
}

function toIsoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

@Injectable()
export class MenusService {
  constructor(private readonly prisma: PrismaService) {}

  private async getMenuOrThrow(menuId: number, user: JwtPayload) {
    const menu = await this.prisma.menu.findUnique({
      where: { id: menuId },
    });

    if (!menu) {
      throw new NotFoundException(`Menú con ID ${menuId} no encontrado.`);
    }

    if (menu.userId !== user.sub && !user.esAdmin) {
      throw new ForbiddenException('No tienes permiso para acceder a este menú.');
    }

    return menu;
  }

  // ============================================================================
  // CRUD DE MENÚS
  // ============================================================================

  async findMine(userId: number) {
    return this.prisma.menu.findMany({
      where: { userId },
      orderBy: { fechaIni: 'desc' },
      include: {
        _count: {
          select: { casillas: true },
        },
      },
    });
  }

  async create(userId: number, dto: CreateMenuDto) {
    const fechaIni = toDateOnly(dto.fechaIni);
    const fechaFin = toDateOnly(dto.fechaFin);

    if (fechaFin < fechaIni) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    const existente = await this.prisma.menu.findUnique({
      where: { userId_fechaIni: { userId, fechaIni } },
      select: { id: true },
    });

    if (existente) {
      throw new ConflictException(
        `Ya tienes un menú que empieza el ${toIsoDay(fechaIni)} (ID ${existente.id}).`,
      );
    }

    return this.prisma.menu.create({
      data: {
        userId,
        fechaIni,
        fechaFin,
      },
    });
  }

  async findOne(menuId: number, user: JwtPayload) {
    await this.getMenuOrThrow(menuId, user);

    return this.prisma.menu.findUnique({
      where: { id: menuId },
      include: {
        casillas: {
          orderBy: [
            { fecha: 'asc' },
            { tipoComida: 'asc' },
            { tipoPlato: 'asc' },
          ],
          include: {
            receta: {
              select: {
                id: true,
                nombre: true,
                foto: true,
                calorias: true,
                tiempoMedio: true,
                raciones: true,
              },
            },
            tuppersDerivados: {
              select: {
                id: true,
                fecha: true,
                tipoComida: true,
                tipoPlato: true,
                numPers: true,
              },
            },
          },
        },
      },
    });
  }

  async update(menuId: number, user: JwtPayload, dto: UpdateMenuDto) {
    const actual = await this.getMenuOrThrow(menuId, user);

    const nuevaIni = dto.fechaIni ? toDateOnly(dto.fechaIni) : actual.fechaIni;
    const nuevaFin = dto.fechaFin ? toDateOnly(dto.fechaFin) : actual.fechaFin;

    if (nuevaFin < nuevaIni) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    if (dto.fechaIni && toIsoDay(nuevaIni) !== toIsoDay(actual.fechaIni)) {
      const conflicto = await this.prisma.menu.findUnique({
        where: {
          userId_fechaIni: { userId: actual.userId, fechaIni: nuevaIni },
        },
        select: { id: true },
      });

      if (conflicto && conflicto.id !== menuId) {
        throw new ConflictException(
          `Ya existe otro menú para la fecha ${toIsoDay(nuevaIni)}.`,
        );
      }
    }

    return this.prisma.menu.update({
      where: { id: menuId },
      data: {
        ...(dto.fechaIni !== undefined && { fechaIni: nuevaIni }),
        ...(dto.fechaFin !== undefined && { fechaFin: nuevaFin }),
        ...(dto.listaCompra !== undefined && {
          listaCompra: dto.listaCompra as Prisma.InputJsonValue,
        }),
      },
    });
  }

  async remove(menuId: number, user: JwtPayload) {
    await this.getMenuOrThrow(menuId, user);

    await this.prisma.menu.delete({ where: { id: menuId } });
    return { mensaje: `Menú ${menuId} eliminado correctamente.` };
  }

  // ============================================================================
  // CASILLAS DE MENÚ Y TUPPERS
  // ============================================================================

  async addCasilla(menuId: number, user: JwtPayload, dto: CreateCasillaDto) {
    const menu = await this.getMenuOrThrow(menuId, user);
    const fecha = toDateOnly(dto.fecha);

    if (fecha < menu.fechaIni || fecha > menu.fechaFin) {
      throw new BadRequestException(
        `La fecha ${toIsoDay(fecha)} debe estar entre ${toIsoDay(menu.fechaIni)} y ${toIsoDay(menu.fechaFin)}.`,
      );
    }

    const duplicada = await this.prisma.casillaMenu.findUnique({
      where: {
        menuId_fecha_tipoComida_tipoPlato: {
          menuId,
          fecha,
          tipoComida: dto.tipoComida,
          tipoPlato: dto.tipoPlato,
        },
      },
      select: { id: true },
    });

    if (duplicada) {
      throw new ConflictException(
        'Ya existe una casilla para esa fecha, tipo de comida y tipo de plato.',
      );
    }

    let recetaIdFinal = dto.recetaId ?? null;
    let racionesFinal = dto.racionesCocinar ?? 1;

    if (dto.casillaOrigenId != null) {
      const origen = await this.prisma.casillaMenu.findFirst({
        where: { id: dto.casillaOrigenId, menuId },
        select: { id: true, casillaOrigenId: true, recetaId: true },
      });

      if (!origen) {
        throw new BadRequestException(
          `La casilla origen ${dto.casillaOrigenId} no existe en este menú.`,
        );
      }

      if (origen.casillaOrigenId !== null) {
        throw new BadRequestException(
          'No se puede encadenar un tupper sobre otro tupper.',
        );
      }

      racionesFinal = 0;
      if (recetaIdFinal === null) {
        recetaIdFinal = origen.recetaId;
      }
    }

    if (recetaIdFinal !== null) {
      const receta = await this.prisma.receta.findFirst({
        where: { id: recetaIdFinal, fechaBaja: null },
        select: { id: true },
      });

      if (!receta) {
        throw new BadRequestException(
          `La receta con ID ${recetaIdFinal} no existe o está dada de baja.`,
        );
      }
    }

    return this.prisma.casillaMenu.create({
      data: {
        menuId,
        fecha,
        tipoComida: dto.tipoComida,
        tipoPlato: dto.tipoPlato,
        numPers: dto.numPers,
        puedeCocinar: dto.puedeCocinar,
        racionesCocinar: racionesFinal,
        casillaOrigenId: dto.casillaOrigenId ?? null,
        recetaId: recetaIdFinal,
      },
      include: {
        receta: {
          select: { id: true, nombre: true, calorias: true, raciones: true },
        },
      },
    });
  }

  async updateCasilla(
    menuId: number,
    casillaId: number,
    user: JwtPayload,
    dto: UpdateCasillaDto,
  ) {
    const menu = await this.getMenuOrThrow(menuId, user);

    const actual = await this.prisma.casillaMenu.findFirst({
      where: { id: casillaId, menuId },
    });

    if (!actual) {
      throw new NotFoundException(
        `Casilla ${casillaId} no encontrada en el menú ${menuId}.`,
      );
    }

    const nuevaFecha = dto.fecha ? toDateOnly(dto.fecha) : actual.fecha;
    if (nuevaFecha < menu.fechaIni || nuevaFecha > menu.fechaFin) {
      throw new BadRequestException(
        `La fecha ${toIsoDay(nuevaFecha)} debe estar entre ${toIsoDay(menu.fechaIni)} y ${toIsoDay(menu.fechaFin)}.`,
      );
    }

    let racionesFinal = dto.racionesCocinar;
    let recetaIdFinal = dto.recetaId;

    if (dto.casillaOrigenId !== undefined && dto.casillaOrigenId !== null) {
      if (dto.casillaOrigenId === casillaId) {
        throw new BadRequestException(
          'Una casilla no puede ser su propia casilla origen.',
        );
      }

      const origen = await this.prisma.casillaMenu.findFirst({
        where: { id: dto.casillaOrigenId, menuId },
        select: { id: true, casillaOrigenId: true, recetaId: true },
      });

      if (!origen) {
        throw new BadRequestException(
          `La casilla origen ${dto.casillaOrigenId} no existe en este menú.`,
        );
      }

      if (origen.casillaOrigenId !== null) {
        throw new BadRequestException(
          'No se puede encadenar un tupper sobre otro tupper.',
        );
      }

      racionesFinal = 0;
      if (recetaIdFinal === undefined) {
        recetaIdFinal = origen.recetaId;
      }
    }

    if (recetaIdFinal !== undefined && recetaIdFinal !== null) {
      const receta = await this.prisma.receta.findFirst({
        where: { id: recetaIdFinal, fechaBaja: null },
        select: { id: true },
      });

      if (!receta) {
        throw new BadRequestException(
          `La receta con ID ${recetaIdFinal} no existe o está dada de baja.`,
        );
      }
    }

    return this.prisma.casillaMenu.update({
      where: { id: casillaId },
      data: {
        ...(dto.fecha !== undefined && { fecha: nuevaFecha }),
        ...(dto.tipoComida !== undefined && { tipoComida: dto.tipoComida }),
        ...(dto.tipoPlato !== undefined && { tipoPlato: dto.tipoPlato }),
        ...(dto.numPers !== undefined && { numPers: dto.numPers }),
        ...(dto.puedeCocinar !== undefined && {
          puedeCocinar: dto.puedeCocinar,
        }),
        ...(racionesFinal !== undefined && { racionesCocinar: racionesFinal }),
        ...(dto.casillaOrigenId !== undefined && {
          casillaOrigenId: dto.casillaOrigenId,
        }),
        ...(recetaIdFinal !== undefined && { recetaId: recetaIdFinal }),
      },
      include: {
        receta: {
          select: { id: true, nombre: true, calorias: true, raciones: true },
        },
      },
    });
  }

  async removeCasilla(menuId: number, casillaId: number, user: JwtPayload) {
    await this.getMenuOrThrow(menuId, user);

    const actual = await this.prisma.casillaMenu.findFirst({
      where: { id: casillaId, menuId },
      select: { id: true },
    });

    if (!actual) {
      throw new NotFoundException(
        `Casilla ${casillaId} no encontrada en el menú ${menuId}.`,
      );
    }

    await this.prisma.casillaMenu.delete({ where: { id: casillaId } });
    return { mensaje: `Casilla ${casillaId} eliminada correctamente.` };
  }

  // ============================================================================
  // GENERACIÓN AUTOMÁTICA DE LISTA DE LA COMPRA
  // ============================================================================

  async generarListaCompra(menuId: number, user: JwtPayload) {
    await this.getMenuOrThrow(menuId, user);

    const casillas = await this.prisma.casillaMenu.findMany({
      where: {
        menuId,
        racionesCocinar: { gt: 0 },
        recetaId: { not: null },
      },
      include: {
        receta: {
          select: {
            id: true,
            raciones: true,
            ingredientes: {
              include: {
                ingrediente: {
                  select: {
                    id: true,
                    name: true,
                    subcategoria: {
                      select: {
                        name: true,
                        categoria: { select: { id: true, name: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const acumulador = new Map<
      number,
      {
        ingredienteId: number;
        nombre: string;
        categoria: string;
        subcategoria: string;
        gramos: number;
        comprado: boolean;
      }
    >();

    for (const casilla of casillas) {
      if (!casilla.receta || casilla.receta.raciones <= 0) continue;

      const factor = casilla.racionesCocinar / casilla.receta.raciones;

      for (const item of casilla.receta.ingredientes) {
        const gramosNecesarios = Number(item.cantidad) * factor;
        const previo = acumulador.get(item.ingredienteId);

        if (previo) {
          previo.gramos = round2(previo.gramos + gramosNecesarios);
        } else {
          acumulador.set(item.ingredienteId, {
            ingredienteId: item.ingredienteId,
            nombre: item.ingrediente.name,
            categoria: item.ingrediente.subcategoria.categoria.name,
            subcategoria: item.ingrediente.subcategoria.name,
            gramos: round2(gramosNecesarios),
            comprado: false,
          });
        }
      }
    }

    const items = Array.from(acumulador.values()).sort(
      (a, b) =>
        a.categoria.localeCompare(b.categoria) ||
        a.nombre.localeCompare(b.nombre),
    );

    const listaCompra = {
      generadaEn: new Date().toISOString(),
      totalIngredientes: items.length,
      items,
    };

    await this.prisma.menu.update({
      where: { id: menuId },
      data: {
        listaCompra: listaCompra as unknown as Prisma.InputJsonValue,
      },
    });

    return listaCompra;
  }
}