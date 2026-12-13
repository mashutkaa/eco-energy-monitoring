import { Prisma } from '@prisma/client';
import { prisma } from '../../prisma.js';
import { compute } from './compute.js';
import { dataFingerprint, loadDataset } from './load.js';

/**
 * Службовий запис про розрахунок у IndicatorResult: час і відбиток вхідних даних.
 * За відбитком сторінка визначає, чи змінювались дані після останнього розрахунку.
 */
export const CALC_RUN_CODE = 'calc_run';

let running = false;
/** Чи йде розрахунок зараз (щоб сторінка показала спінер, навіть якщо його запущено з іншої вкладки). */
export const isRunning = () => running;

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Перераховує всі індикатори і викиди CO2 та зберігає їх в одній транзакції.
 * DEMO_DELAY_MS (за замовчуванням 0) - штучна затримка для демонстрації спінера.
 */
export async function calculate(opts: { demoDelayMs?: number } = {}): Promise<{ indicators: number; co2: number; calculatedAt: Date }> {
  running = true;
  try {
    if (opts.demoDelayMs) await delay(opts.demoDelayMs);
    const [ds, fingerprint] = await Promise.all([loadDataset(), dataFingerprint()]);
    const { results, co2 } = compute(ds);
    const calculatedAt = new Date();
    const round6 = (v: number | null) => (v == null ? null : Math.round(v * 1e6) / 1e6);

    const rows: Prisma.IndicatorResultCreateManyInput[] = results.map((r) => ({
      code: r.code,
      unitId: r.unitId,
      resourceId: r.resourceId,
      year: r.year,
      month: r.month,
      value: round6(r.value),
      extra: (r.extra as Prisma.InputJsonValue) ?? Prisma.JsonNull,
      calculatedAt,
    }));
    rows.push({ code: CALC_RUN_CODE, unitId: ds.root.id, year: 0, extra: { fingerprint }, calculatedAt });

    await prisma.$transaction(
      async (tx) => {
        await tx.indicatorResult.deleteMany();
        await tx.co2Emission.deleteMany();
        for (let i = 0; i < rows.length; i += 5000) {
          await tx.indicatorResult.createMany({ data: rows.slice(i, i + 5000) });
        }
        await tx.co2Emission.createMany({
          data: co2.map((c) => ({ ...c, tonnes: Math.round(c.tonnes * 1e4) / 1e4, calculatedAt })),
        });
      },
      { timeout: 120_000 },
    );
    return { indicators: results.length, co2: co2.length, calculatedAt };
  } finally {
    running = false;
  }
}

/** Стан розрахунку: час останнього, чи змінились дані після нього і чи йде розрахунок зараз. */
export async function calculationState() {
  const [run, fingerprint] = await Promise.all([
    prisma.indicatorResult.findFirst({ where: { code: CALC_RUN_CODE }, orderBy: { calculatedAt: 'desc' } }),
    dataFingerprint(),
  ]);
  const saved = (run?.extra as { fingerprint?: string } | null)?.fingerprint;
  return {
    calculatedAt: run?.calculatedAt ?? null,
    dirty: run == null || saved !== fingerprint,
    running,
  };
}
