import { EmptyState, Header, Screen } from '@/components/ui';

export default function Placeholder() {
  return (
    <Screen>
      <Header title="diary" />
      <EmptyState icon="construct-outline" title="In Arbeit" />
    </Screen>
  );
}
