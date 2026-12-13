import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, ExternalLink, FileSpreadsheet, FileText, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, errorText, type ExportFigure, type ReportFigure, type SavedChart } from '../../api';
import { Chart, renderPng } from '../../components/Chart';
import { Button, Card, CardHeader, EmptyState, ErrorState, FormError, PageHeader, Skeleton } from '../../components/ui';
import { useAddToReport, useChartData, useReport, useReportActions, useReports, useSavedCharts } from '../../hooks/useCharts';
import { buildOption, readTheme } from '../../lib/chartOption';
import { applyOverrides, describeOverrides, overrideKey } from '../../lib/overrides';
import { chartUrl } from '../charts/ChartsPage';

const caption = (n: number, title: string) => `Рисунок ${n} - ${title}`;

/** ЛР3: звіт з набору збережених графіків, нумерація рисунків і експорт у Word та Excel. */
export function ReportPage() {
  const reports = useReports();
  const [sp, setSp] = useSearchParams();
  const reportId = Number(sp.get('report')) || reports.data?.[0]?.id || null;
  const report = useReport(reportId);
  const actions = useReportActions(reportId);
  const qc = useQueryClient();
  const [exporting, setExporting] = useState<'docx' | 'xlsx' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string | null>(null);

  /** Зображення і таблиці всіх рисунків: той самий код, що й на екрані, але полотно 1200 px. */
  const exportReport = async (format: 'docx' | 'xlsx') => {
    if (!report.data) return;
    setExporting(format);
    setExportError(null);
    try {
      const theme = readTheme();
      const figures: ExportFigure[] = [];
      for (const f of report.data.figures) {
        const raw = await qc.fetchQuery({ queryKey: ['chart', f.chart.type, f.chart.params], queryFn: () => api.chart(f.chart.type, f.chart.params) });
        const overrides = f.chart.overrides ?? [];
        const data = applyOverrides(raw, overrides);
        const png = await renderPng(buildOption(data, { theme, overrides, forExport: true, width: 1200 }), 1200, data.kind === 'pie' ? 560 : 600);
        const changed = new Map(overrides.map((o) => [overrideKey(o.series, o.x), o]));
        figures.push({
          figureId: f.id,
          ...png,
          note: describeOverrides(raw, overrides),
          table: {
            head: data.table.head,
            columns: data.table.columns,
            extraLabel: data.table.extraLabel,
            unit: data.table.unit,
            digits: data.table.digits,
            rows: data.table.rows.map((r, ri) => ({
              label: r.label,
              extra: r.extra ?? null,
              cells: r.cells.map((value, x) => {
                const o = changed.get(data.kind === 'pie' ? overrideKey('balance', ri) : overrideKey(r.key, x));
                return o ? { value, changed: true, original: o.original } : { value };
              }),
            })),
          },
        });
      }
      const { blob, name } = await api.exportReport(report.data.id, format, figures);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setExportError(errorText(e));
    } finally {
      setExporting(null);
    }
  };

  const figures = report.data?.figures ?? [];

  return (
    <div className="page page-wide">
      <PageHeader
        title="Звіт"
        sub="Рисунки нумеруються автоматично за порядком; під кожним - експертна оцінка і примітка про зміни експерта"
        actions={
          <>
            <Button icon={FileText} loading={exporting === 'docx'} disabled={!figures.length || exporting != null} onClick={() => exportReport('docx')}>
              {exporting === 'docx' ? 'Формування...' : 'Завантажити Word'}
            </Button>
            <Button icon={FileSpreadsheet} loading={exporting === 'xlsx'} disabled={!figures.length || exporting != null} onClick={() => exportReport('xlsx')}>
              {exporting === 'xlsx' ? 'Формування...' : 'Завантажити Excel'}
            </Button>
          </>
        }
      />
      <FormError message={exportError} />

      <div className="filters">
        <label className="inline-field">
          Звіт
          <select className="input" value={reportId ?? ''} disabled={!reports.data?.length} onChange={(e) => setSp({ report: e.target.value })}>
            {reports.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} ({r._count.figures})
              </option>
            ))}
          </select>
        </label>
        {report.data &&
          (editingTitle == null ? (
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditingTitle(report.data!.title)}>
              Перейменувати звіт
            </Button>
          ) : (
            <TitleForm
              value={editingTitle}
              onChange={setEditingTitle}
              saving={actions.rename.isPending}
              onSave={() => actions.rename.mutate(editingTitle.trim(), { onSuccess: () => setEditingTitle(null) })}
              onCancel={() => setEditingTitle(null)}
              label="Назва звіту"
            />
          ))}
      </div>

      {reports.isError || report.isError ? (
        <Card>
          <ErrorState message={errorText(reports.error ?? report.error)} onRetry={() => (reports.refetch(), report.refetch())} />
        </Card>
      ) : reports.isPending || (reportId != null && report.isPending) ? (
        <Card>
          <Skeleton width="100%" height={420} />
        </Card>
      ) : !report.data ? (
        <Card>
          <EmptyState icon={FileText} title="Звітів ще немає" text="Збережіть графік на сторінці «Графіки» і натисніть «Додати до звіту»." />
        </Card>
      ) : (
        <>
          <h2 className="report-title">{report.data.title}</h2>
          {!figures.length && (
            <Card>
              <EmptyState icon={FileText} title="У звіті немає рисунків" text="Додайте збережені графіки зі списку нижче або зі сторінки «Графіки»." />
            </Card>
          )}
          {figures.map((f, i) => (
            <FigureCard key={f.id} figure={f} number={i + 1} total={figures.length} actions={actions} />
          ))}
          <FormError
            message={
              actions.move.isError
                ? errorText(actions.move.error)
                : actions.remove.isError
                  ? errorText(actions.remove.error)
                  : actions.renameChart.isError
                    ? errorText(actions.renameChart.error)
                    : null
            }
          />
        </>
      )}

      <SavedChartsCard inReport={new Set(figures.map((f) => f.chart.id))} />
    </div>
  );
}

