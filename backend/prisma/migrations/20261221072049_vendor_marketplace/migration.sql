-- CreateEnum
CREATE TYPE "VendorCategory" AS ENUM ('FOOD_CATERING', 'TRANSPORTATION', 'DECORATION_SETUP', 'PHOTOGRAPHY_MEDIA', 'RENTALS_EQUIPMENT', 'ACCOMMODATION', 'ENTERTAINMENT', 'ACTIVITIES_EXPERIENCES', 'OTHER_SERVICES');

-- CreateEnum
CREATE TYPE "VendorStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "VendorVerification" AS ENUM ('UNVERIFIED', 'PENDING', 'VERIFIED');

-- CreateEnum
CREATE TYPE "ServicePricingModel" AS ENUM ('GUEST_TIERS', 'VEHICLE_HIRE', 'PACKAGE_TIERS', 'ITEM_RENTAL', 'TIME_BASED', 'ROOM_NIGHTS', 'PER_PERSON');

-- CreateEnum
CREATE TYPE "PriceUnit" AS ENUM ('PER_EVENT', 'PER_PERSON', 'PER_HOUR', 'PER_DAY', 'PER_ITEM', 'PER_ITEM_PER_DAY', 'PER_TRIP', 'PER_ROOM_PER_NIGHT');

-- DropIndex
DROP INDEX "venues_city_trgm_idx";

-- DropIndex
DROP INDEX "venues_country_trgm_idx";

-- DropIndex
DROP INDEX "venues_name_trgm_idx";

-- DropIndex
DROP INDEX "venues_region_trgm_idx";

-- CreateTable
CREATE TABLE "vendors" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "tagline" VARCHAR(240) NOT NULL,
    "description" TEXT NOT NULL,
    "category" "VendorCategory" NOT NULL,
    "status" "VendorStatus" NOT NULL DEFAULT 'DRAFT',
    "verification" "VendorVerification" NOT NULL DEFAULT 'UNVERIFIED',
    "verified_at" TIMESTAMPTZ(3),
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "city" VARCHAR(100) NOT NULL,
    "region" VARCHAR(100) NOT NULL,
    "country" VARCHAR(100) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "service_areas" TEXT[],
    "tags" TEXT[],
    "features" TEXT[],
    "policies" TEXT[],
    "cancellation_policy" TEXT NOT NULL DEFAULT '',
    "max_capacity" INTEGER,
    "working_days" INTEGER[],
    "lead_time_days" INTEGER NOT NULL DEFAULT 7,
    "starting_price_minor" INTEGER,
    "starting_price_unit" "PriceUnit",
    "rating_average" DOUBLE PRECISION,
    "review_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_images" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "alt" VARCHAR(240) NOT NULL,
    "credit" VARCHAR(240),
    "position" INTEGER NOT NULL,

    CONSTRAINT "vendor_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_services" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL,
    "pricing_model" "ServicePricingModel" NOT NULL,
    "image_url" VARCHAR(500),
    "image_alt" VARCHAR(240),
    "specs" JSONB NOT NULL DEFAULT '[]',
    "position" INTEGER NOT NULL,

    CONSTRAINT "vendor_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_packages" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price_minor" INTEGER NOT NULL,
    "unit" "PriceUnit" NOT NULL,
    "capacity" INTEGER,
    "min_quantity" INTEGER NOT NULL DEFAULT 1,
    "max_quantity" INTEGER,
    "includes" TEXT[],
    "position" INTEGER NOT NULL,

    CONSTRAINT "vendor_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_extras" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price_minor" INTEGER NOT NULL,
    "unit" "PriceUnit" NOT NULL,
    "max_quantity" INTEGER,
    "position" INTEGER NOT NULL,

    CONSTRAINT "vendor_extras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_reviews" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "author_name" VARCHAR(100) NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "event_type" "EventType",
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_blackouts" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "reason" VARCHAR(160) NOT NULL DEFAULT '',

    CONSTRAINT "vendor_blackouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vendors_slug_key" ON "vendors"("slug");

-- CreateIndex
CREATE INDEX "vendors_status_category_featured_idx" ON "vendors"("status", "category", "featured");

-- CreateIndex
CREATE INDEX "vendors_organization_id_idx" ON "vendors"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_images_vendor_id_position_key" ON "vendor_images"("vendor_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_services_vendor_id_position_key" ON "vendor_services"("vendor_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_packages_service_id_position_key" ON "vendor_packages"("service_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_extras_service_id_position_key" ON "vendor_extras"("service_id", "position");

-- CreateIndex
CREATE INDEX "vendor_reviews_vendor_id_created_at_idx" ON "vendor_reviews"("vendor_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "vendor_blackouts_vendor_id_date_key" ON "vendor_blackouts"("vendor_id", "date");

-- AddForeignKey
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_images" ADD CONSTRAINT "vendor_images_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_services" ADD CONSTRAINT "vendor_services_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_packages" ADD CONSTRAINT "vendor_packages_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "vendor_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_extras" ADD CONSTRAINT "vendor_extras_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "vendor_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_reviews" ADD CONSTRAINT "vendor_reviews_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_blackouts" ADD CONSTRAINT "vendor_blackouts_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written (Prisma's schema DSL cannot express these) -------------------------------------

-- Integrity: prices are non-negative minor units, quantities are sane, ratings are 1–5.
ALTER TABLE "vendor_packages" ADD CONSTRAINT "vendor_packages_price_check" CHECK ("price_minor" >= 0);
ALTER TABLE "vendor_packages" ADD CONSTRAINT "vendor_packages_quantity_check"
  CHECK ("min_quantity" >= 1 AND ("max_quantity" IS NULL OR "max_quantity" >= "min_quantity"));
ALTER TABLE "vendor_extras" ADD CONSTRAINT "vendor_extras_price_check" CHECK ("price_minor" >= 0);
ALTER TABLE "vendor_extras" ADD CONSTRAINT "vendor_extras_unit_check"
  CHECK ("unit" IN ('PER_EVENT', 'PER_PERSON', 'PER_HOUR', 'PER_ITEM'));
ALTER TABLE "vendor_reviews" ADD CONSTRAINT "vendor_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_lead_time_check" CHECK ("lead_time_days" BETWEEN 0 AND 365);
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_working_days_check" CHECK ("working_days" <@ ARRAY[0, 1, 2, 3, 4, 5, 6]);
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_capacity_check" CHECK ("max_capacity" IS NULL OR "max_capacity" > 0);

-- Discovery: facet tags and service areas are matched as arrays; location uses ILIKE '%term%'.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "vendors_tags_idx" ON "vendors" USING gin ("tags");
CREATE INDEX "vendors_city_trgm_idx" ON "vendors" USING gin ("city" gin_trgm_ops);
CREATE INDEX "vendors_name_trgm_idx" ON "vendors" USING gin ("name" gin_trgm_ops);
-- Default listing order within a category (also the keyset pagination order).
CREATE INDEX "vendors_listing_order_idx" ON "vendors" ("category", "featured" DESC, "name", "id") WHERE "status" = 'PUBLISHED';
