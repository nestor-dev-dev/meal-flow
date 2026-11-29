import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // CORS para conectar con el frontend
  app.enableCors();

  // Validación estricta global de DTOs
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Traducción automática de errores de Prisma a códigos HTTP
  app.useGlobalFilters(new PrismaExceptionFilter());

  // Documentación interactiva Swagger UI en /api/docs
  const swaggerConfig = new DocumentBuilder()
    .setTitle('API de Recetas y Planificación')
    .setDescription(
      'API REST de planificación de menús, recetas, ingredientes y red social.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  console.log(`🚀 API lista en:     http://localhost:${port}`);
  console.log(`📚 Swagger UI en:    http://localhost:${port}/api/docs`);
}

await bootstrap();