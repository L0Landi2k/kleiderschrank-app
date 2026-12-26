import { ExpandRow } from '@/components/ExpandRow';
import { RadioRow, Txt } from '@/components/ui';
import { STALE_DAY_OPTIONS } from '@/domain/rotation';
import { t } from '@/i18n';
import { syncReminders } from '@/services/reminders';
import { useReminders } from '@/store/reminders';

/** Ab wann ein ungetragenes Teil unter „Schrank pflegen“ erscheint. */
export function StaleDaysRow({ divider }: { divider?: boolean }) {
  const { staleDays, set } = useReminders();
  return (
    <ExpandRow testID="profile-stale-days" icon="hourglass-outline" label={t('Teile erscheinen nach')} value={t('{days} Tagen', { days: staleDays })} divider={divider}>
      <Txt variant="small" muted>
        {t('So lange darf ein Teil ungetragen hängen, bevor es unter „Schrank pflegen“ erscheint und öfter vorgeschlagen wird.')}
      </Txt>
      {STALE_DAY_OPTIONS.map((d) => (
        <RadioRow
          key={d}
          testID={`stale-days-${d}`}
          label={t('{days} Tagen ohne Tragen', { days: d })}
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
