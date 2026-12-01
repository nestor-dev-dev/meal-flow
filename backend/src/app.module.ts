import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AdminGuard } from './common/guards/admin.guard.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { AlgorithmModule } from './modules/algorithm/algorithm.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { IngredientsModule } from './modules/ingredients/ingredients.module.js';
import { MenusModule } from './modules/menus/menus.module.js';
import { RecipesModule } from './modules/recipes/recipes.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    IngredientsModule,
    RecipesModule,
    MenusModule,
    AlgorithmModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AdminGuard,
    },
  ],
})
export class AppModule {}