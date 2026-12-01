import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PrismaExceptionFilter } from '../src/common/filters/prisma-exception.filter.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

function addDaysIso(base: Date, days: number): string {
  const d = new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()),
  );
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function getNextMondayUtc(): Date {
  const now = new Date();
  const hoy = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const diff = (8 - hoy.getUTCDay()) % 7 || 7;
  hoy.setUTCDate(hoy.getUTCDate() + diff);
  return hoy;
}

describe('API E2E Suite (Auth, Users, Ingredients, Recipes, Menus, Algorithm)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runId = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const password = 'PasswordE2E123!';

  // Fechas dinámicas (siempre a futuro -> la suite nunca caduca)
  const nextMonday = getNextMondayUtc();
  const lunesIso = addDaysIso(nextMonday, 0);
  const martesIso = addDaysIso(nextMonday, 1);
  const miercolesIso = addDaysIso(nextMonday, 2);
  const domingoIso = addDaysIso(nextMonday, 6);
  const fueraDeRangoIso = addDaysIso(nextMonday, 11);

  // Usuarios de prueba aislados
  let userToken = '';
  let userId = 0;
  const userUsername = `user_${runId}`;
  const userEmail = `user_${runId}@e2e.test`;

  let adminToken = '';
  let adminId = 0;
  const adminUsername = `admin_${runId}`;
  const adminEmail = `admin_${runId}@e2e.test`;

  // Registro de IDs creados para limpieza blindada en afterAll
  const createdCategoryIds: number[] = [];
  const createdSubcategoryIds: number[] = [];
  const createdIngredientIds: number[] = [];
  const createdSolicitudIds: number[] = [];
  const createdRecipeIds: number[] = [];
  const createdMenuIds: number[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new PrismaExceptionFilter());
    await app.init();

    prisma = app.get(PrismaService);

    const userRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        nombre: 'Usuario E2E',
        usuario: userUsername,
        correo: userEmail,
        contrasena: password,
      })
      .expect(201);

    userToken = userRes.body.accessToken;
    userId = userRes.body.user.id;

    const adminReg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        nombre: 'Admin E2E',
        usuario: adminUsername,
        correo: adminEmail,
        contrasena: password,
      })
      .expect(201);

    adminId = adminReg.body.user.id;

    await prisma.usuario.update({
      where: { id: adminId },
      data: { esAdmin: true },
    });

    const adminLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ identificador: adminEmail, contrasena: password })
      .expect(200);

    adminToken = adminLogin.body.accessToken;
  });

  afterAll(async () => {
    try {
      const testUserIds = [userId, adminId].filter((id) => id > 0);
      if (testUserIds.length > 0) {
        await prisma.menu.deleteMany({
          where: { userId: { in: testUserIds } },
        });
        await prisma.algoritmoReceta.deleteMany({
          where: { userId: { in: testUserIds } },
        });
        await prisma.algoritmoIngrediente.deleteMany({
          where: { userId: { in: testUserIds } },
        });
        await prisma.noPuedeTomar.deleteMany({
          where: { userId: { in: testUserIds } },
        });
      }
      if (createdMenuIds.length > 0) {
        await prisma.menu.deleteMany({ where: { id: { in: createdMenuIds } } });
      }
      if (createdRecipeIds.length > 0) {
        await prisma.algoritmoReceta.deleteMany({
          where: { recetaId: { in: createdRecipeIds } },
        });
        await prisma.casillaMenu.deleteMany({
          where: { recetaId: { in: createdRecipeIds } },
        });
        await prisma.resena.deleteMany({
          where: { recetaId: { in: createdRecipeIds } },
        });
        await prisma.leGusta.deleteMany({
          where: { recetaId: { in: createdRecipeIds } },
        });
        await prisma.recetaIngrediente.deleteMany({
          where: { recetaId: { in: createdRecipeIds } },
        });
        await prisma.receta.deleteMany({
          where: { id: { in: createdRecipeIds } },
        });
      }
      if (createdIngredientIds.length > 0) {
        await prisma.algoritmoIngrediente.deleteMany({
          where: { ingredienteId: { in: createdIngredientIds } },
        });
        await prisma.medicionAlternativa.deleteMany({
          where: { ingredientId: { in: createdIngredientIds } },
        });
        await prisma.ingredienteSubcategoriaSecundaria.deleteMany({
          where: { ingredientId: { in: createdIngredientIds } },
        });
        await prisma.ingrediente.deleteMany({
          where: { id: { in: createdIngredientIds } },
        });
      }
      if (createdSubcategoryIds.length > 0) {
        await prisma.subCategoria.deleteMany({
          where: { id: { in: createdSubcategoryIds } },
        });
      }
      if (createdCategoryIds.length > 0) {
        await prisma.categoria.deleteMany({
          where: { id: { in: createdCategoryIds } },
        });
      }
      if (createdSolicitudIds.length > 0) {
        await prisma.solicitudIngrediente.deleteMany({
          where: { id: { in: createdSolicitudIds } },
        });
      }
      if (testUserIds.length > 0) {
        await prisma.sigue.deleteMany({
          where: {
            OR: [
              { seguidorId: { in: testUserIds } },
              { seguidoId: { in: testUserIds } },
            ],
          },
        });
        await prisma.usuario.deleteMany({ where: { id: { in: testUserIds } } });
      }
    } finally {
      await app.close();
    }
  });

  // ==========================================================================
  // 1. SEGURIDAD GLOBAL, VALIDATION PIPE Y AUTH
  // ==========================================================================
  describe('1. Seguridad global y Auth', () => {
    it('rechaza rutas privadas sin token (401) y con token manipulado (401)', async () => {
      await request(app.getHttpServer()).get('/auth/me').expect(401);
      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', 'Bearer token.falso.123')
        .expect(401);
    });

    it('rechaza campos extra no permitidos por forbidNonWhitelisted (400)', async () => {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          identificador: userEmail,
          contrasena: password,
          esAdmin: true,
        })
        .expect(400);
    });

    it('bloquea registro con correo o usuario duplicado (409)', async () => {
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          nombre: 'Duplicado',
          usuario: `otro_${runId}`,
          correo: userEmail.toUpperCase(),
          contrasena: password,
        })
        .expect(409);

      await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          nombre: 'Duplicado',
          usuario: userUsername.toUpperCase(),
          correo: `otro_${runId}@e2e.test`,
          contrasena: password,
        })
        .expect(409);
    });

    it('rechaza login con contraseña errónea (401) y devuelve perfil en /auth/me (200)', async () => {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ identificador: userUsername, contrasena: 'Incorrecta999!' })
        .expect(401);

      const me = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(me.body.id).toBe(userId);
      expect(me.body.esAdmin).toBe(false);
      expect(me.body.contrasenaHash).toBeUndefined();
      expect(me.body.googleId).toBeUndefined();
    });
  });

  // ==========================================================================
  // 2. USERS (PERFIL, ALERGIAS Y SEGUIDORES)
  // ==========================================================================
  describe('2. Users', () => {
    it('actualiza el perfil biométrico y rechaza dietas contradictorias o horarioSemanal malformado (400)', async () => {
      await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ dieta: ['KETO', 'BAJA_EN_GRASA'] })
        .expect(400);

      await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ horarioSemanal: { diaInventado: { puedeCocinar: true } } })
        .expect(400);

      const res = await request(app.getHttpServer())
        .patch('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ altura: 180, peso: 82.5, tiempoMaxCocina: 40 })
        .expect(200);

      expect(res.body.altura).toBe(180);
      expect(Number(res.body.peso)).toBe(82.5);
      expect(res.body.tiempoMaxCocina).toBe(40);
    });

    it('gestiona alergias (añadir, listar, borrar y 404 al borrar inexistente vía PrismaExceptionFilter)', async () => {
      await request(app.getHttpServer())
        .post('/users/me/alergias/2297')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(201);

      const list = await request(app.getHttpServer())
        .get('/users/me/alergias')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(list.body.some((i: { id: number }) => i.id === 2297)).toBe(true);

      await request(app.getHttpServer())
        .delete('/users/me/alergias/2297')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .delete('/users/me/alergias/2297')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(404);
    });

    it('gestiona seguidores en transacción y diferencia perfil público (invitado vs. autenticado)', async () => {
      await request(app.getHttpServer())
        .post(`/users/${userId}/seguir`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .post(`/users/${adminId}/seguir`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(201);

      await request(app.getHttpServer())
        .post(`/users/${adminId}/seguir`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(409);

      const publicGuest = await request(app.getHttpServer())
        .get(`/users/${adminUsername}`)
        .expect(200);
      expect(publicGuest.body.loSigo).toBe(false);
      expect(publicGuest.body.numSeguidores).toBe(1);

      const publicAuth = await request(app.getHttpServer())
        .get(`/users/${adminUsername}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);
      expect(publicAuth.body.loSigo).toBe(true);

      await request(app.getHttpServer())
        .delete(`/users/${adminId}/seguir`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      const afterUnfollow = await request(app.getHttpServer())
        .get(`/users/${adminUsername}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);
      expect(afterUnfollow.body.loSigo).toBe(false);
      expect(afterUnfollow.body.numSeguidores).toBe(0);
    });
  });

  // ==========================================================================
  // 3. INGREDIENTS + PANEL ADMIN + SOLICITUDES
  // ==========================================================================
  describe('3. Ingredients', () => {
    let catId = 0;
    let subPrimaryId = 0;
    let subSecondaryId = 0;
    let ingId = 0;
    let medicionId = 0;

    it('bloquea rutas [Admin] para usuarios normales (403)', async () => {
      await request(app.getHttpServer())
        .post('/ingredients/categories')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: `CatProhibida_${runId}` })
        .expect(403);

      await request(app.getHttpServer())
        .get('/ingredients/solicitudes')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('ejecuta el ciclo completo Admin: categoría ➔ subcategorías ➔ ingrediente ➔ secundaria ➔ medición', async () => {
      const cat = await request(app.getHttpServer())
        .post('/ingredients/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: `CatE2E_${runId}`, examples: 'Pruebas' })
        .expect(201);
      catId = cat.body.id;
      createdCategoryIds.push(catId);

      const sub1 = await request(app.getHttpServer())
        .post('/ingredients/subcategories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ categoryId: catId, name: `Sub1_${runId}` })
        .expect(201);
      subPrimaryId = sub1.body.id;
      createdSubcategoryIds.push(subPrimaryId);

      const sub2 = await request(app.getHttpServer())
        .post('/ingredients/subcategories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ categoryId: catId, name: `Sub2_${runId}` })
        .expect(201);
      subSecondaryId = sub2.body.id;
      createdSubcategoryIds.push(subSecondaryId);

      const ing = await request(app.getHttpServer())
        .post('/ingredients')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `IngE2E_${runId}`,
          nutriscoreAprox: 'A',
          subcategoryId: subPrimaryId,
          energyKcal: 150,
          proteinG: 20,
          fatG: 4,
          carbsG: 8,
        })
        .expect(201);
      ingId = ing.body.id;
      createdIngredientIds.push(ingId);

      await request(app.getHttpServer())
        .post(`/ingredients/${ingId}/subcategories/${subPrimaryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .post(`/ingredients/${ingId}/subcategories/${subSecondaryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(201);

      const search = await request(app.getHttpServer())
        .get(`/ingredients?subcategoryId=${subSecondaryId}`)
        .expect(200);
      expect(search.body.total).toBe(1);
      expect(search.body.items[0].id).toBe(ingId);

      const med = await request(app.getHttpServer())
        .post(`/ingredients/${ingId}/mediciones`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ nombre: '1 taza e2e', gramos: 120 })
        .expect(201);
      medicionId = med.body.id;

      await request(app.getHttpServer())
        .patch(`/ingredients/${ingId}/mediciones/${medicionId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ gramos: 150 })
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/ingredients/subcategories/${subPrimaryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);

      await request(app.getHttpServer())
        .delete(`/ingredients/categories/${catId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);

      await request(app.getHttpServer())
        .delete(`/ingredients/${ingId}/mediciones/${medicionId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/ingredients/${ingId}/subcategories/${subSecondaryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/ingredients/${ingId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/ingredients/subcategories/${subSecondaryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/ingredients/subcategories/${subPrimaryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .delete(`/ingredients/categories/${catId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
    });

    it('gestiona solicitudes de ingredientes (suma +1 y rechaza si ya existe en BEDCA)', async () => {
      await request(app.getHttpServer())
        .post('/ingredients/solicitudes')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ nombre: 'Arroz' })
        .expect(409);

      const nombreNuevo = `BebidaE2E_${runId}`;
      const s1 = await request(app.getHttpServer())
        .post('/ingredients/solicitudes')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ nombre: nombreNuevo })
        .expect(201);
      createdSolicitudIds.push(s1.body.id);
      expect(s1.body.vecesSolicitado).toBe(1);

      const s2 = await request(app.getHttpServer())
        .post('/ingredients/solicitudes')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ nombre: nombreNuevo.toUpperCase() })
        .expect(201);
      expect(s2.body.vecesSolicitado).toBe(2);

      await request(app.getHttpServer())
        .delete(`/ingredients/solicitudes/${s1.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
    });
  });

  // ==========================================================================
  // 4. RECIPES (MACROS BEDCA, PERMISOS, GUARDADOS, RESEÑAS Y SOFT DELETE)
  // ==========================================================================
  describe('4. Recipes', () => {
    let activeRecipeId = 0;
    let deletedRecipeId = 0;

    it('crea receta con ingredientes BEDCA reales, calcula macros y recalcula al cambiar raciones', async () => {
      const res = await request(app.getHttpServer())
        .post('/recipes')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          nombre: `PolloArroz_${runId}`,
          pasos: ['Cocinar pollo', 'Cocer arroz'],
          dificultad: 'FACIL',
          raciones: 2,
          tiempoEstimado: 25,
          maxNevera: 4,
          esCongelable: true,
          tipoPlato: 'PLATO_PRINCIPAL',
          tipoComida: ['COMIDA', 'CENA'],
          ingredientes: [
            { ingredienteId: 2297, cantidad: 300 },
            { ingredienteId: 2660, cantidad: 160 },
            { ingredienteId: 2376, cantidad: 200 },
            { ingredienteId: 2544, cantidad: 20 },
          ],
        })
        .expect(201);

      activeRecipeId = res.body.id;
      createdRecipeIds.push(activeRecipeId);

      const kcal2Raciones = Number(res.body.calorias);
      expect(kcal2Raciones).toBeGreaterThan(500);
      expect(res.body.puntuacionSalud).toBeGreaterThan(70);

      const updated = await request(app.getHttpServer())
        .patch(`/recipes/${activeRecipeId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ raciones: 4 })
        .expect(200);

      expect(Number(updated.body.calorias)).toBeCloseTo(kcal2Raciones / 2, 1);

      await request(app.getHttpServer())
        .patch(`/recipes/${activeRecipeId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ raciones: 2 })
        .expect(200);
    });

    it('gestiona guardados (LeGusta) y reseñas con notaMedia entre 2 usuarios', async () => {
      await request(app.getHttpServer())
        .post(`/recipes/${activeRecipeId}/guardar`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(201);

      await request(app.getHttpServer())
        .post(`/recipes/${activeRecipeId}/guardar`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(409);

      const saved = await request(app.getHttpServer())
        .get('/recipes/me/guardadas')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);
      expect(saved.body.some((r: { id: number }) => r.id === activeRecipeId)).toBe(
        true,
      );

      const r1 = await request(app.getHttpServer())
        .post(`/recipes/${activeRecipeId}/resenas`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ nota: 5, descripcion: 'Top' })
        .expect(201);
      expect(r1.body.notaMedia).toBe(5);

      const r2 = await request(app.getHttpServer())
        .post(`/recipes/${activeRecipeId}/resenas`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ nota: 3, descripcion: 'Correcta' })
        .expect(201);
      expect(r2.body.notaMedia).toBe(4);

      await request(app.getHttpServer())
        .delete(`/recipes/${activeRecipeId}/resenas`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      const afterDelete = await request(app.getHttpServer())
        .delete(`/recipes/${activeRecipeId}/resenas`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(afterDelete.body.notaMedia).toBeNull();

      await request(app.getHttpServer())
        .delete(`/recipes/${activeRecipeId}/guardar`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);
    });

    it('aplica permisos (403 a terceros) y oculta recetas tras borrado lógico (fechaBaja)', async () => {
      const adminRecipe = await request(app.getHttpServer())
        .post('/recipes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          nombre: `AdminReceta_${runId}`,
          pasos: ['Paso único'],
          dificultad: 'MEDIA',
          raciones: 1,
          tipoPlato: 'PLATO_LIGERO',
          tipoComida: ['CENA'],
          ingredientes: [{ ingredienteId: 2297, cantidad: 100 }],
        })
        .expect(201);

      deletedRecipeId = adminRecipe.body.id;
      createdRecipeIds.push(deletedRecipeId);

      await request(app.getHttpServer())
        .patch(`/recipes/${deletedRecipeId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ nombre: 'Intento Hack' })
        .expect(403);

      await request(app.getHttpServer())
        .delete(`/recipes/${deletedRecipeId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .delete(`/recipes/${deletedRecipeId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/recipes/${deletedRecipeId}`)
        .expect(404);
    });

    // ========================================================================
    // 5. MENUS + CASILLAS + TUPPERS + LISTA DE LA COMPRA
    // ========================================================================
    describe('5. Menus', () => {
      let menuId = 0;
      let casillaCocinaId = 0;
      let casillaTupperId = 0;

      it('valida fechas (400), bloquea solapamientos (409) y aplica permisos dueño/tercero/admin', async () => {
        await request(app.getHttpServer())
          .post('/menus')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ fechaIni: domingoIso, fechaFin: lunesIso })
          .expect(400);

        const menu = await request(app.getHttpServer())
          .post('/menus')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ fechaIni: lunesIso, fechaFin: domingoIso })
          .expect(201);

        menuId = menu.body.id;
        createdMenuIds.push(menuId);

        // Solapamiento parcial (martes a domingo) -> 409
        await request(app.getHttpServer())
          .post('/menus')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ fechaIni: martesIso, fechaFin: domingoIso })
          .expect(409);

        await request(app.getHttpServer())
          .get(`/menus/${menuId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200);
      });

      it('valida casillas (fuera de rango, receta dada de baja, tupper sobre tupper) y calcula listaCompra sin duplicar tuppers', async () => {
        await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: fueraDeRangoIso,
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: true,
          })
          .expect(400);

        await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: lunesIso,
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: true,
            recetaId: deletedRecipeId,
          })
          .expect(400);

        const c1 = await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: lunesIso,
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: true,
            racionesCocinar: 2,
            recetaId: activeRecipeId,
          })
          .expect(201);
        casillaCocinaId = c1.body.id;

        const c2 = await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: martesIso,
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: false,
            racionesCocinar: 2,
            casillaOrigenId: casillaCocinaId,
          })
          .expect(201);
        casillaTupperId = c2.body.id;
        expect(c2.body.racionesCocinar).toBe(0);
        expect(c2.body.recetaId).toBe(activeRecipeId);

        await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: miercolesIso,
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: false,
            casillaOrigenId: casillaTupperId,
          })
          .expect(400);

        const lista = await request(app.getHttpServer())
          .post(`/menus/${menuId}/lista-compra`)
          .set('Authorization', `Bearer ${userToken}`)
          .expect(201);

        expect(lista.body.totalIngredientes).toBe(4);
        const pollo = lista.body.items.find(
          (i: { ingredienteId: number }) => i.ingredienteId === 2297,
        );
        expect(pollo.gramos).toBe(300);

        await request(app.getHttpServer())
          .patch(`/menus/${menuId}/casillas/${casillaCocinaId}`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({ racionesCocinar: 4 })
          .expect(200);

        const listaDoble = await request(app.getHttpServer())
          .post(`/menus/${menuId}/lista-compra`)
          .set('Authorization', `Bearer ${userToken}`)
          .expect(201);

        const polloDoble = listaDoble.body.items.find(
          (i: { ingredienteId: number }) => i.ingredienteId === 2297,
        );
        expect(polloDoble.gramos).toBe(600);

        await request(app.getHttpServer())
          .delete(`/menus/${menuId}`)
          .set('Authorization', `Bearer ${userToken}`)
          .expect(200);
      });
    });

    // ========================================================================
    // 6. FASE 5: MOTORES ALGORÍTMICOS (LOS 8 ALGORITMOS EN PRODUCCIÓN)
    // ========================================================================
    describe('6. Fase 5: Motores Algorítmicos', () => {
      let segundaRecetaId = 0;
      let menuGeneradoId = 0;

      it('calcula objetivos biométricos en modo invitado y autenticado (Algoritmo 1)', async () => {
        const preview = await request(app.getHttpServer())
          .post('/algorithm/objetivos/preview')
          .send({
            peso: 80,
            altura: 180,
            fechaNacimiento: '2000-01-01',
            sexo: 'HOMBRE',
            nivelActividad: 'MODERADO',
            objetivoCalorico: 'PERDER_PESO',
            ritmoVarianzaPeso: 0.5,
            dieta: ['ALTA_PROTEINA'],
          })
          .expect(201);

        expect(preview.body.esPerfilEstandar).toBe(false);
        expect(preview.body.kcalObjetivo).toBeGreaterThan(1800);

        const authObj = await request(app.getHttpServer())
          .get('/algorithm/objetivos')
          .set('Authorization', `Bearer ${userToken}`)
          .expect(200);

        expect(authObj.body.kcalObjetivo).toBeGreaterThanOrEqual(1200);
      });

      it('expande alergias por subcategoría incluyendo trazas secundarias (Algoritmo 8)', async () => {
        const res = await request(app.getHttpServer())
          .post('/users/me/alergias/grupo')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ subcategoryIds: [7] })
          .expect(201);

        expect(res.body.totalCoincidencias).toBeGreaterThan(5);
        expect(
          res.body.ingredientes.some((i: { id: number }) => i.id === 2562),
        ).toBe(true);

        await prisma.noPuedeTomar.deleteMany({ where: { userId } });
      });

      it('registra votación anti-trolls de tiempo, dispara COCINADA y bloquea doble voto con 409 (Algoritmo 7)', async () => {
        const voto1 = await request(app.getHttpServer())
          .post(`/recipes/${activeRecipeId}/votar-tiempo`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({ racionesCocinadas: 2, minutosReales: 30 })
          .expect(201);

        expect(voto1.body.tramo).toBe('SIMPLE');
        expect(voto1.body.tiempoAceptado).toBe(30);

        await request(app.getHttpServer())
          .post(`/recipes/${activeRecipeId}/votar-tiempo`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({ racionesCocinadas: 2, minutosReales: 28 })
          .expect(409);
      });

      it('actualiza afinidad con dislike y ordena el feed con sessionSeed (Algoritmo 6)', async () => {
        const r2 = await request(app.getHttpServer())
          .post('/recipes')
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            nombre: `PastaPollo_${runId}`,
            pasos: ['Cocer pasta', 'Mezclar'],
            dificultad: 'FACIL',
            raciones: 2,
            tiempoEstimado: 20,
            maxNevera: 4,
            esCongelable: true,
            tipoPlato: 'PLATO_PRINCIPAL',
            tipoComida: ['COMIDA', 'CENA'],
            ingredientes: [{ ingredienteId: 2297, cantidad: 250 }],
          })
          .expect(201);

        segundaRecetaId = r2.body.id;
        createdRecipeIds.push(segundaRecetaId);

        // Traza real de activeRecipeId: base 60 -> guardar (+8=68) -> reseña 5★ (+20=88) -> votarTiempo/COCINADA (+4=92)
        const afinidadPrevia = await prisma.algoritmoReceta.findUnique({
          where: { userId_recetaId: { userId, recetaId: activeRecipeId } },
          select: { puntuacion: true },
        });
        expect(afinidadPrevia?.puntuacion).toBe(92);

        const dislike = await request(app.getHttpServer())
          .post(`/recipes/${activeRecipeId}/dislike`)
          .set('Authorization', `Bearer ${userToken}`)
          .expect(201);

        expect(dislike.body.nuevaAfinidadReceta).toBe(67);

        const feed = await request(app.getHttpServer())
          .get('/recipes/feed?page=1&limit=30&seed=999111')
          .set('Authorization', `Bearer ${userToken}`)
          .expect(200);

        expect(feed.body.seed).toBe(999111);
        expect(Array.isArray(feed.body.items)).toBe(true);
        expect(feed.body.items.length).toBeGreaterThanOrEqual(2);
      });

      it('genera preview invitado y menú en BD con tuppers, reroll (cascada + merge + afinidad) y alta puntual (ambas ramas)', async () => {
        await request(app.getHttpServer())
          .patch('/users/me')
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            horarioSemanal: {
              lunes: {
                puedeCocinar: true,
                tiempoDisponible: 45,
                comidas: [
                  {
                    tipoComida: 'COMIDA',
                    tipoPlato: 'PLATO_PRINCIPAL',
                    numPers: 1,
                    requiereTupper: false,
                  },
                ],
              },
              martes: {
                puedeCocinar: false,
                comidas: [
                  {
                    tipoComida: 'COMIDA',
                    tipoPlato: 'PLATO_PRINCIPAL',
                    numPers: 1,
                    requiereTupper: true,
                  },
                ],
              },
              miercoles: {
                puedeCocinar: false,
                comidas: [],
              },
            },
          })
          .expect(200);

        // 1) Preview invitado stateless
        const preview = await request(app.getHttpServer())
          .post('/menus/preview')
          .send({
            fechaInicio: lunesIso,
            horarioSemanal: {
              lunes: {
                puedeCocinar: true,
                tiempoDisponible: 45,
                comidas: [
                  {
                    tipoComida: 'COMIDA',
                    tipoPlato: 'PLATO_PRINCIPAL',
                    numPers: 1,
                    requiereTupper: false,
                  },
                ],
              },
            },
          })
          .expect(201);

        expect(preview.body.modo).toBe('PREVIEW_INVITADO');
        expect(preview.body.casillas.length).toBe(1);

        // 2) Generación completa en BD
        const generado = await request(app.getHttpServer())
          .post('/menus/generar')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ fechaInicio: lunesIso })
          .expect(201);

        menuGeneradoId = generado.body.menu.id;
        createdMenuIds.push(menuGeneradoId);

        const casillas = generado.body.menu.casillas;
        expect(casillas).toHaveLength(2);
        const casillaLunes = casillas.find(
          (c: { racionesCocinar: number }) => c.racionesCocinar === 2,
        );
        const casillaMartesTupper = casillas.find(
          (c: { racionesCocinar: number }) => c.racionesCocinar === 0,
        );
        expect(casillaLunes).toBeDefined();
        expect(casillaMartesTupper).toBeDefined();
        expect(casillaMartesTupper.casillaOrigenId).toBe(casillaLunes.id);

        // Marcar despensa + gramosExtra antes del reroll para verificar merge completo de listaCompra
        await request(app.getHttpServer())
          .patch(`/menus/${menuGeneradoId}/lista-compra/items/2297`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({ gramosEnCasa: 50, gramosExtra: 100 })
          .expect(200);

        // 3) Reroll sobre el tupper del martes -> redirige al lunes, actualiza cascada y penaliza receta vieja (-10)
        const recetaAntesReroll = casillaLunes.recetaId;
        const afinidadAntesReroll = await prisma.algoritmoReceta.findUnique({
          where: {
            userId_recetaId: { userId, recetaId: recetaAntesReroll },
          },
          select: { puntuacion: true },
        });
        const puntuacionBaseReroll = afinidadAntesReroll?.puntuacion ?? 60;

        const reroll = await request(app.getHttpServer())
          .post(
            `/menus/${menuGeneradoId}/casillas/${casillaMartesTupper.id}/reroll`,
          )
          .set('Authorization', `Bearer ${userToken}`)
          .send({})
          .expect(201);

        expect(reroll.body.casillaActualizadaId).toBe(casillaLunes.id);
        expect(reroll.body.redirigidaDesdeCasillaId).toBe(
          casillaMartesTupper.id,
        );
        expect(reroll.body.tuppersActualizados).toBe(1);
        expect(reroll.body.recetaNueva.id).not.toBe(recetaAntesReroll);

        // Verificar persistencia real en BD (origen + tupper + penalización exacta -10 + merge despensa/extra)
        const [origenDb, tupperDb, afinidadVieja] = await Promise.all([
          prisma.casillaMenu.findUnique({ where: { id: casillaLunes.id } }),
          prisma.casillaMenu.findUnique({
            where: { id: casillaMartesTupper.id },
          }),
          prisma.algoritmoReceta.findUnique({
            where: {
              userId_recetaId: { userId, recetaId: recetaAntesReroll },
            },
          }),
        ]);
        expect(origenDb?.recetaId).toBe(reroll.body.recetaNueva.id);
        expect(tupperDb?.recetaId).toBe(reroll.body.recetaNueva.id);
        expect(afinidadVieja?.puntuacion).toBe(
          Math.max(0, puntuacionBaseReroll - 10),
        );

        const polloMerge = reroll.body.listaCompra.items.find(
          (i: { ingredienteId: number }) => i.ingredienteId === 2297,
        );
        if (polloMerge) {
          expect(polloMerge.gramosEnCasa).toBe(50);
          expect(polloMerge.gramosExtra).toBe(100);
        }

        // 4A) Alta puntual ("+") el miércoles (día NO cocinable) -> ASIGNADA_COMO_TUPPER del lunes
        const altaTupper = await request(app.getHttpServer())
          .post(`/menus/${menuGeneradoId}/casillas/alta-puntual`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: miercolesIso,
            tipoComida: 'CENA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
          })
          .expect(201);

        expect(altaTupper.body.modalidad).toBe('ASIGNADA_COMO_TUPPER');
        expect(altaTupper.body.casillaOrigenId).toBe(casillaLunes.id);
        expect(altaTupper.body.casilla.racionesCocinar).toBe(0);

        const origenTrasAlta = await prisma.casillaMenu.findUnique({
          where: { id: casillaLunes.id },
        });
        expect(origenTrasAlta?.racionesCocinar).toBe(3);

        // 4B) Alta puntual ("+") el lunes cena (día SÍ cocinable) -> COCINADA_EN_EL_DIA
        const altaCocinada = await request(app.getHttpServer())
          .post(`/menus/${menuGeneradoId}/casillas/alta-puntual`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: lunesIso,
            tipoComida: 'CENA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 2,
          })
          .expect(201);

        expect(altaCocinada.body.modalidad).toBe('COCINADA_EN_EL_DIA');
        expect(altaCocinada.body.casilla.racionesCocinar).toBe(2);
      });
    });
  });
});