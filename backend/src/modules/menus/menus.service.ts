import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../../common/interfaces/jwt-payload.interface.js';
import {
  FrecuenciaCompra,
  NivelInteres,
  Prisma,
  UtensilioCocina,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { calcularObjetivosDiarios } from '../algorithm/engine/biometrics.engine.js';
import {
  HorarioSemanal,
  planificarMenuEnMemoria,
} from '../algorithm/engine/menu-planner.engine.js';
import {
  construirListaCompra,
  formatearCantidadCompra,
  ListaCompraGenerada,
} from '../algorithm/engine/shopping-list.engine.js';
import { PoolBuilderService } from '../algorithm/pool-builder.service.js';
import { CreateCasillaDto } from './dto/create-casilla.dto.js';
import { CreateMenuDto } from './dto/create-menu.dto.js';
import {
  GenerateMenuDto,
  PreviewMenuInvitadoDto,
} from './dto/generate-menu.dto.js';
import { UpdateCasillaDto } from './dto/update-casilla.dto.js';
import { UpdateListaCompraItemDto } from './dto/update-lista-compra-item.dto.js';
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

const UTENSILIOS_DEFAULT: UtensilioCocina[] = [
  UtensilioCocina.SARTEN,
  UtensilioCocina.OLLA,
  UtensilioCocina.OLLA_EXPRES,
  UtensilioCocina.HORNO,
  UtensilioCocina.MICROONDAS,
];

@Injectable()
export class MenusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly poolBuilder: PoolBuilderService,
  ) {}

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
  // GENERACIÓN AUTOMÁTICA DE MENÚS (ALGORITMOS 1 + 2 + 3 + 5)
  // ============================================================================

  async previewMenuInvitado(dto: PreviewMenuInvitadoDto) {
    const fechaInicio = dto.fechaInicio
      ? toDateOnly(dto.fechaInicio)
      : toDateOnly(new Date());

    const objetivos = calcularObjetivosDiarios({
      peso: dto.peso,
      altura: dto.altura,
      fechaNacimiento: dto.fechaNacimiento,
      sexo: dto.sexo,
      nivelActividad: dto.nivelActividad,
      objetivoCalorico: dto.objetivoCalorico,
      ritmoVarianzaPeso: dto.ritmoVarianzaPeso,
      dieta: dto.dieta ?? [],
    });

    const frecCompra = dto.frecCompra ?? FrecuenciaCompra.SEMANAL;
    const interesEnAprender = dto.interesEnAprender ?? NivelInteres.MEDIO;
    const tiempoMaxCocina = dto.tiempoMaxCocina ?? 45;
    const horarioSemanal = (dto.horarioSemanal as HorarioSemanal) ?? null;

    const pool = await this.poolBuilder.construirPool({
      userId: null,
      alergiasIds: dto.alergiasIds ?? [],
      guardadasIds: [],
      dieta: dto.dieta ?? [],
      utensiliosCocina: dto.utensiliosCocina ?? UTENSILIOS_DEFAULT,
      frecCompra,
      interesEnAprender,
      horarioSemanal,
      tiempoMaxCocina,
      objetivos,
    });

    try {
      const plan = planificarMenuEnMemoria({
        pool,
        objetivos,
        horarioSemanal,
        tiempoMaxCocina,
        frecCompra,
        fechaInicio,
        interesEnAprender,
        esInvitado: true,
      });

      return {
        modo: 'PREVIEW_INVITADO',
        objetivos,
        ...plan,
      };
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'No se pudo generar el menú.',
      );
    }
  }

  async generarMenuUsuario(userId: number, dto: GenerateMenuDto) {
    const [usuario, alergias, guardadas, algoRecetas, algoIngs] =
      await Promise.all([
        this.prisma.usuario.findUnique({
          where: { id: userId },
          select: {
            peso: true,
            altura: true,
            fechaNacimiento: true,
            sexo: true,
            nivelActividad: true,
            objetivoCalorico: true,
            ritmoVarianzaPeso: true,
            dieta: true,
            utensiliosCocina: true,
            frecCompra: true,
            interesEnAprender: true,
            tiempoMaxCocina: true,
            horarioSemanal: true,
          },
        }),
        this.prisma.noPuedeTomar.findMany({
          where: { userId },
          select: { ingredienteId: true },
        }),
        this.prisma.leGusta.findMany({
          where: { userId },
          select: { recetaId: true },
        }),
        this.prisma.algoritmoReceta.findMany({
          where: { userId },
          select: { recetaId: true, puntuacion: true },
        }),
        this.prisma.algoritmoIngrediente.findMany({
          where: { userId },
          select: { ingredienteId: true, puntuacion: true },
        }),
      ]);

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    const fechaInicio = dto.fechaInicio
      ? toDateOnly(dto.fechaInicio)
      : toDateOnly(new Date());

    const objetivos = calcularObjetivosDiarios({
      peso: usuario.peso !== null ? Number(usuario.peso) : null,
      altura: usuario.altura,
      fechaNacimiento: usuario.fechaNacimiento,
      sexo: usuario.sexo,
      nivelActividad: usuario.nivelActividad,
      objetivoCalorico: usuario.objetivoCalorico,
      ritmoVarianzaPeso:
        usuario.ritmoVarianzaPeso !== null
          ? Number(usuario.ritmoVarianzaPeso)
          : null,
      dieta: usuario.dieta,
    });

    const horarioSemanal =
      (usuario.horarioSemanal as unknown as HorarioSemanal | null) ?? null;

    const pool = await this.poolBuilder.construirPool({
      userId,
      alergiasIds: alergias.map((a) => a.ingredienteId),
      guardadasIds: guardadas.map((g) => g.recetaId),
      dieta: usuario.dieta,
      utensiliosCocina: usuario.utensiliosCocina,
      frecCompra: usuario.frecCompra,
      interesEnAprender: usuario.interesEnAprender,
      horarioSemanal,
      tiempoMaxCocina: usuario.tiempoMaxCocina,
      objetivos,
    });

    let plan;
    try {
      plan = planificarMenuEnMemoria({
        pool,
        objetivos,
        horarioSemanal,
        tiempoMaxCocina: usuario.tiempoMaxCocina,
        frecCompra: usuario.frecCompra,
        fechaInicio,
        interesEnAprender: usuario.interesEnAprender,
        esInvitado: false,
        afinidadesReceta: new Map(
          algoRecetas.map((r) => [r.recetaId, r.puntuacion]),
        ),
        afinidadesIngrediente: new Map(
          algoIngs.map((i) => [i.ingredienteId, i.puntuacion]),
        ),
      });
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'No se pudo generar el menú.',
      );
    }

    const fechaIniDate = toDateOnly(plan.fechaIni);
    const fechaFinDate = toDateOnly(plan.fechaFin);

    const existente = await this.prisma.menu.findUnique({
      where: { userId_fechaIni: { userId, fechaIni: fechaIniDate } },
      select: { id: true },
    });

    if (existente) {
      throw new ConflictException(
        `Ya tienes un menú que empieza el ${plan.fechaIni} (ID ${existente.id}).`,
      );
    }

    const menuCreado = await this.prisma.$transaction(async (tx) => {
      const menu = await tx.menu.create({
        data: {
          userId,
          fechaIni: fechaIniDate,
          fechaFin: fechaFinDate,
          listaCompra: plan.listaCompra as unknown as Prisma.InputJsonValue,
        },
      });

      const idPorTempId = new Map<string, number>();

      // 1º Insertar casillas que NO son tuppers
      for (const c of plan.casillas.filter((x) => x.origenTempId === null)) {
        const creada = await tx.casillaMenu.create({
          data: {
            menuId: menu.id,
            fecha: toDateOnly(c.fecha),
            tipoComida: c.tipoComida,
            tipoPlato: c.tipoPlato,
            numPers: c.numPers,
            puedeCocinar: c.puedeCocinar,
            racionesCocinar: c.racionesCocinar,
            casillaOrigenId: null,
            recetaId: c.recetaId,
          },
          select: { id: true },
        });
        idPorTempId.set(c.tempId, creada.id);
      }

      // 2º Insertar casillas tupper enlazadas a su casillaOrigenId real
      for (const c of plan.casillas.filter((x) => x.origenTempId !== null)) {
        const origenId = idPorTempId.get(c.origenTempId!) ?? null;
        await tx.casillaMenu.create({
          data: {
            menuId: menu.id,
            fecha: toDateOnly(c.fecha),
            tipoComida: c.tipoComida,
            tipoPlato: c.tipoPlato,
            numPers: c.numPers,
            puedeCocinar: c.puedeCocinar,
            racionesCocinar: 0,
            casillaOrigenId: origenId,
            recetaId: c.recetaId,
          },
        });
      }

      return tx.menu.findUnique({
        where: { id: menu.id },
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
            },
          },
        },
      });
    });

    return {
      menu: menuCreado,
      errorGlobal: plan.errorGlobal,
      avisos: plan.avisos,
      objetivos,
    };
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
  // LISTA DE LA COMPRA INTELIGENTE (ALGORITMO 5)
  // ============================================================================

  async generarListaCompra(menuId: number, user: JwtPayload) {
    const menu = await this.getMenuOrThrow(menuId, user);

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
                    medicionesAlternativas: {
                      select: { id: true, nombre: true, gramos: true },
                      orderBy: { id: 'asc' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const listaPrevia =
      (menu.listaCompra as unknown as ListaCompraGenerada | null) ?? null;

    const listaCompra = construirListaCompra(
      casillas.map((c) => ({
        fecha: c.fecha,
        racionesCocinar: c.racionesCocinar,
        receta: c.receta
          ? {
              id: c.receta.id,
              raciones: c.receta.raciones,
              ingredientes: c.receta.ingredientes.map((ri) => ({
                ingredienteId: ri.ingredienteId,
                cantidad: Number(ri.cantidad),
                ingrediente: {
                  id: ri.ingrediente.id,
                  name: ri.ingrediente.name,
                  subcategoria: ri.ingrediente.subcategoria,
                  medicionesAlternativas: (
                    ri.ingrediente.medicionesAlternativas ?? []
                  ).map((m) => ({
                    id: m.id,
                    nombre: m.nombre,
                    gramos: Number(m.gramos),
                  })),
                },
              })),
            }
          : null,
      })),
      listaPrevia,
    );

    await this.prisma.menu.update({
      where: { id: menuId },
      data: {
        listaCompra: listaCompra as unknown as Prisma.InputJsonValue,
      },
    });

    return listaCompra;
  }

  async updateItemListaCompra(
    menuId: number,
    ingredienteId: number,
    user: JwtPayload,
    dto: UpdateListaCompraItemDto,
  ) {
    const menu = await this.getMenuOrThrow(menuId, user);
    const lista =
      (menu.listaCompra as unknown as ListaCompraGenerada | null) ?? null;

    if (!lista || !Array.isArray(lista.items)) {
      throw new NotFoundException(
        'Este menú todavía no tiene una lista de la compra generada.',
      );
    }

    const index = lista.items.findIndex(
      (i) => i.ingredienteId === ingredienteId,
    );
    if (index === -1) {
      throw new NotFoundException(
        `Ingrediente ${ingredienteId} no encontrado en la lista de la compra.`,
      );
    }

    const actual = lista.items[index];
    const nuevosNecesarios =
      dto.gramosExtra !== undefined
        ? round2(actual.gramosNecesarios + dto.gramosExtra)
        : actual.gramosNecesarios;
    const nuevosEnCasa =
      dto.gramosEnCasa !== undefined
        ? round2(dto.gramosEnCasa)
        : actual.gramosEnCasa;
    const gramosRestantes = round2(Math.max(0, nuevosNecesarios - nuevosEnCasa));

    const mediciones = await this.prisma.medicionAlternativa.findMany({
      where: { ingredientId: ingredienteId },
      select: { id: true, nombre: true, gramos: true },
      orderBy: { id: 'asc' },
    });

    const { textoMostrado, unidadSugerida } = formatearCantidadCompra(
      gramosRestantes,
      mediciones.map((m) => ({
        id: m.id,
        nombre: m.nombre,
        gramos: Number(m.gramos),
      })),
    );

    const actualizado = {
      ...actual,
      gramosNecesarios: nuevosNecesarios,
      gramosEnCasa: nuevosEnCasa,
      gramos: gramosRestantes,
      textoMostrado,
      unidadSugerida,
      comprado: dto.comprado !== undefined ? dto.comprado : actual.comprado,
    };

    const itemsActualizados = [...lista.items];
    itemsActualizados[index] = actualizado;

    const nuevaLista: ListaCompraGenerada = {
      ...lista,
      items: itemsActualizados,
    };

    await this.prisma.menu.update({
      where: { id: menuId },
      data: {
        listaCompra: nuevaLista as unknown as Prisma.InputJsonValue,
      },
    });

    return actualizado;
  }
}