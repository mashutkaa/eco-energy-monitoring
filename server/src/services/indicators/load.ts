import { prisma } from '../../prisma.js';
import { activeFromOf } from '../generation.js';
import { Dataset } from './dataset.js';

const n = (v: { toString(): string } | null) => (v == null ? null : Number(v));

/** Завантажує з бази все, що потрібно для розрахунку індикаторів, за роки, за які є дані споживання. */
export async function loadDataset(): Promise<Dataset> {
  const [units, resources, links, consumption, workingDays, expenses, outdoor, indoor, tariffs, years] = await Promise.all([
    prisma.unit.findMany({ orderBy: { id: 'asc' } }),
    prisma.resource.findMany(),
    prisma.unitResource.findMany(),
    prisma.consumption.findMany({ select: { unitId: true, resourceId: true, year: true, month: true, value: true } }),
    prisma.workingDays.findMany(),
    prisma.unitExpenses.findMany(),
    prisma.temperature.findMany(),
    prisma.indoorTemperature.findMany(),
    prisma.tariff.findMany(),
    prisma.consumption.findMany({ distinct: ['year'], select: { year: true }, orderBy: { year: 'asc' } }),
  ]);
  return new Dataset({
    years: years.map((y) => y.year),
    units: units.map((u) => ({
      id: u.id,
      name: u.name,
      parentId: u.parentId,
      heatedArea: n(u.heatedArea),
      litArea: n(u.litArea),
      staffCount: u.staffCount,
    })),
    resources: resources.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      unit: r.unit,
      kind: r.kind,
      sortOrder: r.sortOrder,
      kwh: n(r.energyKwhFactor),
      co2: n(r.co2Factor),
    })),
    links: links.map((l) => ({ unitId: l.unitId, resourceId: l.resourceId, activeFrom: activeFromOf(l.activeFrom) })),
    consumption: consumption.map((c) => ({ ...c, value: Number(c.value) })),
    workingDays,
    expenses: expenses.map((e) => ({ ...e, amount: Number(e.amount) })),
    outdoor: outdoor.map((t) => ({ ...t, value: Number(t.value) })),
    indoor: indoor.map((t) => ({ ...t, value: Number(t.value) })),
    tariffs: tariffs.map((t) => ({ resourceId: t.resourceId, from: t.validFrom.getTime(), to: t.validTo.getTime(), price: Number(t.price) })),
  });
}

/**
 * Відбиток вхідних даних розрахунку: md5 від споживання, днів, витрат, температур, площ,
 * коефіцієнтів, тарифів і зв'язків підрозділ-ресурс. Якщо він відрізняється від збереженого
 * під час останнього розрахунку, результати застаріли.
 */
export async function dataFingerprint(): Promise<string> {
  const rows = await prisma.$queryRaw<{ fp: string }[]>`
    SELECT md5(concat_ws('#',
      (SELECT string_agg(concat_ws(',', "unitId", "resourceId", year, month, value), ';' ORDER BY "unitId", "resourceId", year, month) FROM "Consumption"),
      (SELECT string_agg(concat_ws(',', "unitId", year, month, days), ';' ORDER BY "unitId", year, month) FROM "WorkingDays"),
      (SELECT string_agg(concat_ws(',', "unitId", year, month, amount), ';' ORDER BY "unitId", year, month) FROM "UnitExpenses"),
      (SELECT string_agg(concat_ws(',', "unitId", year, month, value), ';' ORDER BY "unitId", year, month) FROM "IndoorTemperature"),
      (SELECT string_agg(concat_ws(',', year, month, value), ';' ORDER BY year, month) FROM "Temperature"),
      (SELECT string_agg(concat_ws(',', id, "parentId", "heatedArea", "litArea", "staffCount"), ';' ORDER BY id) FROM "Unit"),
      (SELECT string_agg(concat_ws(',', id, code, kind, "energyKwhFactor", "co2Factor"), ';' ORDER BY id) FROM "Resource"),
      (SELECT string_agg(concat_ws(',', id, "resourceId", "validFrom", "validTo", price), ';' ORDER BY id) FROM "Tariff"),
      (SELECT string_agg(concat_ws(',', "unitId", "resourceId", "activeFrom"), ';' ORDER BY "unitId", "resourceId") FROM "UnitResource")
    )) AS fp`;
  return rows[0].fp;
}
