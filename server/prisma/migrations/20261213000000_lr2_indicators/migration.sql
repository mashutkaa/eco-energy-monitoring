-- CreateEnum
CREATE TYPE "WorkSchedule" AS ENUM ('WEEKDAYS', 'ALL_DAYS');

-- AlterEnum
ALTER TYPE "ResourceKind" ADD VALUE 'GENERATION';

-- AlterTable
ALTER TABLE "Unit" ADD COLUMN     "heatedArea" DECIMAL(12,2),
ADD COLUMN     "litArea" DECIMAL(12,2),
ADD COLUMN     "staffCount" INTEGER,
ADD COLUMN     "workSchedule" "WorkSchedule" NOT NULL DEFAULT 'WEEKDAYS';

-- AlterTable
ALTER TABLE "Resource" ADD COLUMN     "co2Factor" DECIMAL(12,4),
ADD COLUMN     "energyKwhFactor" DECIMAL(12,4);

-- AlterTable
ALTER TABLE "UnitResource" ADD COLUMN     "activeFrom" DATE;

-- CreateTable
CREATE TABLE "WorkingDays" (
    "unitId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "days" INTEGER NOT NULL,
    "isManual" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "WorkingDays_pkey" PRIMARY KEY ("unitId","year","month")
);

-- CreateTable
CREATE TABLE "UnitExpenses" (
    "unitId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "isManual" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "UnitExpenses_pkey" PRIMARY KEY ("unitId","year","month")
);

-- CreateTable
CREATE TABLE "IndoorTemperature" (
    "unitId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "value" DECIMAL(5,1) NOT NULL,

    CONSTRAINT "IndoorTemperature_pkey" PRIMARY KEY ("unitId","year","month")
);

-- CreateTable
CREATE TABLE "Co2Emission" (
    "unitId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "tonnes" DECIMAL(14,4) NOT NULL,
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Co2Emission_pkey" PRIMARY KEY ("unitId","year","month")
);

-- CreateTable
CREATE TABLE "IndicatorResult" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "unitId" INTEGER NOT NULL,
    "resourceId" INTEGER,
    "year" INTEGER NOT NULL,
    "month" INTEGER,
    "value" DECIMAL(18,6),
    "extra" JSONB,
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IndicatorResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IndicatorResult_unitId_year_idx" ON "IndicatorResult"("unitId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "IndicatorResult_code_unitId_resourceId_year_month_key" ON "IndicatorResult"("code", "unitId", "resourceId", "year", "month");

-- AddForeignKey
ALTER TABLE "WorkingDays" ADD CONSTRAINT "WorkingDays_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitExpenses" ADD CONSTRAINT "UnitExpenses_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndoorTemperature" ADD CONSTRAINT "IndoorTemperature_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Co2Emission" ADD CONSTRAINT "Co2Emission_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndicatorResult" ADD CONSTRAINT "IndicatorResult_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndicatorResult" ADD CONSTRAINT "IndicatorResult_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

