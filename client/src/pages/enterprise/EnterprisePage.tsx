import { PageHeader } from '../../components/ui';
import { LimitsCard } from './LimitsCard';
import { PassportCard } from './PassportCard';
import { UnitsCard } from './UnitsCard';

export function EnterprisePage() {
  return (
    <div className="page">
      <PageHeader title="Підприємство" sub="Паспорт, структурні одиниці та межі генерації обсягів споживання" />
      <PassportCard />
      <UnitsCard />
      <LimitsCard />
    </div>
  );
}
