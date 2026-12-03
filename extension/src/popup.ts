import { clearToken, errorMessage, loadSettings, saveSettings } from './config';

/** Kopplung mit dem Kleiderschrank-Konto: Code aus der App eingeben. */

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function render(): Promise<void> {
  const { apiUrl, token } = await loadSettings();
  $('paired').hidden = !token;
  $('unpaired').hidden = !!token;
  $<HTMLInputElement>('api').value = apiUrl;
  $('advanced').toggleAttribute('open', !apiUrl);
  const { lastSent } = (await chrome.storage.local.get('lastSent')) as { lastSent?: { name: string; at: number } };
  $('last').textContent = lastSent ? `Zuletzt gesendet: ${lastSent.name} (${new Date(lastSent.at).toLocaleString('de-DE')})` : '';
}

function status(text: string, error = false): void {
  const el = $('status');
  el.textContent = text;
  el.className = error ? 'status error' : 'status';
}

$('pair').addEventListener('click', async () => {
  const code = $<HTMLInputElement>('code').value.trim();
  const apiUrl = $<HTMLInputElement>('api').value.trim().replace(/\/+$/, '');
  if (!apiUrl.startsWith('https://') && !apiUrl.startsWith('http://localhost')) return status('Bitte die Server-Adresse angeben (https://…).', true);
  if (code.replace(/[^a-z0-9]/gi, '').length !== 8) return status('Der Code hat 8 Zeichen, z. B. K7QF-2M9X.', true);
  status('Kopple …');
  try {
    const res = await fetch(`${apiUrl}/v1/extension/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
    if (!res.ok) return status(await errorMessage(res), true);
    const { token } = (await res.json()) as { token: string };
    await saveSettings({ apiUrl, token });
    status('Gekoppelt. Rechtsklick auf ein Produktbild → „An Kleiderschrank-Anprobe senden“.');
    await render();
  } catch {
    status('Keine Verbindung zum Server.', true);
  }
});

$('unpair').addEventListener('click', async () => {
  await clearToken();
  status('Entkoppelt.');
  await render();
});

void render();
