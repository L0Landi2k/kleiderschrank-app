// Hinterlegt die Schlüssel für Mitteilungen (Push) bei Expo: Google (FCM V1, Dienstkonto) und Apple (APNs-Schlüssel).
// Liest sie nur aus der Umgebung und gibt sie nie aus. Mehrfach ausführbar: Was schon liegt, bleibt (mit FORCE=1 ersetzen).
import { createPrivateKey } from 'node:crypto';
import { readFileSync } from 'node:fs';

const { EXPO_TOKEN, FCM_SERVICE_ACCOUNT_JSON, GOOGLE_SERVICES_JSON, APNS_KEY_P8, APNS_KEY_ID, APPLE_TEAM_ID, FORCE } = process.env;
const PROJECT = '@l0landi2k/kleiderschrank-app';
const config = JSON.parse(readFileSync(new URL('../../app.json', import.meta.url), 'utf8')).expo;
const PACKAGE = config.android.package;
const BUNDLE = config.ios.bundleIdentifier;

const problems = [];
const parse = (name, text) => {
  try {
    return JSON.parse(text);
  } catch {
    problems.push(`${name} ist keine vollständige JSON-Datei (ganzen Inhalt der Datei einfügen).`);
    return null;
  }
};

const services = GOOGLE_SERVICES_JSON ? parse('GOOGLE_SERVICES_JSON', GOOGLE_SERVICES_JSON) : null;
const account = FCM_SERVICE_ACCOUNT_JSON ? parse('FCM_SERVICE_ACCOUNT_JSON', FCM_SERVICE_ACCOUNT_JSON) : null;
if (!GOOGLE_SERVICES_JSON) problems.push('GOOGLE_SERVICES_JSON fehlt.');
if (!FCM_SERVICE_ACCOUNT_JSON) problems.push('FCM_SERVICE_ACCOUNT_JSON fehlt.');
if (services && !services.client?.some((c) => c.client_info?.android_client_info?.package_name === PACKAGE)) problems.push(`GOOGLE_SERVICES_JSON gehört nicht zu ${PACKAGE}.`);
if (account && (account.type !== 'service_account' || !account.private_key)) problems.push('FCM_SERVICE_ACCOUNT_JSON ist kein Dienstkonto-Schlüssel.');
if (account && services && account.project_id !== services.project_info?.project_id) problems.push('Beide Google-Dateien müssen aus demselben Firebase-Projekt sein.');
if (!APNS_KEY_P8) problems.push('APNS_KEY_P8 fehlt.');
else {
  try {
    createPrivateKey(APNS_KEY_P8);
  } catch {
    problems.push('APNS_KEY_P8 ist kein Schlüssel (ganzen Inhalt der .p8-Datei einfügen, mit BEGIN- und END-Zeile).');
  }
}
if (!/^[A-Z0-9]{10}$/.test((APNS_KEY_ID ?? '').trim())) problems.push('APNS_KEY_ID fehlt oder hat nicht zehn Zeichen.');
if (!EXPO_TOKEN) problems.push('EXPO_TOKEN fehlt.');
if (problems.length) {
  for (const p of problems) console.log(`::error::${p}`);
  process.exit(1);
}

async function gql(query, variables) {
  const res = await fetch('https://api.expo.dev/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${EXPO_TOKEN}` },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.errors?.length) throw new Error(`Expo ${res.status}: ${json?.errors?.map((e) => e.message).join('; ') ?? ''}`);
  return json.data;
}

const { app } = await gql(
  `query ($name: String!, $package: String!) {
    app { byFullName(fullName: $name) {
      id
      ownerAccount { id }
      androidAppCredentials(filter: { applicationIdentifier: $package }) { id isLegacy googleServiceAccountKeyForFcmV1 { id } }
      iosAppCredentials { id appleAppIdentifier { bundleIdentifier } appleTeam { id appleTeamIdentifier } pushKey { id keyIdentifier } }
    } }
  }`,
  { name: PROJECT, package: PACKAGE },
);
const project = app.byFullName;
const accountId = project.ownerAccount.id;

const android = project.androidAppCredentials.find((c) => !c.isLegacy);
if (!android) throw new Error(`Für ${PACKAGE} gibt es bei Expo noch keine Android-Zugangsdaten (erst einmal bauen).`);
if (android.googleServiceAccountKeyForFcmV1 && FORCE !== '1') console.log('– Google: Schlüssel liegt schon bei Expo');
else {
  const created = await gql(
    `mutation ($input: GoogleServiceAccountKeyInput!, $accountId: ID!) { googleServiceAccountKey { createGoogleServiceAccountKey(googleServiceAccountKeyInput: $input, accountId: $accountId) { id } } }`,
    { input: { jsonKey: account }, accountId },
  );
  await gql(`mutation ($id: ID!, $key: ID!) { androidAppCredentials { setGoogleServiceAccountKeyForFcmV1(id: $id, googleServiceAccountKeyId: $key) { id } } }`, {
    id: android.id,
    key: created.googleServiceAccountKey.createGoogleServiceAccountKey.id,
  });
  console.log('✓ Google: Schlüssel hinterlegt');
}

const ios = project.iosAppCredentials.find((c) => c.appleAppIdentifier.bundleIdentifier === BUNDLE);
if (!ios?.appleTeam || ios.appleTeam.appleTeamIdentifier !== APPLE_TEAM_ID) throw new Error(`Für ${BUNDLE} gibt es bei Expo noch keine passenden Apple-Zugangsdaten (erst einmal bauen).`);
if (ios.pushKey && FORCE !== '1') console.log('– Apple: Schlüssel liegt schon bei Expo');
else {
  const created = await gql(
    `mutation ($input: ApplePushKeyInput!, $accountId: ID!) { applePushKey { createApplePushKey(applePushKeyInput: $input, accountId: $accountId) { id } } }`,
    { input: { keyP8: APNS_KEY_P8, keyIdentifier: APNS_KEY_ID.trim(), appleTeamId: ios.appleTeam.id }, accountId },
  );
  await gql(`mutation ($id: ID!, $key: ID!) { iosAppCredentials { setPushKey(id: $id, pushKeyId: $key) { id } } }`, { id: ios.id, key: created.applePushKey.createApplePushKey.id });
  console.log('✓ Apple: Schlüssel hinterlegt');
}
