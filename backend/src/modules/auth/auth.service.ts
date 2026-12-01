import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import type { JwtPayload } from '../../common/interfaces/jwt-payload.interface.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';

const SALT_ROUNDS = 10;

const PUBLIC_USER_SELECT = {
  id: true,
  nombre: true,
  usuario: true,
  correo: true,
  esAdmin: true,
  fotoPerfil: true,
  fotoApaisada: true,
  tiempoMaxCocina: true,
  interesEnAprender: true,
  frecCompra: true,
  objetivoCalorico: true,
  dieta: true,
  utensiliosCocina: true,
  numSeguidores: true,
  numSeguidos: true,
  fechaCreacion: true,
} as const;

const ME_USER_SELECT = {
  ...PUBLIC_USER_SELECT,
  peso: true,
  fechaNacimiento: true,
  sexo: true,
  altura: true,
  nivelActividad: true,
  ritmoVarianzaPeso: true,
  horarioSemanal: true,
} as const;

@Injectable()
export class AuthService {
  private lastDevAdminToken: { token: string; expiresAt: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const correoNormalizado = dto.correo.trim().toLowerCase();
    const usuarioNormalizado = dto.usuario.trim().toLowerCase();

    const existente = await this.prisma.usuario.findFirst({
      where: {
        OR: [{ correo: correoNormalizado }, { usuario: usuarioNormalizado }],
      },
      select: { correo: true, usuario: true },
    });

    if (existente) {
      if (existente.correo === correoNormalizado) {
        throw new ConflictException('Ese correo ya está registrado.');
      }
      throw new ConflictException('Ese nombre de usuario ya está en uso.');
    }

    const contrasenaHash = await bcrypt.hash(dto.contrasena, SALT_ROUNDS);

    const user = await this.prisma.usuario.create({
      data: {
        nombre: dto.nombre.trim(),
        usuario: usuarioNormalizado,
        correo: correoNormalizado,
        contrasenaHash,
      },
      select: PUBLIC_USER_SELECT,
    });

    const accessToken = await this.signToken(user);

    return { accessToken, user };
  }

  async login(dto: LoginDto) {
    const identificador = dto.identificador.trim().toLowerCase();

    const userRecord = await this.prisma.usuario.findFirst({
      where: {
        OR: [{ correo: identificador }, { usuario: identificador }],
      },
      select: {
        ...ME_USER_SELECT,
        contrasenaHash: true,
      },
    });

    if (!userRecord?.contrasenaHash) {
      throw new UnauthorizedException('Credenciales inválidas.');
    }

    const passwordValida = await bcrypt.compare(
      dto.contrasena,
      userRecord.contrasenaHash,
    );

    if (!passwordValida) {
      throw new UnauthorizedException('Credenciales inválidas.');
    }

    const { contrasenaHash: _, ...user } = userRecord;
    const accessToken = await this.signToken(user);

    return { accessToken, user };
  }

  async getMe(userId: number) {
    const user = await this.prisma.usuario.findUnique({
      where: { id: userId },
      select: ME_USER_SELECT,
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado.');
    }

    return user;
  }

  getLastDevAdminToken(): string | null {
    if (process.env.NODE_ENV !== 'development' || !this.lastDevAdminToken) {
      return null;
    }
    if (Date.now() >= this.lastDevAdminToken.expiresAt) {
      this.lastDevAdminToken = null;
      return null;
    }
    return this.lastDevAdminToken.token;
  }

  private async signToken(user: {
    id: number;
    usuario: string;
    correo: string;
    esAdmin: boolean;
  }): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      usuario: user.usuario,
      correo: user.correo,
      esAdmin: user.esAdmin,
    };

    const token = await this.jwtService.signAsync(payload);

    if (process.env.NODE_ENV === 'development' && user.esAdmin) {
      this.lastDevAdminToken = {
        token,
        expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
      };
    }

    return token;
  }
}