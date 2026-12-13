import { useMemo, useRef, useState } from 'react';
import { ChartLine, FilePlus2, FlaskConical, RotateCcw, Save } from 'lucide-react';
import { errorText, type ChartData, type ChartParams, type ChartType, type Override, type SavedChart } from '../../api';
import { Chart, type ChartClick, type ChartHandle } from '../../components/Chart';
import { Button, EmptyState, ErrorState, FormError, Skeleton } from '../../components/ui';
import { useAddToReport, useChartData, useComments, useSaveChart } from '../../hooks/useCharts';
import { buildOption, readTheme } from '../../lib/chartOption';
import { applyOverrides, overrideKey, pointLabel } from '../../lib/overrides';
import { Messages, MessagesSkeleton, TableSkeleton } from '../indicators/shared';
import { ChartTable } from './ChartTable';
import { ExpertComments } from './ExpertComments';
import { PointEditor } from './PointEditor';

interface Props {
  type: ChartType;
  params: ChartParams;
  saved: SavedChart | null;
  savedLoading: boolean;
  onSaved: (id: number) => void;
}

/** Вихідне значення точки: з таблиці (там нулі лишаються нулями). */
function originalOf(data: ChartData, series: string, x: number): number | null {
  if (data.kind === 'pie') return data.table.rows[x]?.cells[0] ?? null;
  return data.table.rows.find((r) => r.key === series)?.cells[x] ?? null;
}

const sameOverrides = (a: Override[], b: Override[] | null | undefined) => JSON.stringify(a) === JSON.stringify(b ?? []);

