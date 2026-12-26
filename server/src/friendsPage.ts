import { cleanAnswer, cleanFriendName, FRIENDS, WISHES, type Answer, type AskOption } from '../../src/domain/friends';
import { formatInviteCode } from '../../src/domain/household';
import { PLANS } from '../../src/domain/plans';
import { OPTION_LETTERS } from '../../src/domain/polls';
import { hasOffensiveWords } from '../../src/domain/wordFilter';

import { codeAttemptBrake } from './auth';
import { answerPush, friendsEnabledFor, inviteOwner, profileOf, REPORT_REASONS, saveAnswer, saveReport, type AskRow } from './friends';
import { acceptedLang, PAGE_TEXTS, PART_TEXTS, WISH_TEXTS, type PageTexts, type TextLang } from './friendsText';
import { randomToken, sha256, type Env } from './http';
import { esc, pepperedHash } from './polls';
import { sendPush } from './push';

/**
 * Seiten ohne App und ohne Anmeldung: /f/<link> (Outfit ansehen und antworten) und /i/<code> (Einladung).
 * Kein Skript, keine fremden Quellen, ein Cookie nur für die eigene Antwort. In den App-Sprachen (Browsersprache).
 * Bilder liegen unter /f/img/<schlüssel>/<n>; der Schlüssel ist nicht zu erraten und verfällt mit der Frage.
 * tuckly.de reicht /f/* und /i/* an diesen Worker weiter (site/worker.ts).
 */

const COOKIE = 'tkf';

const HEADERS: Record<string, string> = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
};

