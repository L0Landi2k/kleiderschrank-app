import beitraege from '../beitraege.json';
import { checkQueue, containerFields, duePosts, type Post, type Queue } from '../queue';

const post = (over: Partial<Post> = {}): Post => ({
  id: 'V02-A', art: 'reel', zeit: '2027-01-05T17:00:00+01:00', medien: ['https://cdn.example/v02.mp4'], text: 'Hallo #tuckly', ki: true, freigegeben: true, ...over,
});
const queue = (...p: Post[]): Queue => ({ pausiert: false, hoechstensProTag: 1, beitraege: p });

test('beitraege.json im Repo ist gültig', () => {
  expect(checkQueue(beitraege as Queue)).toEqual([]);
});

test('Prüfung findet typische Fehler', () => {
  expect(checkQueue(queue(post()))).toEqual([]);
  expect(checkQueue(queue(post(), post()))[0]).toContain('doppelt');
  expect(checkQueue(queue(post({ zeit: '2027-01-05T17:00' })))[0]).toContain('Zeitzone');
  expect(checkQueue(queue(post({ medien: ['http://x/y.mp4'] })))[0]).toContain('https');
  expect(checkQueue(queue(post({ art: 'karussell' })))[0]).toContain('Zahl an Medien');
  expect(checkQueue(queue(post({ ki: undefined as unknown as boolean })))[0]).toContain('ki muss');
});

test('nur Freigegebenes und Fälliges, Altes gilt als verpasst', () => {
  const now = Date.parse('2027-01-05T16:05:00Z');
  const q = queue(
    post(),
    post({ id: 'nicht-frei', freigegeben: false }),
    post({ id: 'spaeter', zeit: '2027-01-06T17:00:00+01:00' }),
    post({ id: 'alt', zeit: '2027-01-04T17:00:00+01:00' }),
    post({ id: 'lief-schon' }),
  );
  const { due, missed } = duePosts(q, new Set(['lief-schon']), now);
  expect(due.map((p) => p.id)).toEqual(['V02-A']);
  expect(missed.map((p) => p.id)).toEqual(['alt']);
});

test('Felder je Art, KI-Hinweis nur am Karussell selbst', () => {
  expect(containerFields(post())).toMatchObject({ media_type: 'REELS', is_ai_generated: true, share_to_feed: true });
  expect(containerFields(post({ art: 'probe-reel' }))).toMatchObject({ trial_params: { graduation_strategy: 'MANUAL' } });
  expect(containerFields(post({ art: 'karussell' }), ['1', '2'])).toMatchObject({ media_type: 'CAROUSEL', children: '1,2', is_ai_generated: true });
  expect(containerFields(post({ art: 'story', ki: false }))).toEqual({ media_type: 'STORIES', video_url: 'https://cdn.example/v02.mp4' });
});
