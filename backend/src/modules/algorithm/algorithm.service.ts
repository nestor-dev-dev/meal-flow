import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PreviewObjetivosDto } from './dto/preview-objetivos.dto.js';
import {
  calcularObjetivosDiarios,
  ObjetivosNutricionalesDiarios,
  validarDietasCompatibles,
} from './engine/biometrics.engine.js';

@Injectable()
export class AlgorithmService {
  constructor(private readonly prisma: PrismaService) {}

  async getObjetivosUsuario(
    userId: number,
  ): Promise<ObjetivosNutricionalesDiarios> {
    const usuario = await this.prisma.usuario.findUnique({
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
      },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    return calcularObjetivosDiarios({
      peso: usuario.peso != null ? Number(usuario.peso) : null,
      altura: usuario.altura,
      fechaNacimiento: usuario.fechaNacimiento,
      sexo: usuario.sexo,
      nivelActividad: usuario.nivelActividad,
      objetivoCalorico: usuario.objetivoCalorico,
      ritmoVarianzaPeso:
        usuario.ritmoVarianzaPeso != null
          ? Number(usuario.ritmoVarianzaPeso)
          : null,
      dieta: usuario.dieta,
    });
  }

  previewObjetivosInvitado(
    dto: PreviewObjetivosDto,
  ): ObjetivosNutricionalesDiarios {
    const errorDieta = validarDietasCompatibles(dto.dieta);
    if (errorDieta) {
      throw new BadRequestException(errorDieta);
    }

    return calcularObjetivosDiarios(dto);
  }
}