const STYLE = `
@font-face{font-family:"DM Serif Display";src:url(/fonts/DMSerifDisplay-Regular.ttf) format("truetype");font-display:swap}
:root{--bg:#F6F5F2;--card:#fff;--soft:#F1EFEA;--text:#141414;--muted:#6B6A66;--border:#DDDAD3;--love:#B4473F;--lovebg:#F8E6E2;--ok:#2F6B4A;--okbg:#E5EEE6;--tone:#F4EDDF}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%}
body{background:var(--card);color:var(--text);font:16px/1.45 system-ui,-apple-system,"Segoe UI","Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}
main{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;max-width:480px;margin:0 auto;padding:max(20px,env(safe-area-inset-top)) 20px max(24px,env(safe-area-inset-bottom))}
h1,h2{font-family:"DM Serif Display","Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:400;line-height:1.18;letter-spacing:-.01em;overflow-wrap:anywhere}
h1{font-size:28px}h2{font-size:22px}
.who{display:flex;align-items:center;gap:12px;margin-bottom:18px}
.who b{display:block;font-weight:600}.who span span{color:var(--muted);font-size:14px}
.av{width:44px;height:44px;border-radius:50%;background:#F1E2D7;color:#7C4D3A;display:flex;align-items:center;justify-content:center;font:20px/1 "DM Serif Display",Palatino,Georgia,serif;flex:none}
.av.big{width:84px;height:84px;font-size:38px;margin:0 auto 22px}
.look{position:relative;background:var(--tone);border-radius:18px;margin:16px 0;overflow:hidden}
.look>div{position:relative;margin:0 auto}
.look img{position:absolute;object-fit:contain}
.look.fill img{object-fit:fill}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px}
label{cursor:pointer;display:block;-webkit-tap-highlight-color:transparent}
input[type=radio]{position:absolute;opacity:0;width:1px;height:1px}
.opt span{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:76px;border-radius:16px;background:var(--soft);font-weight:600;font-size:15px;border:2px solid transparent;text-align:center;padding:8px}
.opt svg{width:26px;height:26px}
.opt input:checked+span{border-color:var(--text)}
.opt.love svg{color:var(--love)}
.opt.love input:checked+span{background:var(--lovebg);color:var(--love);border-color:var(--love)}
.pick .look{margin:0}.pick .cap{display:flex;align-items:center;justify-content:center;min-height:40px;font-weight:600}
.pick input:checked~.look{box-shadow:0 0 0 2px var(--text)}
input:focus-visible+span,input:focus-visible~.look,a:focus-visible,button:focus-visible{outline:2px solid var(--text);outline-offset:3px}
.txt{width:100%;min-height:50px;border-radius:999px;border:0;background:var(--soft);padding:0 20px;font:inherit;color:inherit;margin-bottom:12px}
.btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:54px;border-radius:999px;border:0;background:var(--text);color:#fff;font:600 16px/1.2 system-ui,-apple-system,sans-serif;text-decoration:none;cursor:pointer;padding:10px 20px;text-align:center}
form:invalid .btn{background:#CFCCC4}
.btn.out{background:transparent;color:var(--text);border:1px solid var(--border)}
.link{display:flex;align-items:center;justify-content:center;min-height:48px;width:100%;background:none;border:0;font:600 16px/1.2 system-ui,-apple-system,sans-serif;color:var(--text);text-decoration:none;cursor:pointer}
.small{color:var(--muted);font-size:14px;text-align:center;margin-top:14px}
.lead{color:var(--muted);margin-top:8px}
.ok{display:flex;gap:10px;align-items:center;background:var(--okbg);color:var(--ok);border-radius:14px;padding:14px 16px;font-weight:600;margin-bottom:28px}
.err{background:#F8EFE0;color:#7A5520;border-radius:14px;padding:12px 16px;margin-bottom:14px;font-size:15px}
.parts{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0}
.parts .box{position:relative;aspect-ratio:9/10;background:var(--tone);border-radius:12px;border:2px solid transparent}
.parts img{position:absolute;inset:9%;width:82%;height:82%;object-fit:contain}
.parts input:checked~.box{border-color:var(--text)}
.parts .n{display:block;text-align:center;font-size:14px;margin-top:5px}
.parts input:checked~.n{font-weight:600}
.kick{font:600 12px/1.3 system-ui,-apple-system,sans-serif;letter-spacing:.1em;text-transform:uppercase;margin:6px 0 10px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:24px}
.chips span{display:flex;align-items:center;min-height:44px;border-radius:999px;background:var(--soft);padding:0 16px;font-weight:600;font-size:14px}
.chips input:checked+span{background:var(--text);color:#fff}
.rows{display:grid;gap:8px;margin:20px 0}
.rows span{display:flex;align-items:center;min-height:52px;border-radius:14px;background:var(--soft);padding:0 16px;border:2px solid transparent}
.rows input:checked+span{border-color:var(--text);font-weight:600}
.center{text-align:center;padding-top:9vh}
.heart{width:92px;height:92px;color:var(--love);margin:0 auto 24px;display:block}
.card{background:var(--bg);border-radius:20px;padding:22px;text-align:left;margin-top:36px}
.card .btn{margin-top:18px;background:var(--card)}
.code{font:600 26px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.12em;margin-top:14px;text-align:center}
footer{margin-top:auto;padding-top:26px;text-align:center;font-size:13px;color:var(--muted)}
footer a{color:var(--muted);display:inline-block;padding:12px 6px}
`;

const HEART = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-8.5-5.2-8.5-11.4A4.9 4.9 0 0 1 12 6.4a4.9 4.9 0 0 1 8.5 3.2C20.5 15.8 12 21 12 21z"/></svg>';
const BULB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M8.500 14.500C7 13.300 6 11.700 6 9.700a6 6 0 0 1 12 0c0 2-1 3.600-2.500 4.800-.500.400-.700.900-.700 1.500H9.200c0-.600-.200-1.100-.700-1.500z"/></svg>';

const fill = (text: string, values: Record<string, string | number>) => esc(text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m)));

