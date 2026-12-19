import { t } from '../i18n';

/**
 * Kurze Tour beim ersten Start: ein Schritt je Reiter, in der Reihenfolge der Reiter-Leiste.
 * Bewusst klein (fünf Sätze, jederzeit überspringbar), damit der Einstieg nicht nach Arbeit aussieht.
 */
export interface TourStep {
  /** Name der Reiter-Route (Reihenfolge = Reiter-Leiste). */
  tab: 'index' | 'today' | 'studio' | 'diary' | 'profile';
  title: string;
  text: string;
  /** Gehört zum Abo: in der kostenlosen Stufe ehrlich kennzeichnen. */
  plus?: boolean;
}

export function tourSteps(): TourStep[] {
  return [
    { tab: 'index', title: t('Dein Schrank'), text: t('Fotografiere deine Teile. Tuckly stellt sie frei und erkennt Art, Farbe und Anlass.') },
    {
      tab: 'today',
      title: t('Jeden Tag ein Outfit'),
      text: t('Vorschläge aus deinen eigenen Sachen. Mit Daumen hoch oder runter lernt Tuckly deinen Stil.'),
    },
    {
      tab: 'studio',
      title: t('Erst anprobieren'),
      text: t('Wische Teile am Modell durch und sieh dein Outfit, bevor du vor dem Schrank stehst.'),
      plus: true,
    },
    { tab: 'diary', title: t('Was du wirklich trägst'), text: t('Trag ein, was du anhast. So siehst du, was oft dran ist und was nur hängt.') },
    { tab: 'profile', title: t('Alles Weitere'), text: t('Dein Stil, dein Abo, Sicherung und Datenschutz findest du im Profil.') },
  ];
}

/**
 * Tour von selbst zeigen? Nur direkt nach dem Willkommen (Schranktyp gewählt, noch kein Teil),
 * damit bestehende Nutzerinnen und wiederhergestellte Schränke sie nicht ungefragt bekommen.
 */
export function shouldAutoStartTour(input: {
  hydrated: boolean;
  consentOpen: boolean;
  wardrobeType?: string;
  tourSeen?: boolean;
  garmentCount: number;
}): boolean {
  return input.hydrated && !input.consentOpen && !!input.wardrobeType && !input.tourSeen && input.garmentCount === 0;
}
