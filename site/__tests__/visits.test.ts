import { classifyVisit, isBot, berlinDayHour } from '../visits';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IG = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.0';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const h = (o: Record<string, string>) => ({ get: (n: string) => o[n] ?? null });
const u = (s: string) => new URL(s);

describe('Besucherzählung', () => {
  it('erkennt Google, Handy, iOS, Safari, Sprache', () => {
    const v = classifyVisit(u('https://tuckly.de/blog/silvester-outfit/'), 'https://www.google.de/', IPHONE, 'de-DE,de;q=0.9');
    expect(v).toMatchObject({ path: '/blog/silvester-outfit', source: 'google', refHost: 'google.de', device: 'handy', os: 'iOS', browser: 'Safari', lang: 'de-de' });
  });
  it('Instagram-App ohne Verweis zählt als Instagram', () => {
    expect(classifyVisit(u('https://tuckly.de/'), null, IG, 'de').source).toBe('instagram');
  });
  it('Kampagne über utm', () => {
    const v = classifyVisit(u('https://tuckly.de/?utm_source=TikTok&utm_medium=bio&utm_campaign=Launch'), null, WIN, 'de');
    expect(v).toMatchObject({ source: 'tiktok', utmSource: 'tiktok', utmMedium: 'bio', utmCampaign: 'launch', device: 'computer', os: 'Windows', browser: 'Chrome' });
  });
  it('eigene Seite = intern, ohne Verweis = direkt', () => {
    expect(classifyVisit(u('https://tuckly.de/preise'), 'https://tuckly.de/', WIN, 'de').source).toBe('intern');
    expect(classifyVisit(u('https://tuckly.de/'), null, WIN, 'de').source).toBe('direkt');
  });
  it('filtert Bots und Vorab-Laden', () => {
    expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)', h({ 'accept-language': 'de' }))).toBe(true);
    expect(isBot(WIN, h({}))).toBe(true);
    expect(isBot(WIN, h({ 'accept-language': 'de', 'sec-purpose': 'prefetch' }))).toBe(true);
    expect(isBot(WIN, h({ 'accept-language': 'de' }))).toBe(false);
  });
  it('Berliner Tag und Stunde', () => {
    expect(berlinDayHour(Date.UTC(2026, 11, 20, 23, 30))).toEqual({ day: '2026-12-21', hour: 0 });
  });
});