function page(env: Env, lang: TextLang, opts: { title: string; body: string; status?: number; head?: string; footer?: string; headers?: Record<string, string> }): Response {
  const x = PAGE_TEXTS[lang];
  const html = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<title>${esc(opts.title)}</title>${opts.head ?? ''}<style>${STYLE}</style></head>
<body><main>${opts.body}
<footer>${opts.footer ?? ''}<a href="${esc(env.LEGAL_PRIVACY_URL ?? '')}">${esc(x.privacy)}</a> <a href="${esc(env.LEGAL_IMPRINT_URL ?? '')}">${esc(x.imprint)}</a></footer></main></body></html>`;
  return new Response(html, { status: opts.status ?? 200, headers: { ...HEADERS, ...(opts.headers ?? {}) } });
}

const appLink = (env: Env) => esc(env.APP_URL || 'https://tuckly.de');

function messagePage(env: Env, lang: TextLang, status: number, title: string, text: string): Response {
  const x = PAGE_TEXTS[lang];
  return page(env, lang, { status, title, body: `<div class="center"><h1>${esc(title)}</h1><p class="lead">${esc(text)}</p><p style="margin-top:28px"><a class="btn out" href="${appLink(env)}">${esc(x.promoButton)}</a></p></div>` });
}

const gonePage = (env: Env, lang: TextLang) => messagePage(env, lang, 410, PAGE_TEXTS[lang].goneTitle, PAGE_TEXTS[lang].goneText);

interface PublicAsk {
  row: AskRow;
  options: AskOption[];
  name: string;
}

async function publicAsk(env: Env, linkId: string): Promise<PublicAsk | null> {
  const row = await env.DB.prepare('SELECT * FROM asks WHERE link_id = ? AND expires_at > ? AND held != 1').bind(linkId, Date.now()).first<AskRow>();
  if (!row || !friendsEnabledFor(env, row.user_id)) return null;
  const profile = await profileOf(env, row.user_id);
  return profile && !profile.banned ? { row, options: JSON.parse(row.options) as AskOption[], name: profile.name } : null;
}

/** Fläche mit den Bildern eines Outfits. */
function look(ask: AskRow, option: AskOption, alt: string, maxHeight: number): string {
  const imgs = option.slots.map((s) => `<img src="/f/img/${ask.image_key}/${s.img}" alt="" style="left:${s.left}%;top:${s.top}%;width:${s.width}%;height:${s.height}%">`).join('');
  return `<div class="look${ask.view === 'collage' ? '' : ' fill'}" role="img" aria-label="${esc(alt)}"><div style="aspect-ratio:${ask.aspect};max-width:${Math.round(maxHeight * ask.aspect)}px">${imgs}</div></div>`;
}

const altOf = (option: AskOption, lang: TextLang) => option.parts.map((p) => PART_TEXTS[lang][p.category]).join(', ');

const cookieOf = (request: Request): string | null => (request.headers.get('cookie') ?? '').match(/(?:^|;\s*)tkf=([\w-]{16,64})/)?.[1] ?? null;
const voterOf = (askId: string, cookie: string) => sha256(`ask:${askId}:${cookie}`);

async function myAnswer(env: Env, request: Request, askId: string): Promise<{ answer: Answer; name: string | null } | null> {
  const cookie = cookieOf(request);
  if (!cookie) return null;
  const row = await env.DB.prepare('SELECT answer, name FROM ask_answers WHERE ask_id = ? AND voter = ?').bind(askId, await voterOf(askId, cookie)).first<{ answer: string; name: string | null }>();
  return row ? { answer: JSON.parse(row.answer) as Answer, name: row.name } : null;
}

const askFooter = (x: PageTexts, linkId: string) => `<div>${esc(x.cookie)}</div><a href="/f/${linkId}/report">${esc(x.report)}</a> `;

/** GET /f/<link> – Frage, nach „Lieber anders“ der Tipp, sonst Danke. */
async function askPage(request: Request, env: Env, linkId: string): Promise<Response> {
  const lang = acceptedLang(request);
  const x = PAGE_TEXTS[lang];
  const found = await publicAsk(env, linkId);
  if (!found) return gonePage(env, lang);
  const { row, options, name } = found;
  const url = new URL(request.url);
  const mine = await myAnswer(env, request, row.id);
  const step = url.searchParams.get('s');
  const footer = askFooter(x, linkId);
  const error = url.searchParams.get('e');
  const notice = error === 'limit' || error === 'words' ? `<p class="err" role="alert">${esc(x[error])}</p>` : '';

  if (mine && step === 'tip' && mine.answer.kind === 'change') {
    const parts = options[0].parts
      .map((p, i) => {
        const slot = options[0].slots.find((s) => s.part === i);
        return slot || row.view !== 'collage'
          ? `<label><input type="radio" name="part" value="${i}"${mine.answer.kind === 'change' && mine.answer.part === i ? ' checked' : ''}><span class="box" style="display:${slot ? 'block' : 'none'}">${slot ? `<img src="/f/img/${row.image_key}/${slot.img}" alt="">` : ''}</span><span class="n">${esc(PART_TEXTS[lang][p.category])}</span></label>`
          : '';
      })
      .join('');
    const wishes = WISHES.map((w) => `<label><input type="radio" name="wish" value="${w}"${mine.answer.kind === 'change' && mine.answer.wish === w ? ' checked' : ''}><span>${esc(WISH_TEXTS[lang][w])}</span></label>`).join('');
    return page(env, lang, {
      title: x.tipTitle,
      footer,
      body: `<p class="ok" role="status">✓ ${fill(x.sentChange, { name })}</p><h1>${esc(x.tipTitle)}</h1><p class="lead">${esc(x.tipText)}</p>
<form method="post" action="/f/${linkId}"><input type="hidden" name="kind" value="change"><input type="hidden" name="tip" value="1"><div class="parts">${parts}</div><p class="kick">${esc(x.how)}</p><div class="chips">${wishes}</div><button class="btn" type="submit">${esc(x.tipSend)}</button></form><a class="link" href="/f/${linkId}">${esc(x.tipSkip)}</a>`,
    });
  }

  if (mine && step !== 'edit') {
    return page(env, lang, {
      title: x.thanks.replace('{name}', () => name),
      footer,
      body: `<div class="center">${mine.answer.kind === 'change' ? '' : HEART.replace('<svg', '<svg class="heart"')}<h1>${fill(x.thanks, { name })}</h1><a class="link" href="/f/${linkId}?s=edit">${esc(x.edit)}</a>
<div class="card"><h2>${esc(x.promoTitle)}</h2><p class="lead">${fill(x.promoText, { n: PLANS.free.limits.maxItems })}</p><a class="btn out" href="${appLink(env)}">${esc(x.promoButton)}</a></div></div>`,
    });
  }

  const left = (row.expires_at - Date.now()) / 86_400_000;
  const days = left >= 1 ? Math.round(left) : 0;
  const checked = mine?.answer ?? null;
  const choice =
    options.length > 1
      ? `<div class="two">${options
          .map(
            (o, i) =>
              `<label class="pick"><input type="radio" name="option" value="${i}" required${mine?.answer.kind === 'pick' && mine.answer.option === i ? ' checked' : ''}>${look(row, o, altOf(o, lang), 300)}<span class="cap">${OPTION_LETTERS[i]}</span></label>`,
          )
          .join('')}</div><input type="hidden" name="kind" value="pick">`
      : `${look(row, options[0], altOf(options[0], lang), 340)}<div class="two"><label class="opt love"><input type="radio" name="kind" value="heart" required${checked?.kind === 'heart' ? ' checked' : ''}><span>${HEART}${esc(x.like)}</span></label><label class="opt"><input type="radio" name="kind" value="change"${checked?.kind === 'change' ? ' checked' : ''}><span>${BULB}${esc(x.change)}</span></label></div>`;
  const title = x.asks.replace('{name}', () => name);
  return page(env, lang, {
    title,
    footer,
    head: `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(row.question)}">`,
    body: `<div class="who"><span class="av" aria-hidden="true">${esc([...name][0]?.toUpperCase() ?? '')}</span><span><b>${esc(title)}</b><span>${days > 1 ? fill(x.left, { n: days }) : esc(x.leftLast)}</span></span></div>
<h1>${esc(row.question)}</h1>${notice}<form method="post" action="/f/${linkId}">${choice}<input class="txt" type="text" name="name" maxlength="${FRIENDS.nameMax}" autocomplete="given-name" placeholder="${esc(x.name)}" aria-label="${esc(x.name)}" value="${esc(mine?.name ?? '')}"><button class="btn" type="submit">${fill(x.send, { name })}</button></form><p class="small">${fill(x.private, { name })}</p>`,
  });
}

