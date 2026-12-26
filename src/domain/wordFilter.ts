/**
 * Einfacher Wortfilter für alles, was Nutzer sich gegenseitig schreiben (Namen, Gruppen, Fragen, Nachrichten).
 * Fängt eindeutige Beschimpfungen und sexuelle Grobheiten in den App-Sprachen ab; für alles andere gibt es
 * Melden und Blockieren. Bewusst kurz und nur ganze Wörter, damit harmlose Sätze nicht hängen bleiben.
 * Server (verbindlich) und App (Hinweis vor dem Senden) nutzen dieselbe Liste.
 */

const WORDS = [
  // Deutsch
  'arschloch', 'fotze', 'hure', 'hurensohn', 'nutte', 'schlampe', 'wichser', 'missgeburt', 'schwuchtel', 'kanake', 'neger', 'spast', 'fick dich', 'ficken', 'schwanzlutscher', 'verrecke', 'bring dich um',
  // Englisch
  'fuck', 'fucking', 'cunt', 'whore', 'slut', 'nigger', 'nigga', 'faggot', 'retard', 'motherfucker', 'cocksucker', 'kill yourself', 'kys',
  // Französisch
  'salope', 'connard', 'connasse', 'enculé', 'encule', 'pute', 'fils de pute', 'nègre',
  // Spanisch, Portugiesisch
  'hijo de puta', 'puta', 'gilipollas', 'maricón', 'maricon', 'zorra', 'caralho', 'filho da puta', 'vadia', 'viado',
  // Italienisch
  'puttana', 'troia', 'stronzo', 'stronza', 'vaffanculo', 'frocio', 'figlio di puttana',
  // Niederländisch
  'hoer', 'kankerhoer', 'klootzak', 'flikker', 'kutwijf',
  // Polnisch
  'kurwa', 'dziwka', 'skurwysyn', 'pedał', 'jebać', 'suka',
  // Türkisch
  'orospu', 'orospu çocuğu', 'siktir', 'amına koyayım', 'ibne', 'piç',
];

/** Umgehungen wie „f.u.c.k“ oder „sch1ampe“ glätten, Umlaute behalten. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[!1|]/g, 'i')
    .replace(/0/g, 'o')
    .replace(/3/g, 'e')
    .replace(/[$5]/g, 's')
    .replace(/(\p{L})[.*_\-·](?=\p{L}[.*_\-·]|\p{L}(?!\p{L}))/gu, '$1')
    .replace(/(\p{L})\1{2,}/gu, '$1')
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LIST = WORDS.map(normalize);

export function hasOffensiveWords(text: string): boolean {
  const flat = ` ${normalize(text)} `;
  return LIST.some((w) => flat.includes(` ${w} `));
}
