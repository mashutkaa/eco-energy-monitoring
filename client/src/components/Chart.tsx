import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, LegendComponent, MarkLineComponent, MarkPointComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsCoreOption, ECharts } from 'echarts/core';

// Лише потрібні модулі ECharts
echarts.use([LineChart, BarChart, PieChart, GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, MarkPointComponent, MarkLineComponent, CanvasRenderer]);

export interface ChartClick {
  seriesIndex: number;
  seriesId: string | undefined;
  dataIndex: number;
  componentType: string;
}

interface Props {
  option: EChartsCoreOption;
  height?: number;
  onClick?: (e: ChartClick) => void;
  /** Підпис для читачів екрана */
  label: string;
}

export interface ChartHandle {
  instance: () => ECharts | null;
}

/** Тонка обгортка над ECharts: створення, оновлення параметрів, зміна розміру, клік по точці. */
export const Chart = forwardRef<ChartHandle, Props>(function Chart({ option, height = 380, onClick, label }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const click = useRef(onClick);
  click.current = onClick;

  useImperativeHandle(ref, () => ({ instance: () => chart.current }), []);

  useEffect(() => {
    const c = echarts.init(el.current!, undefined, { renderer: 'canvas' });
    chart.current = c;
    c.on('click', (p) => {
      if (p.componentType === 'series') click.current?.({ seriesIndex: p.seriesIndex ?? 0, seriesId: p.seriesId ?? undefined, dataIndex: p.dataIndex, componentType: p.componentType });
    });
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current!);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option, { notMerge: true });
  }, [option]);

  return <div ref={el} className="chart" style={{ height }} role="img" aria-label={label} />;
});

/** PNG графіка для звіту: окреме полотно 1200 px завширшки, pixelRatio 2, білий фон. */
export async function renderPng(option: EChartsCoreOption, width = 1200, height = 600): Promise<{ image: string; width: number; height: number }> {
  const div = document.createElement('div');
  div.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;`;
  document.body.appendChild(div);
  const c = echarts.init(div, undefined, { renderer: 'canvas', width, height });
  try {
    c.setOption(option);
    const image = c.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#fff' });
    return { image, width, height };
  } finally {
    c.dispose();
    div.remove();
  }
}
