// Store-Stand abgleichen (Workflow „Store: Stand abgleichen“, ohne Abhängigkeiten):
// - iOS: neuesten TestFlight-Build der externen Gruppe zuweisen und zur Beta-Prüfung geben (beides, falls noch nicht geschehen).
// - Beide: nachsehen, welche Fassung wirklich zu haben ist, und sie dem Server melden (Hinweis „Neue Version verfügbar“).
// Veröffentlicht nie etwas für alle: weder Play-Produktion noch die App-Store-Prüfung.
//
// Umgebung: API_URL, ADMIN_TOKEN · iOS: ASC_API_KEY_P8, ASC_KEY_ID, ASC_ISSUER_ID · Android: PLAY_SERVICE_ACCOUNT_JSON
// --wait <Minuten>: so lange auf die Verarbeitung eines frisch hochgeladenen iOS-Builds warten.
import { createSign, sign } from 'node:crypto';

const APP_ID = '6849567537';
const PACKAGE = 'de.tuckly.app';
const TESTER_GROUP = 'Tester';

const env = process.env;
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const note = (line) => console.log(line);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function request(url, init = {}) {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(`${init.method ?? 'GET'} ${new URL(url).pathname} → ${res.status}: ${text.slice(0, 400)}`), { status: res.status });
  return text ? JSON.parse(text) : null;
}

async function report(platform, channel, found) {
  await request(`${env.API_URL}/v1/admin/store-releases`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.ADMIN_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ platform, channel, build: found?.build ?? null, version: found?.version }),
  });
  note(`${platform} ${channel}: ${found ? `${found.version} (${found.build})` : 'keine'}`);
}

const newest = (list) => list.reduce((best, b) => (!best || b.build > best.build ? b : best), null);

// ── iOS ───────────────────────────────────────────────────────────────────────

