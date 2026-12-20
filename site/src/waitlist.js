// Warteliste: sendet E-Mail + Einwilligung an /api/waitlist (site/worker.ts)
document.querySelectorAll('[data-waitlist]').forEach((form) => {
  const msg = form.querySelector('.wl-msg');
  const btn = form.querySelector('button');
  const say = (text, kind) => { msg.textContent = text; msg.className = 'wl-msg ' + (kind || ''); };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return say('Bitte gib eine gültige E-Mail-Adresse ein.', 'err');
    if (!form.consent.checked) return say('Bitte bestätige kurz, dass wir dir schreiben dürfen.', 'err');
    btn.disabled = true;
    say('Einen Moment …');
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, consent: true, website: form.website.value, source: form.closest('section')?.className || '' }),
      });
      if (res.status === 429) say('Zu viele Versuche. Bitte probier es später noch einmal.', 'err');
      else if (!res.ok) say('Das hat nicht geklappt. Bitte versuch es noch einmal.', 'err');
      else { window.tucklyTrack?.('generate_lead', { form: form.closest('section')?.className || '' }); say('Fast geschafft: Wir haben dir eine E-Mail geschickt. Bitte bestätige darin deine Adresse.', 'ok'); form.reset(); }
    } catch {
      say('Keine Verbindung. Bitte versuch es noch einmal.', 'err');
    } finally {
      btn.disabled = false;
    }
  });
});
