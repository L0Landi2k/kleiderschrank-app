// Besucherzählung tuckly.de: reine Funktionen (ohne Worker-Typen), damit Jest sie prüfen kann.
// Gezählt wird ohne Cookies: Herkunft, Gerät, Sprache. Keine IP, kein Profil über Tage.

export interface VisitInfo {
  path: string;
  source: string;
  refHost: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  device: 'handy' | 'tablet' | 'computer';
  os: string;
  browser: string;
  lang: string | null;
}

const BOT = /bot|crawl|spider|slurp|fetch|preview|scan|monitor|lighthouse|headless|python|curl|wget|httpclient|axios|node-fetch|go-http|java\/|facebookexternalhit|whatsapp|telegram|discord|skype|embedly|quora|pinterestbot|vkshare|semrush|ahrefs|bytespider|gptbot|claude|perplexity|chatgpt|petalbot|yandex|baidu|applebot/i;

/** Bots, Vorschau-Abrufe und Skripte zählen nicht. Echte Browser schicken Accept-Language mit. */
export function isBot(ua: string, headers: { get(name: string): string | null }): boolean {
  if (!ua || BOT.test(ua)) return true;
  if (!headers.get('accept-language')) return true;
  // Vorab-Laden durch den Browser ist kein Besuch.
  const purpose = headers.get('sec-purpose') ?? headers.get('purpose') ?? '';
  return /prefetch|prerender/i.test(purpose);
}

/** Bekannte Quellen nach Domain des Verweises (Reihenfolge = erste passende gewinnt). */
const SOURCES: [RegExp, string][] = [
  [/(^|\.)google\./, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)(duckduckgo\.com|ecosia\.org|startpage\.com|qwant\.com|search\.brave\.com|yahoo\.com|web\.de|gmx\.net|t-online\.de)$/, 'andere Suche'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(tiktok\.com|tiktokv\.com)$/, 'tiktok'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, 'facebook'],
  [/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/, 'pinterest'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/, 'x'],
  [/(^|\.)(reddit\.com)$/, 'reddit'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)$/, 'ki-assistent'],
  [/(^|\.)(mail\.google\.com|outlook\.live\.com|mail\.yahoo\.com|zoho\.(com|eu)|brevo\.com|sendibt\d*\.com)$/, 'e-mail'],
];

/** In-App-Browser verraten die App auch ohne Verweis (Instagram und TikTok schicken oft keinen). */
function inAppSource(ua: string): string | null {
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'tiktok';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'facebook';
  if (/Pinterest/i.test(ua)) return 'pinterest';
  if (/LinkedInApp/i.test(ua)) return 'linkedin';
  return null;
}

const clip = (s: string | null, n = 60) => (s ? s.trim().toLowerCase().slice(0, n) || null : null);

export function classifyVisit(url: URL, referer: string | null, ua: string, acceptLanguage: string | null): VisitInfo {
  const q = url.searchParams;
  const utmSource = clip(q.get('utm_source') ?? q.get('ref') ?? q.get('src'));
  let refHost: string | null = null;
  try {
    if (referer) refHost = new URL(referer).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    refHost = null;
  }
  const own = refHost === url.hostname.replace(/^www\./, '') || refHost === 'tuckly.de';
  let source: string;
  if (utmSource) source = SOURCES.find(([re]) => re.test(`${utmSource}.com`))?.[1] ?? (/^(ig|insta)/.test(utmSource) ? 'instagram' : /^(tt|tik)/.test(utmSource) ? 'tiktok' : utmSource);
  else if (refHost && !own) source = SOURCES.find(([re]) => re.test(refHost!))?.[1] ?? 'andere';
  else source = inAppSource(ua) ?? (own ? 'intern' : 'direkt');
  if (source === 'andere' && inAppSource(ua)) source = inAppSource(ua)!;

  const mobile = /Mobi|iPhone|iPod|Android.+Mobile|Windows Phone/i.test(ua);
  const tablet = !mobile && /iPad|Tablet|Android|Silk|Kindle/i.test(ua);
  const os = /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
    : /Android/i.test(ua) ? 'Android'
    : /Windows/i.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/i.test(ua) ? 'macOS'
    : /CrOS/i.test(ua) ? 'ChromeOS'
    : /Linux/i.test(ua) ? 'Linux' : 'andere';
  const browser = inAppSource(ua) ? `${inAppSource(ua)}-app`
    : /Edg\//.test(ua) ? 'Edge'
    : /SamsungBrowser/.test(ua) ? 'Samsung'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome|CriOS/.test(ua) ? 'Chrome'
    : /Safari/.test(ua) ? 'Safari' : 'andere';
  const lang = acceptLanguage?.split(',')[0]?.split(';')[0]?.trim().toLowerCase().slice(0, 10) || null;
  // Pfad ohne Abfrage, ohne Schrägstrich am Ende (außer Startseite), gekürzt.
  const path = (url.pathname.replace(/\/+$/, '') || '/').slice(0, 120);
  return {
    path,
    source,
    refHost: own ? null : clip(refHost, 80),
    utmSource,
    utmMedium: clip(q.get('utm_medium')),
    utmCampaign: clip(q.get('utm_campaign'), 80),
    device: mobile ? 'handy' : tablet ? 'tablet' : 'computer',
    os,
    browser,
    lang,
  };
}

/** Tag und Stunde in Berliner Zeit. */
export function berlinDayHour(ms: number): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}