const redirect = (to: string, headers: Record<string, string> = {}) => new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...headers } });

/** Antworten aus einem Netz je Stunde begrenzen (gehashte IP). */
async function brake(request: Request, env: Env, what: string): Promise<boolean> {
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip) return true;
  const hour = new Date().toISOString().slice(0, 13);
  const row = await env.DB.prepare('INSERT INTO signups (ip_hash, day, count) VALUES (?1, ?2, 1) ON CONFLICT (ip_hash, day) DO UPDATE SET count = count + 1 RETURNING count')
    .bind(await pepperedHash(env, `${what}:${hour}:${ip}`), `${what}:${hour}`)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= FRIENDS.linkAnswersPerIpHour;
}

const field = (form: FormData, key: string): string => {
  const v = form.get(key);
  return typeof v === 'string' ? v : '';
};
const int = (v: string): number | undefined => (/^\d{1,2}$/.test(v) ? Number(v) : undefined);

/** POST /f/<link> – Antwort oder Tipp aus dem Formular. */
async function postAnswer(request: Request, env: Env, ctx: ExecutionContext, linkId: string): Promise<Response> {
  const lang = acceptedLang(request);
  const found = await publicAsk(env, linkId);
  if (!found) return gonePage(env, lang);
  const { row, options } = found;
  if (Number(request.headers.get('content-length') ?? 0) > 4000) return gonePage(env, lang);
  const form = await request.formData();
  const answer = cleanAnswer({ kind: field(form, 'kind'), option: int(field(form, 'option')), part: int(field(form, 'part')), wish: field(form, 'wish') }, options);
  if (!answer) return redirect(`/f/${linkId}`);
  const known = cookieOf(request);
  const cookie = known ?? randomToken('', 18);
  const voter = await voterOf(row.id, cookie);
  const before = known ? await env.DB.prepare('SELECT name FROM ask_answers WHERE ask_id = ? AND voter = ?').bind(row.id, voter).first<{ name: string | null }>() : null;
  const tip = field(form, 'tip') === '1';
  const name = tip ? (before?.name ?? null) : cleanFriendName(field(form, 'name'));
  if (name && hasOffensiveWords(name)) return redirect(`/f/${linkId}?s=edit&e=words`);
  const ipHash = await pepperedHash(env, `askip:${row.id}:${request.headers.get('cf-connecting-ip') ?? 'local'}`);
  if (!before) {
    const used = await env.DB.prepare('SELECT SUM(CASE WHEN ip_hash = ?2 THEN 1 ELSE 0 END) AS here, COUNT(*) AS total FROM ask_answers WHERE ask_id = ?1 AND user_id IS NULL').bind(row.id, ipHash).first<{ here: number | null; total: number }>();
    if ((used?.here ?? 0) >= FRIENDS.linkAnswersPerIp || (used?.total ?? 0) >= FRIENDS.linkAnswersMax) return redirect(`/f/${linkId}?e=limit`);
  }
  if (!(await brake(request, env, 'askanswer'))) return redirect(`/f/${linkId}?e=limit`);
  const { first } = await saveAnswer(env, row.id, { voter, userId: null, name, ipHash, answer });
  if (first) ctx.waitUntil(sendPush(env, answerPush(row, name)));
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return redirect(`/f/${linkId}${answer.kind === 'change' && !tip ? '?s=tip' : ''}`, { 'set-cookie': `${COOKIE}=${cookie}; Path=/f/; Max-Age=${(FRIENDS.ttlDays + 1) * 86_400}; HttpOnly; SameSite=Lax${secure}` });
}