function ascToken() {
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: 'ES256', kid: env.ASC_KEY_ID, typ: 'JWT' })}.${b64({ iss: env.ASC_ISSUER_ID, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' })}`;
  return `${head}.${sign('sha256', Buffer.from(head), { key: env.ASC_API_KEY_P8, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

const asc = (path, method = 'GET', data) =>
  request(`https://api.appstoreconnect.apple.com${path}`, {
    method,
    headers: { authorization: `Bearer ${ascToken()}`, 'content-type': 'application/json' },
    body: data ? JSON.stringify({ data }) : undefined,
  });

async function iosBuilds() {
  const res = await asc(`/v1/builds?filter[app]=${APP_ID}&sort=-uploadedDate&limit=20&include=preReleaseVersion,buildBetaDetail`);
  const included = new Map((res.included ?? []).map((i) => [`${i.type}/${i.id}`, i.attributes]));
  const related = (b, name) => {
    const ref = b.relationships?.[name]?.data;
    return ref ? { id: ref.id, ...included.get(`${ref.type}/${ref.id}`) } : null;
  };
  return res.data
    .filter((b) => !b.attributes.expired)
    .map((b) => ({
      id: b.id,
      build: Number(b.attributes.version),
      version: related(b, 'preReleaseVersion')?.version,
      uploadedAt: Date.parse(b.attributes.uploadedDate),
      processing: b.attributes.processingState,
      detail: related(b, 'buildBetaDetail'),
    }));
}

/** Neuesten fertigen Build an die Testergruppe geben. Apple prüft den ersten Build jeder Version, danach geht es meist sofort. */
async function distribute(build, groupId) {
  const state = build.detail?.externalBuildState;
  note(`iOS Build ${build.build}: ${build.processing}, extern ${state}`);
  const inGroup = (await asc(`/v1/betaGroups/${groupId}/relationships/builds?limit=200`)).data.some((b) => b.id === build.id);
  if (!inGroup) {
    if (build.detail) await asc(`/v1/buildBetaDetails/${build.detail.id}`, 'PATCH', { type: 'buildBetaDetails', id: build.detail.id, attributes: { autoNotifyEnabled: true } });
    const texts = (await asc(`/v1/builds/${build.id}/betaBuildLocalizations`)).data;
    if (!texts.some((l) => l.attributes.whatsNew)) {
      const whatsNew = 'Neue Fassung mit den letzten Verbesserungen. Fehler bitte in der App melden: Profil → „Fehler melden oder Idee schicken“.';
      const own = texts.find((l) => l.attributes.locale === 'de-DE');
      if (own) await asc(`/v1/betaBuildLocalizations/${own.id}`, 'PATCH', { type: 'betaBuildLocalizations', id: own.id, attributes: { whatsNew } });
      else {
        await asc('/v1/betaBuildLocalizations', 'POST', {
          type: 'betaBuildLocalizations',
          attributes: { locale: 'de-DE', whatsNew },
          relationships: { build: { data: { type: 'builds', id: build.id } } },
        });
      }
    }
    await asc(`/v1/betaGroups/${groupId}/relationships/builds`, 'POST', [{ type: 'builds', id: build.id }]);
    note(`iOS Build ${build.build} der Gruppe „${TESTER_GROUP}“ zugewiesen`);
  }
  if (state === 'READY_FOR_BETA_SUBMISSION') {
    try {
      await asc('/v1/betaAppReviewSubmissions', 'POST', { type: 'betaAppReviewSubmissions', relationships: { build: { data: { type: 'builds', id: build.id } } } });
      note(`iOS Build ${build.build} zur Beta-Prüfung gegeben`);
    } catch (e) {
      // Ein anderer Build ist noch in Prüfung: Der nächste Lauf versucht es erneut.
      if (e.status !== 409 && e.status !== 422) throw e;
      console.log(`::warning::Beta-Prüfung für Build ${build.build} noch nicht möglich: ${e.message}`);
    }
  }
}

async function syncIos(waitMinutes) {
  let builds = await iosBuilds();
  const until = Date.now() + waitMinutes * 60_000;
  // Ein frisch hochgeladener Build taucht erst nach einigen Minuten in der Liste auf und wird dann noch verarbeitet.
  const pending = () => {
    const last = newest(builds);
    return !last || last.processing === 'PROCESSING' || Date.now() - last.uploadedAt > 45 * 60_000;
  };
  while (Date.now() < until && pending()) {
    await sleep(60_000);
    builds = await iosBuilds();
  }
  const group = (await asc(`/v1/betaGroups?filter[app]=${APP_ID}&limit=50`)).data.find((g) => !g.attributes.isInternalGroup && g.attributes.name === TESTER_GROUP);
  if (!group) throw new Error(`Externe TestFlight-Gruppe „${TESTER_GROUP}“ nicht gefunden`);
  const latest = newest(builds.filter((b) => b.processing === 'VALID'));
  if (latest) await distribute(latest, group.id);

  builds = await iosBuilds();
  for (const b of builds) note(`  Stand Build ${b.build}: ${b.processing}, intern ${b.detail?.internalBuildState}, extern ${b.detail?.externalBuildState}, automatisch ${b.detail?.autoNotifyEnabled}`);
  const groupBuilds = new Set((await asc(`/v1/betaGroups/${group.id}/relationships/builds?limit=200`)).data.map((b) => b.id));
  note(`  In der Gruppe: ${builds.filter((b) => groupBuilds.has(b.id)).map((b) => b.build).join(', ') || 'kein Build'} · öffentlicher Link ${group.attributes.publicLinkEnabled ? 'an' : 'aus'}`);
  // Freigegeben, in der Gruppe und mit automatischer Verteilung = zu haben. „IN_BETA_TESTING“ meldet Apple offenbar erst mit der ersten externen Testerin.
  const available = (b) =>
    groupBuilds.has(b.id) && (b.detail?.externalBuildState === 'IN_BETA_TESTING' || (b.detail?.externalBuildState === 'BETA_APPROVED' && b.detail.autoNotifyEnabled));
  await report('ios', 'test', newest(builds.filter(available)));

  const live = await asc(`/v1/apps/${APP_ID}/appStoreVersions?filter[appVersionState]=READY_FOR_DISTRIBUTION&include=build&limit=5`);
  const liveBuilds = new Map((live.included ?? []).filter((i) => i.type === 'builds').map((i) => [i.id, Number(i.attributes.version)]));
  await report('ios', 'public', newest(live.data.map((v) => ({ version: v.attributes.versionString, build: liveBuilds.get(v.relationships?.build?.data?.id) })).filter((v) => v.build)));
}

// ── Android ───────────────────────────────────────────────────────────────────

async function googleToken() {
  const key = JSON.parse(env.PLAY_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 900 })}`;
  const assertion = `${head}.${createSign('RSA-SHA256').update(head).sign(key.private_key).toString('base64url')}`;
  const res = await request('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  return res.access_token;
}

async function syncAndroid() {
  const headers = { authorization: `Bearer ${await googleToken()}` };
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/edits`;
  // Lesen geht nur über eine „Bearbeitung“; sie wird verworfen, nie übernommen.
  const edit = await request(base, { method: 'POST', headers });
  try {
    const { tracks = [] } = await request(`${base}/${edit.id}/tracks`, { headers });
    const live = (track) =>
      newest(
        (tracks.find((t) => t.track === track)?.releases ?? [])
          .filter((r) => r.status === 'completed')
          .flatMap((r) => (r.versionCodes ?? []).map((c) => ({ build: Number(c), version: /^\d+(\.\d+)+/.exec(r.name ?? '')?.[0] ?? String(c) }))),
      );
    await report('android', 'test', live('internal'));
    await report('android', 'public', live('production'));
  } finally {
    await request(`${base}/${edit.id}`, { method: 'DELETE', headers }).catch(() => undefined);
  }
}

// ──────────────────────────────────────────────────────────────────────────────

const waitArg = process.argv.indexOf('--wait');
const jobs = [
  ['iOS', env.ASC_API_KEY_P8 && env.ASC_KEY_ID && env.ASC_ISSUER_ID, () => syncIos(waitArg > 0 ? Number(process.argv[waitArg + 1]) : 0)],
  ['Android', env.PLAY_SERVICE_ACCOUNT_JSON, syncAndroid],
];
for (const [name, ready, run] of jobs) {
  if (!ready) {
    console.log(`::warning::${name}: Zugang fehlt, übersprungen`);
    continue;
  }
  try {
    await run();
  } catch (e) {
    console.log(`::error::${name}: ${e.message}`);
    process.exitCode = 1;
  }
}
