// Vercel Serverless Function – registration for the live workshop.
// 1) stores the lead in Supabase (EU region)  2) sends the Zoom link via Resend  3) adds the contact to the Resend audience
//
// Env vars (Vercel → Project → Settings → Environment Variables):
//   RESEND_API_KEY              – Resend API key
//   FROM_EMAIL                  – verified sender, e.g. "Manjeet <training@yourdomain.com>"
//   SUPABASE_URL                – https://xxxx.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY   – service role key (server only, NEVER in the browser)
// Optional:
//   REPLY_TO                    – reply-to address
//   AUDIENCE_ID                 – Resend audience ID (contacts for reminder broadcasts)
//   WEBINAR_WHEN                – text for the mail, e.g. "Sunday, January 3 · 2:00 PM Eastern Time"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONSENT_VERSION = 'v2-2026-12'; // bump when the consent wording on the page changes

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function html(zoom, name, when) {
  const logo = 'https://pub-810144e9d2da4271830db39c63667a63.r2.dev/dsu-logo.png';
  return `<!doctype html><html><head><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;"><tr><td align="center" style="padding:48px 20px;">
  <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;">
    <tr><td align="center" style="padding-bottom:40px;">
      <img src="${logo}" alt="DSU" height="28" style="display:block;height:28px;width:auto;border:0;"></td></tr>
    <tr><td align="center" style="font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:#777777;padding-bottom:14px;">Free Live Workshop</td></tr>
    <tr><td align="center" style="font-size:32px;line-height:1.2;font-weight:300;color:#000000;padding-bottom:28px;">You're in${name ? ', ' + esc(name) : ''}! <i style="font-family:Georgia,'Times New Roman',serif;">See you live.</i></td></tr>
    <tr><td align="center" style="border-top:1px solid #e5e5e5;border-bottom:1px solid #e5e5e5;padding:22px 0;font-size:16px;line-height:1.7;color:#333333;">
      <span style="color:#000000;">${esc(when)}</span></td></tr>
    <tr><td align="center" style="font-size:16px;line-height:1.6;color:#333333;padding:28px 0 24px;">Here is your Zoom link for the free live workshop with Manjeet:</td></tr>
    <tr><td align="center" style="padding-bottom:28px;">
      <a href="${esc(zoom)}" style="display:inline-block;background:#000000;color:#ffffff;text-decoration:none;padding:16px 38px;border-radius:999px;font-size:14px;letter-spacing:.1em;text-transform:uppercase;">Join on Zoom</a></td></tr>
    <tr><td align="center" style="font-size:12px;line-height:1.6;color:#777777;padding-bottom:36px;">Button not working? Copy this link:<br><a href="${esc(zoom)}" style="color:#000000;word-break:break-all;">${esc(zoom)}</a></td></tr>
    <tr><td align="center" style="font-size:11px;color:#999999;">© SWISS MEDIA FZCO · DSU Platinum</td></tr>
  </table>
</td></tr></table></body></html>`;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed' }); }

  const { RESEND_API_KEY, FROM_EMAIL, REPLY_TO, AUDIENCE_ID, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  const WHEN = process.env.WEBINAR_WHEN || 'Sunday, January 3 · 2:00 PM Eastern Time';
  // Zoom link is set here on purpose
  const ZOOM_LINK = 'https://zoom.us/j/97883493645?pwd=N6RpMmPKzg3TKKdUQUQ4L4m6r1761O.1';
  if (!RESEND_API_KEY || !FROM_EMAIL) return res.status(500).json({ error: 'Server not configured' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  // honeypot: bots fill the hidden field – pretend success
  if (body.company) return res.status(200).json({ ok: true });

  const email = String(body.email || '').trim().toLowerCase();
  const firstName = String(body.first_name || '').trim().slice(0, 60);
  const phoneRaw = String(body.phone || '').trim();
  const phone = phoneRaw.replace(/[^\d+]/g, '');
  const digits = phone.replace(/\D/g, '');

  if (!EMAIL_RE.test(email) || email.length > 254) return res.status(400).json({ error: 'Invalid email' });
  if (firstName.length < 2) return res.status(400).json({ error: 'Invalid name' });
  if (digits.length < 7 || digits.length > 15) return res.status(400).json({ error: 'Invalid phone' });

  const marketing = body.marketing === true;
  const utm = (body.utm && typeof body.utm === 'object') ? body.utm : {};

  // 1) save lead (don't block the confirmation mail if the DB has a problem – but log it loudly)
  let saved = false;
  if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/registrations?on_conflict=email`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          // legacy JWT keys (eyJ…) go into Authorization too; new sb_secret_… keys are not JWTs and use only "apikey"
          ...(SUPABASE_SERVICE_ROLE_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` } : {}),
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          email,
          first_name: firstName,
          phone,
          consent_marketing: marketing,
          consent_marketing_at: marketing ? new Date().toISOString() : null,
          consent_version: CONSENT_VERSION,
          utm,
          page: String(body.page || '').slice(0, 200),
        }),
      });
      saved = r.ok;
      if (!r.ok) console.error('SUPABASE INSERT FAILED', r.status, await r.text());
    } catch (e) { console.error('SUPABASE ERROR', e); }
  } else {
    console.error('SUPABASE NOT CONFIGURED – lead not stored:', email);
  }

  try {
    // 2) confirmation mail with Zoom link
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [email],
        ...(REPLY_TO ? { reply_to: REPLY_TO } : {}),
        subject: 'Your Zoom link – Free Live Workshop with Manjeet',
        html: html(ZOOM_LINK, firstName, WHEN),
        text: `You're in${firstName ? ', ' + firstName : ''}!\n\nFree live workshop with Manjeet\n${WHEN}\n\nZoom link: ${ZOOM_LINK}\n\n© SWISS MEDIA FZCO · DSU Platinum`,
      }),
    });
    if (!r.ok) { console.error('Resend error', r.status, await r.text()); return res.status(502).json({ error: 'Email failed' }); }

    // 3) Resend audience (only people who gave marketing consent should receive broadcasts – see note in README)
    if (AUDIENCE_ID) {
      await fetch(`https://api.resend.com/audiences/${AUDIENCE_ID}/contacts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, first_name: firstName, unsubscribed: false }),
      }).catch(() => {});
    }
    return res.status(200).json({ ok: true, zoom: ZOOM_LINK, saved });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Server error' });
  }
};
