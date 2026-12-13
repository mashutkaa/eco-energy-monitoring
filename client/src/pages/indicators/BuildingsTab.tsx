import { Building } from 'lucide-react';
import { errorText } from '../../api';
import { fmtNum } from '../../format';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { useBuildingIndicators } from '../../hooks/useIndicators';
import { IndicatorTable, Messages, MessagesSkeleton, TableSkeleton } from './shared';

const DD_HINT =
  'Д = max(0; 15,5 - Tср) × кількість днів місяця. Спрощення формули методички: добових температур у базі немає, тому береться середньомісячна температура довкілля.';

const HINTS = {
  degree_days: DD_HINT,
  specific_heat: 'Теплова енергія за місяць / опалювальна площа',
  specific_heat_dd: 'Теплова енергія / (опалювальна площа × градусо-дні), 1 Гкал = 10⁶ ккал',
  specific_el: 'Електроенергія за місяць / освітлювальна площа',
  water_per_person: 'Холодна вода за місяць / кількість працівників',
};

/** Вкладка 2: питоме енергоспоживання будівель обраного підрозділу. */
export function BuildingsTab({ unitId, year, busy }: { unitId: number; year: number; busy: boolean }) {
  const q = useBuildingIndicators(unitId, year);
  const data = q.data;
  const loading = busy || q.isPending;

  return (
    <>
      {loading ? <MessagesSkeleton /> : <Messages items={data?.messages} />}
      {q.isError ? (
        <section className="card">
          <ErrorState message={errorText(q.error)} onRetry={() => q.refetch()} />
        </section>
      ) : loading || !data ? (
        <section className="card">
          <div className="card-head">
            <div className="card-head-text">
              <Skeleton width={320} height={16} />
              <Skeleton width={420} />
            </div>
          </div>
          <TableSkeleton rows={8} />
        </section>
      ) : !data.buildings.length ? (
        <section className="card">
          <EmptyState
            icon={Building}
            title="Площі не задано"
            text="Питомі показники рахуються для підрозділів з опалювальною або освітлювальною площею. Площі вносяться на вкладці «Вхідні дані»."
          />
        </section>
      ) : (
        data.buildings.map((b) => (
          <section className="card" key={b.unit.id}>
            <div className="card-head">
              <div className="card-head-text">
                <h2>
                  {b.unit.name}, {year}
                </h2>
                <span className="caption">
                  Опалювальна площа: {b.unit.heatedArea ? `${fmtNum(b.unit.heatedArea, 0)} м²` : 'немає'} · освітлювальна:{' '}
                  {b.unit.litArea ? `${fmtNum(b.unit.litArea, 0)} м²` : 'немає'} · працівників: {b.unit.staffCount ?? 'не задано'}
                </span>
              </div>
            </div>
            <IndicatorTable rows={b.rows} hints={HINTS} />
          </section>
        ))
      )}
      <p className="footnote">
        Градусо-дні: {DD_HINT} Тепло на м² на градусо-день дозволяє порівнювати роки з різною зимою; показано в ккал, бо в Гкал значення дуже малі
        (1 Гкал = 10⁶ ккал).
      </p>
    </>
  );
}