/** Графік з таблицею значень, режимом експерта, збереженням, додаванням до звіту і експертною оцінкою. */
export function ChartPanel({ type, params, saved, savedLoading, onSaved }: Props) {
  const q = useChartData(type, params);
  const raw = q.data;
  const [overrides, setOverrides] = useState<Override[]>(saved?.overrides ?? []);
  const [expert, setExpert] = useState(false);
  const [point, setPoint] = useState<{ series: string; x: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const chartRef = useRef<ChartHandle>(null);
  const theme = useMemo(readTheme, []);

  const data = useMemo(() => (raw ? applyOverrides(raw, overrides) : undefined), [raw, overrides]);
  const option = useMemo(() => (data ? buildOption(data, { theme, overrides }) : null), [data, theme, overrides]);

  const save = useSaveChart();
  const addToReport = useAddToReport();
  const comments = useComments(saved?.id ?? null);
  const dirty = saved ? !sameOverrides(overrides, saved.overrides) : false;
  const title = saved?.title ?? raw?.title ?? '';

  /** Зберегти графік (новий або зміни експерта) і повернути його id. */
  const ensureSaved = async () => {
    if (!raw) throw new Error('Графік ще не завантажено');
    if (saved && !dirty) return saved.id;
    const c = await save.mutateAsync({ id: saved?.id ?? null, type, title, params: raw.params, overrides: overrides.length ? overrides : null });
    if (!saved) onSaved(c.id);
    return c.id;
  };

  const setOverride = (series: string, x: number, value: number | null | 'revert') => {
    if (!raw) return;
    setOverrides((list) => {
      const rest = list.filter((o) => !(o.series === series && o.x === x));
      if (value === 'revert') return rest;
      const original = originalOf(raw, series, x);
      if (value === original) return rest;
      return [...rest, { series, x, value, original }];
    });
    setPoint(null);
  };

  const onChartClick = (e: ChartClick) => {
    if (!expert || !data) return;
    // Клік по кільцю видаленої точки відкриває ту саму точку (щоб повернути значення)
    const series = data.kind === 'pie' ? 'balance' : e.seriesId?.startsWith('deleted|') ? e.seriesId.slice('deleted|'.length) : data.series[e.seriesIndex]?.key;
    if (series) setPoint({ series, x: e.dataIndex });
  };

  const current = point && data ? (data.kind === 'pie' ? data.table.rows[point.x]?.cells[0] : data.table.rows.find((r) => r.key === point.series)?.cells[point.x]) : null;
  const pointUnit = point && data ? (data.kind === 'pie' ? data.axes[0].unit : (data.axes[data.series.find((s) => s.key === point.series)?.yAxis ?? 0]?.unit ?? '')) : '';
  const loading = q.isPending || savedLoading;

  return (
    <>
      <section className="card">
        <div className="card-head">
          <div className="card-head-text">
            <h2>{loading ? <Skeleton width={420} height={16} /> : title}</h2>
            <span className="caption">
              {saved ? `Збережений графік № ${saved.id}` : 'Графік не збережено'}
              {data?.kind === 'line' && ' · нулі й місяці без даних - розриви'}
            </span>
          </div>
          <div className="card-actions">
            <Button
              size="sm"
              icon={FlaskConical}
              variant={expert ? 'primary' : 'default'}
              aria-pressed={expert}
              disabled={!raw}
              onClick={() => {
                setExpert((v) => !v);
                setPoint(null);
              }}
            >
              Режим експерта
            </Button>
            <Button
              size="sm"
              icon={Save}
              loading={save.isPending}
              disabled={!raw || (saved != null && !dirty)}
              onClick={() => ensureSaved().then(() => setNotice(saved ? 'Зміни збережено разом з графіком' : 'Графік збережено'))}
            >
              {saved ? 'Зберегти зміни' : 'Зберегти графік'}
            </Button>
            <Button
              size="sm"
              icon={FilePlus2}
              loading={addToReport.isPending}
              disabled={!raw}
              onClick={async () => {
                const id = await ensureSaved();
                const r = await addToReport.mutateAsync(id);
                setNotice(`Додано до звіту «${r.title}» як рисунок ${r.figures.length}`);
              }}
            >
              Додати до звіту
            </Button>
          </div>
        </div>

        {(overrides.length > 0 || expert) && (
          <div className="expert-bar" role="status">
            <span>
              {overrides.length ? `Змінено у графіку: ${overrides.length} ${overrides.length === 1 ? 'значення' : overrides.length < 5 ? 'значення' : 'значень'}` : 'Режим експерта: клікніть точку, стовпчик, сектор або клітинку таблиці'}
              {dirty && <span className="muted"> · не збережено</span>}
            </span>
            {overrides.length > 0 && (
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => (setOverrides([]), setPoint(null))}>
                Скинути зміни
              </Button>
            )}
          </div>
        )}
        {notice && !save.isPending && !addToReport.isPending && <p className="card-notice">{notice}</p>}
        <FormError message={save.isError ? errorText(save.error) : addToReport.isError ? errorText(addToReport.error) : null} />

        {point && data && (
          <PointEditor
            key={overrideKey(point.series, point.x)}
            label={pointLabel(data, point)}
            unit={pointUnit}
            digits={data.table.digits}
            original={originalOf(raw!, point.series, point.x)}
            current={current ?? null}
            overridden={overrides.some((o) => o.series === point.series && o.x === point.x)}
            onApply={(v) => setOverride(point.series, point.x, v)}
            onRevert={() => setOverride(point.series, point.x, 'revert')}
            onClose={() => setPoint(null)}
          />
        )}

        <div className="chart-body">
          {loading ? <MessagesSkeleton /> : <Messages items={data?.messages} />}
          {q.isError ? (
            <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
          ) : loading || !data || !option ? (
            <Skeleton width="100%" height={380} />
          ) : !data.series.some((s) => s.data.some((v) => v != null)) ? (
            <EmptyState icon={ChartLine} title="Немає даних для графіка" text="Оберіть інший підрозділ, ресурс або період." />
          ) : (
            <div className={q.isFetching ? 'chart-wrap is-fetching' : 'chart-wrap'}>
              <Chart ref={chartRef} option={option} height={data.kind === 'pie' ? 400 : 400} onClick={onChartClick} label={title} />
            </div>
          )}
        </div>

        {loading || !data ? (
          <TableSkeleton rows={6} cols={13} first={120} />
        ) : (
          <ChartTable data={data} overrides={overrides} onCell={expert ? (series, x) => setPoint({ series, x }) : undefined} selected={point} />
        )}
      </section>

      <ExpertComments
        comments={saved?.comments}
        loading={savedLoading}
        saving={comments.add.isPending || save.isPending}
        error={comments.add.error ?? comments.remove.error}
        onAdd={async (text) => {
          const chartId = await ensureSaved();
          await comments.add.mutateAsync({ chartId, text });
        }}
        onDelete={(id) => comments.remove.mutate(id)}
      />
    </>
  );
}
