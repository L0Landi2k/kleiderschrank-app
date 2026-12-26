import { isStoreChannel, isStorePlatform, type StoreReleases } from '../../src/domain/storeRelease';

import { HttpError, json, readJson, requireAdmin, type Env } from './http';

/**
 * Welche Store-Fassung ist wirklich zu haben? Der Workflow „Store: Stand abgleichen“ fragt Google Play und App Store Connect
 * und meldet den Stand hierher; `/v1/me` gibt ihn an die App weiter (Hinweis „Neue Version verfügbar“).
 */
export async function storeReleases(env: Env): Promise<StoreReleases> {
  const out: StoreReleases = {};
  try {
    const { results } = await env.DB.prepare('SELECT platform, channel, build, version FROM store_releases').all<{ platform: string; channel: string; build: number; version: string }>();
    for (const r of results) {
      if (isStorePlatform(r.platform) && isStoreChannel(r.channel)) out[r.platform] = { ...out[r.platform], [r.channel]: { build: r.build, version: r.version } };
    }
  } catch (e) {
    // Der Hinweis ist Beiwerk: Der Kontostand kommt auch ohne ihn.
    console.error('store_releases', e);
  }
  return out;
}

/** GET /v1/admin/store-releases – Stand · POST {platform, channel, build, version} – melden (`build: null` = keine Fassung mehr). */
export async function adminStoreReleases(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  if (request.method === 'POST') {
    const { body } = await readJson<{ platform?: unknown; channel?: unknown; build?: unknown; version?: unknown }>(request, 2000);
    const { platform, channel, build, version } = body;
    if (!isStorePlatform(platform) || !isStoreChannel(channel)) throw new HttpError(400, 'invalid_request_error', 'platform und channel nötig.');
    if (build === null) {
      await env.DB.prepare('DELETE FROM store_releases WHERE platform = ? AND channel = ?').bind(platform, channel).run();
    } else {
      if (!Number.isInteger(build) || (build as number) < 1 || typeof version !== 'string' || !/^[\w.-]{1,20}$/.test(version)) {
        throw new HttpError(400, 'invalid_request_error', 'build und version nötig.');
      }
      await env.DB.prepare(
        'INSERT INTO store_releases (platform, channel, build, version, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (platform, channel) DO UPDATE SET build = excluded.build, version = excluded.version, updated_at = excluded.updated_at',
      )
        .bind(platform, channel, build as number, version, Date.now())
        .run();
    }
  }
  return json(200, { releases: await storeReleases(env) });
}