async function reportPage(request: Request, env: Env, linkId: string): Promise<Response> {
  const lang = acceptedLang(request);
  const x = PAGE_TEXTS[lang];
  const found = await publicAsk(env, linkId);
  if (!found) return gonePage(env, lang);
  if (request.method === 'POST') {
    const form = await request.formData();
    if (await brake(request, env, 'askreport')) {
      const reporter = `ip:${(await pepperedHash(env, `askip:${found.row.id}:${request.headers.get('cf-connecting-ip') ?? 'local'}`)).slice(0, 32)}`;
      await saveReport(env, found.row, { reporter, reason: field(form, 'reason') });
    }
    return messagePage(env, lang, 200, x.reported, '');
  }
  const labels = { inappropriate: x.rInappropriate, person: x.rPerson, insult: x.rInsult, other: x.rOther };
  return page(env, lang, {
    title: x.report,
    body: `<h1>${esc(x.reportTitle)}</h1><p class="lead">${fill(x.reportText, { name: found.name })}</p><form method="post" action="/f/${linkId}/report"><div class="rows">${REPORT_REASONS.map((r, i) => `<label><input type="radio" name="reason" value="${r}"${i === 0 ? ' checked' : ''}><span>${esc(labels[r])}</span></label>`).join('')}</div><button class="btn" type="submit">${esc(x.reportSend)}</button></form><a class="link" href="/f/${linkId}">${esc(x.back)}</a>`,
  });
}

