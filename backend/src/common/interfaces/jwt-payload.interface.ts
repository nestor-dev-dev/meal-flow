export interface JwtPayload {
  sub: number;
  usuario: string;
  correo: string;
  esAdmin: boolean;
}