function FigureCard({ figure, number, total, actions }: { figure: ReportFigure; number: number; total: number; actions: ReturnType<typeof useReportActions> }) {
  const c = figure.chart;
  const q = useChartData(c.type, c.params);
  const theme = useMemo(readTheme, []);
  const overrides = useMemo(() => c.overrides ?? [], [c.overrides]);
  const data = useMemo(() => (q.data ? applyOverrides(q.data, overrides) : null), [q.data, overrides]);
  const option = useMemo(() => (data ? buildOption(data, { theme, overrides }) : null), [data, theme, overrides]);
  const note = q.data ? describeOverrides(q.data, overrides) : null;
  const [title, setTitle] = useState<string | null>(null);
  const busy = actions.move.isPending || actions.remove.isPending;

  return (
    <section className="card figure">
      <div className="figure-tools">
        <span className="caption">Рисунок {number}</span>
        <div className="card-actions">
          <Link className="btn btn-sm btn-ghost" to={chartUrl(c)}>
            <ExternalLink size={16} strokeWidth={1.75} aria-hidden />
            Відкрити
          </Link>
          <button type="button" className="icon-btn" title="Вище" aria-label={`Рисунок ${number}: вище`} disabled={number === 1 || busy} onClick={() => actions.move.mutate({ figureId: figure.id, dir: 'up' })}>
            <ArrowUp size={16} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Нижче"
            aria-label={`Рисунок ${number}: нижче`}
            disabled={number === total || busy}
            onClick={() => actions.move.mutate({ figureId: figure.id, dir: 'down' })}
          >
            <ArrowDown size={16} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            title="Прибрати зі звіту"
            aria-label={`Прибрати рисунок ${number} зі звіту`}
            disabled={busy}
            onClick={() => window.confirm(`Прибрати рисунок ${number} зі звіту? Збережений графік лишиться.`) && actions.remove.mutate(figure.id)}
          >
            <Trash2 size={16} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      </div>
      {q.isError ? (
        <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
      ) : !option ? (
        <Skeleton width="100%" height={340} />
      ) : (
        <Chart option={option} height={340} label={c.title} />
      )}
      {title == null ? (
        <p className="figure-caption">
          {caption(number, c.title)}
          <button type="button" className="icon-btn" title="Змінити назву" aria-label="Змінити назву рисунка" onClick={() => setTitle(c.title)}>
            <Pencil size={14} strokeWidth={1.75} aria-hidden />
          </button>
        </p>
      ) : (
        <TitleForm
          value={title}
          onChange={setTitle}
          saving={actions.renameChart.isPending}
          onSave={() => actions.renameChart.mutate({ chartId: c.id, title: title.trim() }, { onSuccess: () => setTitle(null) })}
          onCancel={() => setTitle(null)}
          label="Назва рисунка"
        />
      )}
      <div className="figure-text">
        {c.lastComment ? (
          <p>
            <span className="strong">Експертна оцінка: </span>
            {c.lastComment.text}
          </p>
        ) : (
          <p className="muted">Експертної оцінки ще немає: її можна написати на сторінці графіка («Відкрити»).</p>
        )}
        {note && <p className="figure-note">{note}</p>}
      </div>
    </section>
  );
}

