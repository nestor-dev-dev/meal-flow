import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PrismaExceptionFilter } from '../src/common/filters/prisma-exception.filter.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('API E2E Suite (Auth, Users, Ingredients, Recipes, Menus)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runId = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const password = 'PasswordE2E123!';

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

    // 1. Crear usuario normal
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

    // 2. Crear usuario admin y promocionarlo solo para la suite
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

    // Re-login para obtener JWT firmado con esAdmin: true
    const adminLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ identificador: adminEmail, contrasena: password })
      .expect(200);

    adminToken = adminLogin.body.accessToken;
  });

  afterAll(async () => {
    // Limpieza estricta en orden inverso de dependencias
    try {
      if (createdMenuIds.length > 0) {
        await prisma.menu.deleteMany({ where: { id: { in: createdMenuIds } } });
      }
      if (createdRecipeIds.length > 0) {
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
      const testUserIds = [userId, adminId].filter((id) => id > 0);
      if (testUserIds.length > 0) {
        await prisma.noPuedeTomar.deleteMany({
          where: { userId: { in: testUserIds } },
        });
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
          esAdmin: true, // campo prohibido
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
    });
  });

  // ==========================================================================
  // 2. USERS (PERFIL, ALERGIAS Y SEGUIDORES)
  // ==========================================================================
  describe('2. Users', () => {
    it('actualiza el perfil biométrico con PATCH /users/me', async () => {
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

      // Segunda eliminación debe traducir P2025 -> 404
      await request(app.getHttpServer())
        .delete('/users/me/alergias/2297')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(404);
    });

    it('gestiona seguidores en transacción y diferencia perfil público (invitado vs. autenticado)', async () => {
      // No puede seguirse a sí mismo
      await request(app.getHttpServer())
        .post(`/users/${userId}/seguir`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(400);

      // Seguir al admin
      await request(app.getHttpServer())
        .post(`/users/${adminId}/seguir`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(201);

      // Duplicado -> 409
      await request(app.getHttpServer())
        .post(`/users/${adminId}/seguir`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(409);

      // Perfil público como invitado -> loSigo: false
      const publicGuest = await request(app.getHttpServer())
        .get(`/users/${adminUsername}`)
        .expect(200);
      expect(publicGuest.body.loSigo).toBe(false);
      expect(publicGuest.body.numSeguidores).toBe(1);

      // Perfil público autenticado -> loSigo: true
      const publicAuth = await request(app.getHttpServer())
        .get(`/users/${adminUsername}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);
      expect(publicAuth.body.loSigo).toBe(true);

      // Dejar de seguir -> contadores vuelven a 0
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

      // No se puede asignar la principal como secundaria (400)
      await request(app.getHttpServer())
        .post(`/ingredients/${ingId}/subcategories/${subPrimaryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);

      // Asignar secundaria válida
      await request(app.getHttpServer())
        .post(`/ingredients/${ingId}/subcategories/${subSecondaryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(201);

      // El buscador encuentra el ingrediente por su subcategoría secundaria
      const search = await request(app.getHttpServer())
        .get(`/ingredients?subcategoryId=${subSecondaryId}`)
        .expect(200);
      expect(search.body.total).toBe(1);
      expect(search.body.items[0].id).toBe(ingId);

      // Añadir, editar y verificar medición alternativa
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

      // Integridad: no permite borrar categoría ni subcategoría mientras tengan el ingrediente (409)
      await request(app.getHttpServer())
        .delete(`/ingredients/subcategories/${subPrimaryId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);

      await request(app.getHttpServer())
        .delete(`/ingredients/categories/${catId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);

      // Borrado limpio en orden inverso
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
      // Ya existe en BEDCA -> 409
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

      // Cambiar a 4 raciones reduce calorías por ración exactamente a la mitad
      const updated = await request(app.getHttpServer())
        .patch(`/recipes/${activeRecipeId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ raciones: 4 })
        .expect(200);

      expect(Number(updated.body.calorias)).toBeCloseTo(kcal2Raciones / 2, 1);

      // Restaurar a 2 raciones para usarla en Menus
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

      // Reseña 1 (nota 5) y Reseña 2 (nota 3) -> media 4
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

      // Borrar ambas reseñas -> notaMedia vuelve a null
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
      // Receta creada por admin para probar que user normal no puede editarla ni borrarla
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

      // El dueño sí puede darla de baja lógica -> GET devuelve 404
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

      it('valida fechas (400), crea menú y aplica permisos dueño/tercero/admin', async () => {
        await request(app.getHttpServer())
          .post('/menus')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ fechaIni: '2026-12-20', fechaFin: '2026-12-14' })
          .expect(400);

        const menu = await request(app.getHttpServer())
          .post('/menus')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ fechaIni: '2026-12-14', fechaFin: '2026-12-20' })
          .expect(201);

        menuId = menu.body.id;
        createdMenuIds.push(menuId);

        // Duplicado misma fechaIni -> 409
        await request(app.getHttpServer())
          .post('/menus')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ fechaIni: '2026-12-14', fechaFin: '2026-12-20' })
          .expect(409);

        // Admin puede ver el menú de otro usuario (200)
        await request(app.getHttpServer())
          .get(`/menus/${menuId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200);
      });

      it('valida casillas (fuera de rango, receta dada de baja, tupper sobre tupper) y calcula listaCompra sin duplicar tuppers', async () => {
        // Fecha fuera de rango -> 400
        await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: '2026-12-25',
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: true,
          })
          .expect(400);

        // Receta dada de baja lógica -> 400
        await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: '2026-12-14',
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: true,
            recetaId: deletedRecipeId,
          })
          .expect(400);

        // Casilla lunes (cocina 2 raciones)
        const c1 = await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: '2026-12-14',
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: true,
            racionesCocinar: 2,
            recetaId: activeRecipeId,
          })
          .expect(201);
        casillaCocinaId = c1.body.id;

        // Casilla martes (tupper del lunes -> fuerza racionesCocinar=0)
        const c2 = await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: '2026-12-15',
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: false,
            racionesCocinar: 2, // debe forzarse a 0
            casillaOrigenId: casillaCocinaId,
          })
          .expect(201);
        casillaTupperId = c2.body.id;
        expect(c2.body.racionesCocinar).toBe(0);
        expect(c2.body.recetaId).toBe(activeRecipeId);

        // Tupper sobre tupper -> 400
        await request(app.getHttpServer())
          .post(`/menus/${menuId}/casillas`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            fecha: '2026-12-16',
            tipoComida: 'COMIDA',
            tipoPlato: 'PLATO_PRINCIPAL',
            numPers: 1,
            puedeCocinar: false,
            casillaOrigenId: casillaTupperId,
          })
          .expect(400);

        // Lista de la compra: 2 raciones (NO suma el tupper)
        const lista = await request(app.getHttpServer())
          .post(`/menus/${menuId}/lista-compra`)
          .set('Authorization', `Bearer ${userToken}`)
          .expect(201);

        expect(lista.body.totalIngredientes).toBe(4);
        const pollo = lista.body.items.find(
          (i: { ingredienteId: number }) => i.ingredienteId === 2297,
        );
        expect(pollo.gramos).toBe(300);

        // Subir a 4 raciones -> los gramos se doblan a 600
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

        // Borrar menú (borra casillas en cascada)
        await request(app.getHttpServer())
          .delete(`/menus/${menuId}`)
          .set('Authorization', `Bearer ${userToken}`)
          .expect(200);
      });
    });
  });
});