async function askImage(env: Env, key: string, n: number): Promise<Response> {
  const row = await env.DB.prepare('SELECT id, user_id, image_count FROM asks WHERE image_key = ? AND expires_at > ?').bind(key, Date.now()).first<AskRow>();
  const object = row && n < row.image_count ? await env.BACKUP.get(`${row.user_id}/asks/${row.id}/${n}`) : null;
  if (!object) return new Response('Nicht gefunden', { status: 404 });
  return new Response(object.body, {
    headers: {
      'content-type': object.httpMetadata?.contentType ?? 'image/png',
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'access-control-allow-origin': '*',
      'cross-origin-resource-policy': 'cross-origin',
    },
  });
}

/** GET /i/<code> – Einladung: App öffnen oder Code zum Eintippen. */
async function invitePage(request: Request, env: Env, code: string): Promise<Response> {
  const lang = acceptedLang(request);
  const x = PAGE_TEXTS[lang];
  await codeAttemptBrake(request, env);
  const owner = await inviteOwner(env, code);
  if (!owner) return messagePage(env, lang, 410, x.inviteGone, x.inviteGoneText);
  const title = x.inviteTitle.replace('{name}', () => owner.name);
  return page(env, lang, {
    title,
    head: `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(x.inviteText)}">`,
    body: `<div class="center"><span class="av big" aria-hidden="true">${esc([...owner.name][0]?.toUpperCase() ?? '')}</span><h1>${esc(title)}</h1><p class="lead">${esc(x.inviteText)}</p><p style="margin-top:28px"><a class="btn" href="kleiderschrank://friends/join?code=${encodeURIComponent(code)}">${esc(x.inviteOpen)}</a></p>
<div class="card"><p>${esc(x.inviteCode)}</p><p class="code">${esc(formatInviteCode(code))}</p><a class="btn out" href="${appLink(env)}">${esc(x.promoButton)}</a></div></div>`,
  });
}

/** Öffentliche Wege /f/… und /i/… (ohne Anmeldung). */
export function friendsPublicRoute(request: Request, env: Env, ctx: ExecutionContext, path: string, method: string): Promise<Response> | null {
  const read = method === 'GET' || method === 'HEAD';
  const img = path.match(/^\/f\/img\/([\w-]{16,40})\/(\d{1,2})$/);
  if (img && read) return askImage(env, img[1], Number(img[2]));
  const invite = path.match(/^\/i\/([\w-]{4,16})\/?$/);
  if (invite && read) return invitePage(request, env, invite[1]);
  const ask = path.match(/^\/f\/([\w-]{8,24})(\/report)?\/?$/);
  if (!ask) return null;
  if (ask[2] && (read || method === 'POST')) return reportPage(request, env, ask[1]);
  if (!ask[2] && read) return askPage(request, env, ask[1]);
  if (!ask[2] && method === 'POST') return postAnswer(request, env, ctx, ask[1]);
  return null;
}
