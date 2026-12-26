import { ExpandRow } from '@/components/ExpandRow';
import { RadioRow, Txt } from '@/components/ui';
import { STALE_DAY_OPTIONS } from '@/domain/rotation';
import { t } from '@/i18n';
import { syncReminders } from '@/services/reminders';
import { useReminders } from '@/store/reminders';

/** Ab wann ein ungetragenes Teil unter „Schrank pflegen“ erscheint. */
export function StaleDaysRow({ divider }: { divider?: boolean }) {
  const { staleDays, set } = useReminders();
  const months = staleDays === 60 ? '2' : staleDays === 90 ? '3' : '6';
  return (
    <ExpandRow testID="profile-stale-days" icon="hourglass-outline" label={t('Vorschlagen nach')} value={t('{months} Monaten', { months })} divider={divider}>
      <Txt variant="small" muted>
        {t('So lange darf ein Teil ungetragen hängen, bevor es hier erscheint und öfter vorgeschlagen wird.')}
      </Txt>
      {STALE_DAY_OPTIONS.map((d) => (
        <RadioRow
          key={d}
          testID={`stale-days-${d}`}
          label={d === 60 ? t('2 Monaten ohne Tragen') : d === 90 ? t('3 Monaten ohne Tragen') : t('6 Monaten ohne Tragen')}
          selected={staleDays === d}
          onPress={() => {
            set({ staleDays: d });
            void syncReminders();
          }}
        />
      ))}
    </ExpandRow>
  );
}
