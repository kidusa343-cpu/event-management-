-- Vendor options: every vendor service becomes a browsable option (vehicle, menu, package, room…)
-- with its own URL slug, photo gallery, capacity, features and per-option unavailable dates.

-- AlterTable: new option columns (slug back-filled before it becomes NOT NULL)
ALTER TABLE "vendor_services"
ADD COLUMN     "capacity" INTEGER,
ADD COLUMN     "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "slug" VARCHAR(80),
ADD COLUMN     "subtitle" VARCHAR(160) NOT NULL DEFAULT '';

UPDATE "vendor_services"
SET "slug" = LEFT(TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER("name"), '[^a-z0-9]+', '-', 'g')), 70) || '-' || "position";

ALTER TABLE "vendor_services" ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "vendor_services" ADD CONSTRAINT "vendor_services_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "vendor_services" ADD CONSTRAINT "vendor_services_capacity_positive" CHECK ("capacity" IS NULL OR "capacity" > 0);

-- CreateTable
CREATE TABLE "vendor_service_images" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "alt" VARCHAR(240) NOT NULL,
    "credit" VARCHAR(240),
    "position" INTEGER NOT NULL,

    CONSTRAINT "vendor_service_images_pkey" PRIMARY KEY ("id")
);

-- Keep each service's existing single photo as the first photo of its gallery.
INSERT INTO "vendor_service_images" ("id", "service_id", "url", "alt", "credit", "position")
SELECT gen_random_uuid(), "id", "image_url", COALESCE("image_alt", "name"), NULL, 0
FROM "vendor_services"
WHERE "image_url" IS NOT NULL;

ALTER TABLE "vendor_services" DROP COLUMN "image_alt",
DROP COLUMN "image_url";

-- CreateTable
CREATE TABLE "vendor_service_blackouts" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "reason" VARCHAR(160) NOT NULL DEFAULT '',

    CONSTRAINT "vendor_service_blackouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vendor_service_images_service_id_position_key" ON "vendor_service_images"("service_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_service_blackouts_service_id_date_key" ON "vendor_service_blackouts"("service_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_services_vendor_id_slug_key" ON "vendor_services"("vendor_id", "slug");

-- AddForeignKey
ALTER TABLE "vendor_service_images" ADD CONSTRAINT "vendor_service_images_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "vendor_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_service_blackouts" ADD CONSTRAINT "vendor_service_blackouts_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "vendor_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
