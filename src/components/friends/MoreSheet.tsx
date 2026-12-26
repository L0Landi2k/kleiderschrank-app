import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Notice, Txt } from '@/components/ui';
import type { Ask } from '@/domain/friends';
import { t } from '@/i18n';
import { blockPerson, errorText, hideAsk, reportAsk } from '@/services/friends';

import { BottomSheet, Row, ToneIcon } from './shared';

const REASONS = [
  { id: 'inappropriate', label: t('Anstößiger Inhalt') },
  { id: 'person', label: t('Zeigt jemanden ohne Erlaubnis') },
  { id: 'insult', label: t('Beleidigung oder Belästigung') },
  { id: 'other', label: t('Etwas anderes') },
];

export type MoreTarget = { ask: Ask; answer?: { id: string; userId: string | null; name: string | null } };

/** „…“ an fremden Outfits und Antworten: melden, blockieren, ausblenden. */
export function MoreSheet({ target, onClose, onGone }: { target: MoreTarget | null; onClose: () => void; onGone?: () => void }) {
  return (
    <BottomSheet visible={!!target} onClose={onClose} testID="friends-more">
      {target ? <Content target={target} onClose={onClose} onGone={onGone} /> : null}
    </BottomSheet>
  );
}

function Content({ target: { ask, answer }, onClose, onGone }: { target: MoreTarget; onClose: () => void; onGone?: () => void }) {
  const [step, setStep] = useState<'menu' | 'report' | 'block' | 'done'>('menu');
  const [reason, setReason] = useState('inappropriate');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const who = answer ? answer.name || t('Jemand') : ask.from.name;
  const personId = answer ? answer.userId : ask.from.userId;

  const run = async (fn: () => Promise<unknown>, after: () => void) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      after();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const leave = () => {
    onClose();
    if (!answer) onGone?.();
  };
  const problem = error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null;

  if (step === 'done') {
    return (
      <>
        <Txt variant="headline">{t('Danke, wir schauen es uns an')}</Txt>
        <Txt muted>{t('Wir prüfen es innerhalb von 24 Stunden. {name} erfährt nicht, wer gemeldet hat.', { name: who })}</Txt>
        <Button testID="friends-more-ok" label={t('Fertig')} onPress={leave} />
      </>
    );
  }
  if (step === 'report') {
    return (
      <>
        <Txt variant="headline">{t('Was stimmt hier nicht?')}</Txt>
        <View>
          {REASONS.map((r, i) => (
            <Row key={r.id} first={i === 0} testID={`friends-reason-${r.id}`} title={r.label} checked={reason === r.id} onPress={() => setReason(r.id)} />
          ))}
        </View>
        {problem}
        <Button testID="friends-report-send" label={t('Meldung abschicken')} loading={busy} onPress={() => void run(() => reportAsk(ask.id, reason, answer?.id), () => setStep('done'))} />
      </>
    );
  }
  if (step === 'block' && personId) {
    return (
      <>
        <Txt variant="headline">{t('{name} blockieren?', { name: who })}</Txt>
        <Txt muted>{t('Ihr seht nichts mehr voneinander. {name} erfährt nichts davon. Aufheben kannst du es unter „Personen“.', { name: who })}</Txt>
        {problem}
        <Button testID="friends-block-confirm" variant="danger" label={t('Blockieren')} loading={busy} onPress={() => void run(() => blockPerson(personId), leave)} />
        <Button variant="ghost" label={t('Abbrechen')} onPress={onClose} />
      </>
    );
  }
  return (
    <>
      <Txt variant="label">{answer ? t('Antwort von {name}', { name: who }) : t('Outfit von {name}', { name: who })}</Txt>
      <View>
        <Row
          first
          testID="friends-report"
          lead={<ToneIcon icon="flag-outline" />}
          title={answer ? t('Antwort melden') : t('Outfit melden')}
          text={t('Wir prüfen es, {name} erfährt nichts davon', { name: who })}
          onPress={() => setStep('report')}
        />
        {personId ? <Row testID="friends-block" lead={<ToneIcon icon="hand-left-outline" />} title={t('{name} blockieren', { name: who })} text={t('Ihr seht nichts mehr voneinander')} onPress={() => setStep('block')} /> : null}
        {answer ? null : (
          <Row testID="friends-hide" lead={<ToneIcon icon="eye-off-outline" />} title={t('Ausblenden')} text={t('Nur bei dir, die anderen sehen es weiter')} right={null} onPress={() => void run(() => hideAsk(ask.id), leave)} />
        )}
      </View>
      {problem}
    </>
  );
}

const styles = StyleSheet.create({ flush: { marginHorizontal: 0 } });