function TitleForm({ value, onChange, onSave, onCancel, saving, label }: { value: string; onChange: (v: string) => void; onSave: () => void; onCancel: () => void; saving: boolean; label: string }) {
  return (
    <form
      className="title-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSave();
      }}
    >
      <input className="input" value={value} aria-label={label} autoFocus onChange={(e) => onChange(e.target.value)} />
      <Button size="sm" variant="primary" type="submit" icon={Check} loading={saving} disabled={!value.trim()}>
        Зберегти
      </Button>
      <Button size="sm" type="button" variant="ghost" icon={X} onClick={onCancel}>
        Скасувати
      </Button>
    </form>
  );
}

function SavedChartsCard({ inReport }: { inReport: Set<number> }) {
  const q = useSavedCharts();
  const add = useAddToReport();
  return (
    <Card>
      <CardHeader title="Збережені графіки" sub="Графіки зі сторінки «Графіки»; кожен можна додати до звіту наступним рисунком" />
      {q.isError ? (
        <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>№</th>
                <th>Назва</th>
                <th>Зміни експерта</th>
                <th>Оцінка</th>
                <th>
                  <span className="sr-only">Дії</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {q.isPending
                ? Array.from({ length: 4 }, (_, i) => (
                    <tr key={i}>
                      {[20, 360, 60, 200, 120].map((w, j) => (
                        <td key={j}>
                          <Skeleton width={w} />
                        </td>
                      ))}
                    </tr>
                  ))
                : q.data.map((c: SavedChart) => (
                    <tr key={c.id}>
                      <td className="num muted">{c.id}</td>
                      <td className="wrap">
                        <Link to={chartUrl(c)}>{c.title}</Link>
                      </td>
                      <td className="muted">{c.overrides?.length ? `${c.overrides.length}` : '-'}</td>
                      <td className="muted wrap comment-preview">{c.lastComment?.text ?? 'немає'}</td>
                      <td className="cell-actions">
                        <Button
                          size="sm"
                          icon={Plus}
                          loading={add.isPending && add.variables === c.id}
                          disabled={add.isPending}
                          onClick={() => add.mutate(c.id)}
                          title={inReport.has(c.id) ? 'Графік уже є у звіті; буде додано ще раз' : undefined}
                        >
                          Додати до звіту
                        </Button>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}
      <FormError message={add.isError ? errorText(add.error) : null} />
    </Card>
  );
}
