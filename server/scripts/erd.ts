/**
 * Генерує ER-діаграму з prisma/schema.prisma без браузера і зовнішніх сервісів:
 *   docs/erd.svg - діаграма для звіту («структура розробленої бази даних»);
 *   docs/erd.md  - та сама схема у форматі Mermaid.
 * Нові моделі з наступних лабораторних автоматично додаються в окремі колонки.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const schemaPath = resolve(here, '../prisma/schema.prisma');
const outDir = resolve(here, '../../docs');

interface Field {
  name: string;
  type: string;
  optional: boolean;
  list: boolean;
  pk: boolean;
  unique: boolean;
  fk: boolean;
  dbType?: string;
}
interface Relation {
  from: string;
  fromField: string;
  to: string;
  toField: string;
}
interface Block {
  kind: 'model' | 'enum';
  name: string;
  comment?: string;
  fields: Field[];
  values: string[];
}

function parse(src: string) {
  const blocks: Block[] = [];
  const relations: Relation[] = [];
  const re = /((?:\/\/\/[^\n]*\n)*)(model|enum)\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const comment = m[1]
      .split('\n')
      .map((l) => l.replace(/^\/\/\/\s?/, '').trim())
      .filter(Boolean)
      .join(' ');
    blocks.push({ kind: m[2] as 'model' | 'enum', name: m[3], comment, fields: [], values: [], _body: m[4] } as Block & { _body: string });
  }
  const names = new Set(blocks.filter((b) => b.kind === 'model').map((b) => b.name));
  for (const b of blocks as (Block & { _body: string })[]) {
    const lines = b._body
      .split('\n')
      .map((l) => l.replace(/\/\/.*$/, '').trim())
      .filter(Boolean);
    if (b.kind === 'enum') {
      b.values = lines;
      continue;
    }
    const compositeId = new Set<string>();
    for (const l of lines.filter((x) => x.startsWith('@@id'))) {
      for (const f of l.match(/\[([^\]]+)\]/)?.[1].split(',') ?? []) compositeId.add(f.trim());
    }
    for (const l of lines) {
      if (l.startsWith('@@')) continue;
      const [name, rawType, ...rest] = l.split(/\s+/);
      const attrs = rest.join(' ');
      const base = rawType.replace(/[?[\]]/g, '');
      if (names.has(base)) {
        const rel = attrs.match(/fields:\s*\[([^\]]+)\][^)]*references:\s*\[([^\]]+)\]/);
        if (rel) relations.push({ from: b.name, fromField: rel[1].trim(), to: base, toField: rel[2].trim() });
        continue;
      }
      b.fields.push({
        name,
        type: base,
        optional: rawType.endsWith('?'),
        list: rawType.endsWith('[]'),
        pk: attrs.includes('@id') || compositeId.has(name),
        unique: attrs.includes('@unique'),
        fk: false,
        dbType: attrs.match(/@db\.(\w+(?:\([^)]*\))?)/)?.[1],
      });
    }
  }
  for (const r of relations) {
    const f = blocks.find((b) => b.name === r.from)?.fields.find((x) => x.name === r.fromField);
    if (f) f.fk = true;
  }
  return { blocks, relations };
}

const { blocks, relations } = parse(readFileSync(schemaPath, 'utf8'));

// ---------- SVG ----------
const W = 300;
const HEAD = 34;
const ROW = 24;
const GAP_X = 90;
const GAP_Y = 46;
const PAD = 40;

const preset: Record<string, [number, number]> = {
  Enterprise: [0, 0],
  Temperature: [0, 1],
  Unit: [1, 0],
  UnitType: [1, 1],
  UnitResource: [2, 0],
  Consumption: [2, 1],
  Resource: [3, 0],
  Tariff: [3, 1],
  ResourceKind: [3, 2],
  // ЛР2: вхідні дані підрозділів під довідниками, результати розрахунку праворуч
  WorkSchedule: [1, 2],
  WorkingDays: [0, 2],
  UnitExpenses: [0, 3],
  IndoorTemperature: [2, 2],
  IndicatorResult: [4, 0],
  Co2Emission: [4, 1],
  // ЛР3: збережені графіки, експертні коментарі і звіти (не пов'язані з даними обліку)
  SavedChart: [5, 0],
  ChartType: [5, 1],
  ExpertComment: [6, 0],
  ReportFigure: [6, 1],
  Report: [6, 2],
};
const columns: string[][] = [];
let extraCol = 5;
for (const b of blocks) {
  if (!preset[b.name]) while ((columns[extraCol]?.filter(Boolean).length ?? 0) >= 3) extraCol++;
  const [c, r] = preset[b.name] ?? [extraCol, 99];
  (columns[c] ??= [])[r === 99 ? columns[c].length : r] = b.name;
}
const height = (b: Block) => HEAD + ROW * (b.kind === 'enum' ? b.values.length : b.fields.length) + 8;
const pos = new Map<string, { x: number; y: number; h: number }>();
columns.forEach((col, ci) => {
  let y = PAD + 30;
  for (const name of col.filter(Boolean)) {
    const b = blocks.find((x) => x.name === name)!;
    const h = height(b);
    pos.set(name, { x: PAD + ci * (W + GAP_X), y, h });
    y += h + GAP_Y;
  }
});
const totalW = PAD * 2 + columns.length * W + (columns.length - 1) * GAP_X;
const totalH = Math.max(...[...pos.values()].map((p) => p.y + p.h)) + PAD + 40;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const C = {
  bg: '#F3F2EE',
  card: '#FBFAF7',
  border: '#E3E1DA',
  line: '#ECEAE4',
  head: '#2E6A4F',
  enumHead: '#C98B4E',
  text: '#1B1C1E',
  muted: '#62645E',
  rel: '#62645E',
};

const out: string[] = [];
out.push(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" font-family="Inter, Segoe UI, Arial, sans-serif">`,
  `<rect width="100%" height="100%" fill="${C.bg}"/>`,
  `<text x="${PAD}" y="${PAD + 4}" font-size="16" font-weight="600" fill="${C.text}">Структура бази даних «Енергомоніторинг» (PostgreSQL)</text>`,
);

const rowY = (model: string, field: string) => {
  const b = blocks.find((x) => x.name === model)!;
  const p = pos.get(model)!;
  const i = Math.max(0, b.fields.findIndex((f) => f.name === field));
  return p.y + HEAD + ROW * i + ROW / 2 + 4;
};

// Зв'язки малюються під таблицями.
for (const r of relations) {
  const a = pos.get(r.from)!;
  const b = pos.get(r.to)!;
  const y1 = rowY(r.from, r.fromField);
  const y2 = rowY(r.to, r.toField);
  let d: string;
  let x1: number;
  let dir: number;
  if (r.from === r.to || a.x === b.x) {
    // Зв'язок у межах однієї колонки: петля праворуч від таблиць
    x1 = a.x + W;
    const xr = x1 + (r.from === r.to ? 18 : 28);
    d = `M${x1} ${y1} H${xr} V${y2} H${x1}`;
    dir = 1;
    out.push(`<path d="${d}" fill="none" stroke="${C.rel}" stroke-width="1.3"/>`);
    out.push(`<line x1="${x1}" y1="${y2 - 6}" x2="${x1}" y2="${y2 + 6}" stroke="${C.rel}" stroke-width="1.3" transform="translate(6 0)"/>`);
  } else {
    const childLeft = a.x > b.x;
    x1 = childLeft ? a.x : a.x + W;
    const x2 = childLeft ? b.x + W : b.x;
    dir = childLeft ? -1 : 1;
    let mid = (x1 + x2) / 2;
    if (Math.abs(a.x - b.x) > W + GAP_X) mid = x2 + (childLeft ? 1 : -1) * (GAP_X / 2 - 12);
    d = `M${x1} ${y1} H${mid} V${y2} H${x2}`;
    out.push(`<path d="${d}" fill="none" stroke="${C.rel}" stroke-width="1.3"/>`);
    // «Один» на боці батьківської таблиці
    const xs = x2 - dir * 8;
    out.push(`<line x1="${xs}" y1="${y2 - 6}" x2="${xs}" y2="${y2 + 6}" stroke="${C.rel}" stroke-width="1.3"/>`);
  }
  // «Багато» (воронячі лапки) на боці дочірньої таблиці
  const tip = x1 + dir * 12;
  out.push(
    `<path d="M${tip} ${y1} L${x1} ${y1 - 6} M${tip} ${y1} L${x1} ${y1 + 6} M${tip} ${y1} L${x1} ${y1}" fill="none" stroke="${C.rel}" stroke-width="1.3"/>`,
  );
}

for (const b of blocks) {
  const p = pos.get(b.name)!;
  const head = b.kind === 'enum' ? C.enumHead : C.head;
  out.push(`<g>`);
  out.push(`<rect x="${p.x}" y="${p.y}" width="${W}" height="${p.h}" rx="10" fill="${C.card}" stroke="${C.border}"/>`);
  out.push(`<path d="M${p.x} ${p.y + HEAD} V${p.y + 10} a10 10 0 0 1 10 -10 H${p.x + W - 10} a10 10 0 0 1 10 10 V${p.y + HEAD} Z" fill="${head}"/>`);
  out.push(
    `<text x="${p.x + 14}" y="${p.y + 22}" font-size="14" font-weight="600" fill="#fff">${esc(b.name)}${b.kind === 'enum' ? ' (enum)' : ''}</text>`,
  );
  const items = b.kind === 'enum' ? b.values.map((v) => ({ name: v, type: '', keys: '' })) : b.fields.map((f) => ({
    name: f.name,
    type: `${f.dbType ?? f.type}${f.optional ? '?' : ''}`,
    keys: [f.pk ? 'PK' : '', f.fk ? 'FK' : '', f.unique && !f.pk ? 'UQ' : ''].filter(Boolean).join(' '),
  }));
  items.forEach((it, i) => {
    const y = p.y + HEAD + ROW * i;
    if (i > 0) out.push(`<line x1="${p.x + 1}" y1="${y + 4}" x2="${p.x + W - 1}" y2="${y + 4}" stroke="${C.line}"/>`);
    const ty = y + ROW / 2 + 8;
    out.push(`<text x="${p.x + 14}" y="${ty}" font-size="12" fill="${C.muted}" font-weight="600">${esc(it.keys)}</text>`);
    out.push(`<text x="${p.x + 50}" y="${ty}" font-size="13" fill="${C.text}"${it.keys.includes('PK') ? ' font-weight="600"' : ''}>${esc(it.name)}</text>`);
    out.push(`<text x="${p.x + W - 14}" y="${ty}" font-size="12" fill="${C.muted}" text-anchor="end">${esc(it.type)}</text>`);
  });
  out.push(`</g>`);
}
out.push(
  `<text x="${PAD}" y="${totalH - PAD + 10}" font-size="12" fill="${C.muted}">PK - первинний ключ, FK - зовнішній ключ, UQ - унікальне поле. Лінія з розгалуженням - «багато», з рискою - «один».</text>`,
  '</svg>',
);

// ---------- Mermaid ----------
const mm: string[] = ['```mermaid', 'erDiagram'];
for (const b of blocks.filter((x) => x.kind === 'model')) {
  mm.push(`  ${b.name} {`);
  for (const f of b.fields) {
    const keys = [f.pk ? 'PK' : '', f.fk ? 'FK' : '', f.unique && !f.pk ? 'UK' : ''].filter(Boolean).join(',');
    mm.push(`    ${f.type} ${f.name}${keys ? ' ' + keys : ''}`);
  }
  mm.push('  }');
}
for (const r of relations) mm.push(`  ${r.to} ||--o{ ${r.from} : "${r.fromField}"`);
mm.push('```');

const md = [
  '# Структура бази даних',
  '',
  'Згенеровано командою `npm run db:erd` з `server/prisma/schema.prisma`.',
  '',
  '![ER-діаграма](erd.svg)',
  '',
  ...blocks
    .filter((b) => b.kind === 'model')
    .flatMap((b) => [`- **${b.name}**${b.comment ? ` - ${b.comment}` : ''}`]),
  '',
  mm.join('\n'),
  '',
].join('\n');

mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'erd.svg'), out.join('\n'), 'utf8');
writeFileSync(resolve(outDir, 'erd.md'), md, 'utf8');
console.log(`ER-діаграму збережено: ${resolve(outDir, 'erd.svg')}`);
