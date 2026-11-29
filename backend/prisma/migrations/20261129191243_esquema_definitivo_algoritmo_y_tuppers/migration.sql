/*
  Warnings:

  - The primary key for the `casilla_menu` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the column `es_tupper` on the `casilla_menu` table. All the data in the column will be lost.
  - You are about to drop the column `tiempos` on the `receta` table. All the data in the column will be lost.
  - You are about to drop the column `tiempos_dobles` on the `receta` table. All the data in the column will be lost.
  - The `interes_en_aprender` column on the `usuario` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - A unique constraint covering the columns `[menu_id,fecha,tipo_comida,tipo_plato]` on the table `casilla_menu` will be added. If there are existing duplicate values, this will fail.
  - Made the column `tiempo_max_cocina` on table `usuario` required. This step will fail if there are existing NULL values in that column.
  - Made the column `frec_compra` on table `usuario` required. This step will fail if there are existing NULL values in that column.
  - Made the column `objetivo_calorico` on table `usuario` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "NivelInteres" AS ENUM ('NULO', 'BAJO', 'MEDIO', 'ALTO');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Dieta" ADD VALUE 'BAJA_EN_GRASA';
ALTER TYPE "Dieta" ADD VALUE 'BAJA_EN_AZUCARES';
ALTER TYPE "Dieta" ADD VALUE 'ALTA_EN_HIERRO';
ALTER TYPE "Dieta" ADD VALUE 'ALTA_EN_FIBRA';
ALTER TYPE "Dieta" ADD VALUE 'BAJA_EN_SODIO';

-- AlterTable
ALTER TABLE "casilla_menu" DROP CONSTRAINT "casilla_menu_pkey",
DROP COLUMN "es_tupper",
ADD COLUMN     "casilla_origen_id" INTEGER,
ADD COLUMN     "id" SERIAL NOT NULL,
ADD COLUMN     "raciones_cocinar" INTEGER NOT NULL DEFAULT 1,
ADD CONSTRAINT "casilla_menu_pkey" PRIMARY KEY ("id");

-- AlterTable
CREATE SEQUENCE ingredients_id_seq;
ALTER TABLE "ingredients" ALTER COLUMN "id" SET DEFAULT nextval('ingredients_id_seq');
ALTER SEQUENCE ingredients_id_seq OWNED BY "ingredients"."id";

-- AlterTable
ALTER TABLE "receta" DROP COLUMN "tiempos",
DROP COLUMN "tiempos_dobles",
ADD COLUMN     "azucares" DECIMAL(7,2) NOT NULL DEFAULT 0,
ADD COLUMN     "fecha_creacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "fibra" DECIMAL(7,2) NOT NULL DEFAULT 0,
ADD COLUMN     "grasas_saturadas" DECIMAL(7,2) NOT NULL DEFAULT 0,
ADD COLUMN     "hierro" DECIMAL(7,2) NOT NULL DEFAULT 0,
ADD COLUMN     "num_guardados" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "num_votos_tiempo" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "num_votos_tiempo_doble" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sodio" DECIMAL(9,2) NOT NULL DEFAULT 0,
ADD COLUMN     "suma_tiempos" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "suma_tiempos_dobles" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "puntuacion_salud" SET DEFAULT 0,
ALTER COLUMN "calorias" SET DEFAULT 0,
ALTER COLUMN "tiempo_medio" SET DEFAULT 0,
ALTER COLUMN "tiempo_doble_medio" SET DEFAULT 0,
ALTER COLUMN "max_nevera" SET DEFAULT 3,
ALTER COLUMN "proteinas" SET DEFAULT 0,
ALTER COLUMN "carbohidratos" SET DEFAULT 0,
ALTER COLUMN "grasas" SET DEFAULT 0;

-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "fecha_creacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "tiempo_max_cocina" SET NOT NULL,
ALTER COLUMN "tiempo_max_cocina" SET DEFAULT 45,
DROP COLUMN "interes_en_aprender",
ADD COLUMN     "interes_en_aprender" "NivelInteres" NOT NULL DEFAULT 'MEDIO',
ALTER COLUMN "frec_compra" SET NOT NULL,
ALTER COLUMN "frec_compra" SET DEFAULT 'SEMANAL',
ALTER COLUMN "objetivo_calorico" SET NOT NULL,
ALTER COLUMN "objetivo_calorico" SET DEFAULT 'MANTENER',
ALTER COLUMN "utensilios_cocina" SET DEFAULT ARRAY['SARTEN', 'OLLA', 'OLLA_EXPRES', 'HORNO', 'MICROONDAS']::"UtensilioCocina"[];

-- CreateTable
CREATE TABLE "solicitud_ingrediente" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "veces_solicitado" INTEGER NOT NULL DEFAULT 1,
    "fecha_creacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solicitud_ingrediente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "solicitud_ingrediente_nombre_key" ON "solicitud_ingrediente"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "casilla_menu_menu_id_fecha_tipo_comida_tipo_plato_key" ON "casilla_menu"("menu_id", "fecha", "tipo_comida", "tipo_plato");

-- CreateIndex
CREATE INDEX "receta_tipo_comida_idx" ON "receta" USING GIN ("tipo_comida");

-- CreateIndex
CREATE INDEX "receta_utensilios_cocina_idx" ON "receta" USING GIN ("utensilios_cocina");

-- CreateIndex
CREATE INDEX "receta_ingrediente_ingrediente_id_idx" ON "receta_ingrediente"("ingrediente_id");

-- AddForeignKey
ALTER TABLE "casilla_menu" ADD CONSTRAINT "casilla_menu_casilla_origen_id_fkey" FOREIGN KEY ("casilla_origen_id") REFERENCES "casilla_menu"("id") ON DELETE SET NULL ON UPDATE CASCADE;
