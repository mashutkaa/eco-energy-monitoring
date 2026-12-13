-- CreateEnum
CREATE TYPE "ChartType" AS ENUM ('CONSUMPTION_MONTHLY', 'CONSUMPTION_YEARLY', 'CONSUMPTION_BY_UNIT', 'ENERGY_WEATHER', 'COSTS_BY_RESOURCE', 'COSTS_BY_UNIT', 'ENERGY_BALANCE');

-- CreateTable
CREATE TABLE "SavedChart" (
    "id" SERIAL NOT NULL,
    "type" "ChartType" NOT NULL,
    "title" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "overrides" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedChart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpertComment" (
    "id" SERIAL NOT NULL,
    "chartId" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpertComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportFigure" (
    "id" SERIAL NOT NULL,
    "reportId" INTEGER NOT NULL,
    "chartId" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ReportFigure_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExpertComment_chartId_createdAt_idx" ON "ExpertComment"("chartId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReportFigure_reportId_position_key" ON "ReportFigure"("reportId", "position");

-- AddForeignKey
ALTER TABLE "ExpertComment" ADD CONSTRAINT "ExpertComment_chartId_fkey" FOREIGN KEY ("chartId") REFERENCES "SavedChart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportFigure" ADD CONSTRAINT "ReportFigure_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportFigure" ADD CONSTRAINT "ReportFigure_chartId_fkey" FOREIGN KEY ("chartId") REFERENCES "SavedChart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

