/**
 * Параметри ECharts з даних сервера. Та сама функція будує графік на сторінці і зображення для експорту звіту.
 * Кольори і шрифт беруться з CSS-змінних застосунку; без градієнтів і тіней.
 */
import type { EChartsCoreOption } from 'echarts/core';
import type { ChartData, Override } from '../api';
import { fmtNum } from '../format';
import { overrideKey } from './overrides';

export interface Theme {
  palette: string[];
  text: string;
  text2: string;
  faint: string;
  line: string;
  border: string;
  surface: string;
  accent: string;
  changed: string;
  font: string;
}

export function readTheme(): Theme {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    palette: Array.from({ length: 12 }, (_, i) => v(`--chart-${i + 1}`, '#2e6a4f')),
    text: v('--text', '#1b1c1e'),
    text2: v('--text-2', '#62645e'),
    faint: v('--faint', '#9a9c95'),
    line: v('--line', '#eceae4'),
    border: v('--border', '#e3e1da'),
    surface: v('--surface', '#fbfaf7'),
    accent: v('--accent', '#2e6a4f'),
    changed: v('--extra', '#c98b4e'),
    font: getComputedStyle(document.body).fontFamily || 'Inter, sans-serif',
  };
}

interface Options {
  theme: Theme;
  overrides?: Override[] | null;
  /** Для експорту: без анімації, білий фон, більший шрифт, легенда в кілька рядків */
  forExport?: boolean;
  /** Ширина полотна експорту, px (для розрахунку рядків легенди) */
  width?: number;
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** Скільки рядків займе легенда шириною width (значок 14 px, відступи як у legend нижче). */
function legendRows(names: string[], width: number, fontSize: number, font: string) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return 1;
  measureCtx.font = `${fontSize}px ${font}`;
  let rows = 1;
  let x = 0;
  for (const n of names) {
    const w = 14 + 5 + measureCtx.measureText(n).width + 16;
    if (x > 0 && x + w > width) {
      rows++;
      x = 0;
    }
    x += w;
  }
  return rows;
}

export function buildOption(data: ChartData, { theme, overrides, forExport, width = 1200 }: Options): EChartsCoreOption {
  const changed = new Map((overrides ?? []).map((o) => [overrideKey(o.series, o.x), o]));
  const fontSize = forExport ? 14 : 12;
  const text = { color: theme.text2, fontFamily: theme.font, fontSize };
  const base = {
    animation: !forExport,
    color: theme.palette,
    textStyle: { fontFamily: theme.font, fontSize, color: theme.text },
    backgroundColor: forExport ? '#ffffff' : 'transparent',
  };
  const legend = {
    type: forExport ? 'plain' : 'scroll',
    top: 0,
    left: 0,
    icon: 'roundRect',
    itemWidth: 14,
    itemHeight: 4,
    itemGap: 16,
    textStyle: { ...text, color: theme.text },
  };
  const tooltip = {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    padding: [8, 10],
    extraCssText: 'box-shadow: none; border-radius: 8px;',
    textStyle: { color: theme.text, fontFamily: theme.font, fontSize: 12 },
  };

  if (data.kind === 'pie') {
    const s = data.series[0];
    const u = data.axes[0]?.unit ?? '';
    return {
      ...base,
      legend: { ...legend, orient: 'vertical', left: forExport ? '58%' : '60%', top: 'middle', type: 'plain', itemWidth: 12, itemHeight: 12, itemGap: 12 },
      tooltip: {
        ...tooltip,
        trigger: 'item',
        formatter: (p: { name: string; value: number; dataIndex: number }) =>
          `${p.name}<br/><b>${fmtNum(p.value, 1)}</b> ${u} · ${fmtNum(data.shares?.[p.dataIndex] ?? null, 1)} %`,
      },
      series: [
        {
          type: 'pie',
          center: ['30%', '52%'],
          radius: ['0%', '72%'],
          minAngle: 2,
          label: {
            ...text,
            color: theme.text,
            formatter: (p: { dataIndex: number }) => `${fmtNum(data.shares?.[p.dataIndex] ?? null, 1)} %`,
          },
          labelLine: { length: 8, length2: 8 },
          itemStyle: { borderColor: forExport ? '#ffffff' : theme.surface, borderWidth: 2 },
          data: data.categories.map((name, i) => {
            const o = changed.get(overrideKey(s.key, i));
            return {
              name,
              value: s.data[i],
              itemStyle: o ? { borderColor: theme.text, borderWidth: 2, borderType: 'dashed' } : undefined,
            };
          }),
        },
      ],
    };
  }

  const many = data.categories.length > 24;
  const yAxis = data.axes.map((a, i) => ({
    type: 'value',
    name: a.unit,
    nameTextStyle: { ...text, align: i === 0 ? 'left' : 'right' },
    position: i === 0 ? 'left' : 'right',
    offset: i === 2 ? 64 : 0,
    alignTicks: true,
    axisLine: { show: i > 0, lineStyle: { color: theme.border } },
    axisLabel: { ...text, formatter: (v: number) => fmtNum(v, a.digits > 2 ? 2 : undefined) },
    splitLine: { show: i === 0, lineStyle: { color: theme.line } },
  }));

  // Мін/макс: для кожної лінії, а коли ліній більше трьох - лише загальні за весь період
  const marked = data.series.filter((s) => s.marks);
  const global = marked.length > 3;
  const extreme = (pick: (a: number, b: number) => boolean) => {
    let best: { key: string; x: number; v: number } | null = null;
    for (const s of marked) s.data.forEach((v, x) => v != null && (!best || pick(v, best.v)) && (best = { key: s.key, x, v }));
    return best as { key: string; x: number; v: number } | null;
  };
  const gMax = global ? extreme((a, b) => a > b) : null;
  const gMin = global ? extreme((a, b) => a < b) : null;

  const series = data.series.map((s, si) => {
    const color = theme.palette[si % theme.palette.length];
    const items = s.data.map((v, x) => {
      const o = changed.get(overrideKey(s.key, x));
      if (!o || v == null) return v;
      return s.type === 'bar'
        ? { value: v, itemStyle: { color, borderColor: theme.text, borderWidth: 2, borderType: 'dashed', opacity: 0.75 } }
        : { value: v, symbol: 'diamond', symbolSize: 13, itemStyle: { color: theme.changed, borderColor: theme.text, borderWidth: 1 } };
    });
    const pin = { symbol: 'pin', symbolSize: 22, itemStyle: { color } };
    const extremes = !s.marks
      ? []
      : global
        ? [
            ...(gMax?.key === s.key ? [{ ...pin, name: 'макс.', coord: [gMax.x, gMax.v], value: gMax.v }] : []),
            ...(gMin?.key === s.key ? [{ ...pin, name: 'мін.', coord: [gMin.x, gMin.v], value: gMin.v }] : []),
          ]
        : [
            { ...pin, type: 'max', name: 'макс.' },
            { ...pin, type: 'min', name: 'мін.' },
          ];
    return {
      id: s.key,
      name: s.name,
      type: s.type,
      yAxisIndex: s.yAxis,
      data: items,
      connectNulls: false,
      showSymbol: true,
      symbol: 'circle',
      symbolSize: forExport ? 5 : 6,
      lineStyle: { width: s.yAxis > 0 && data.type === 'ENERGY_WEATHER' ? 1.5 : 2, type: s.key === 'dd' || s.key === 'tariff' ? 'dashed' : 'solid' },
      barMaxWidth: 26,
      emphasis: { focus: 'series' },
      markPoint:
        extremes.length
          ? {
              data: extremes,
              label: {
                position: 'top',
                distance: 2,
                fontSize: forExport ? 13 : 11,
                fontFamily: theme.font,
                color: theme.text,
                backgroundColor: forExport ? '#ffffff' : theme.surface,
                padding: [1, 3],
                formatter: (p: { name: string; value: number | string }) =>
                  typeof p.value === 'number' ? `${p.name} ${fmtNum(p.value, Math.abs(p.value) >= 1000 ? 0 : Math.min(data.axes[s.yAxis]?.digits ?? 1, 1))}` : '',
              },
            }
          : undefined,
    };
  });

  // Видалені експертом точки: пунктирне кільце на місці вихідного значення (окремий ряд, щоб вісь його вмістила)
  const deleted = data.series.flatMap((s) => {
    const xs = [...changed.values()].filter((o) => o.series === s.key && o.value == null && o.original != null && o.original !== 0);
    if (!xs.length) return [];
    const at = new Map(xs.map((o) => [o.x, o.original]));
    return [
      {
        id: `deleted|${s.key}`,
        name: s.name,
        type: 'line',
        yAxisIndex: s.yAxis,
        data: data.categories.map((_, x) => at.get(x) ?? null),
        symbol: 'circle',
        symbolSize: 12,
        showSymbol: true,
        connectNulls: false,
        lineStyle: { width: 0, opacity: 0 },
        itemStyle: { color: forExport ? '#ffffff' : theme.surface, borderColor: theme.changed, borderWidth: 2, borderType: 'dashed' },
        tooltip: { show: false },
        emphasis: { disabled: true },
        z: 5,
      },
    ];
  });

  return {
    ...base,
    legend,
    grid: {
      left: 8,
      right: data.axes.length > 2 ? 80 : marked.length ? 44 : 16,
      // Рядок плоскої легенди: висота тексту + itemGap (16 px і між рядками); далі місце під назву осі
      top: forExport ? 5 + legendRows(data.series.map((s) => s.name), width - 16, fontSize, theme.font) * Math.ceil(fontSize * 1.3 + 16) + 34 : 56, bottom: many && !forExport ? 56 : 8, containLabel: true },
    tooltip: {
      ...tooltip,
      trigger: 'axis',
      axisPointer: { type: data.kind === 'bar' ? 'shadow' : 'line', lineStyle: { color: theme.faint } },
      valueFormatter: (v: number | null) => (v == null ? 'немає даних' : fmtNum(v)),
    },
    xAxis: {
      type: 'category',
      data: data.categories,
      boundaryGap: data.kind === 'bar',
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
      axisLabel: { ...text, hideOverlap: true },
    },
    yAxis,
    dataZoom: many && !forExport ? [{ type: 'slider', height: 18, bottom: 8, borderColor: theme.border, brushSelect: false }, { type: 'inside' }] : undefined,
    series: [...series, ...deleted],
  };
}
