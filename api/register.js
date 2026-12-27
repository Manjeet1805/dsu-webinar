// Vercel Serverless Function – sends the Zoom link via Resend.
// Required env vars (Vercel → Project → Settings → Environment Variables):
//   RESEND_API_KEY  – Resend API key
//   FROM_EMAIL      – verified sender, e.g. "Manjeet <training@yourdomain.com>"
//   ZOOM_LINK       – the Zoom meeting URL
// Optional:
//   REPLY_TO        – reply-to address
//   AUDIENCE_ID     – Resend audience ID to also store the contact

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function html(zoom) {
  const logo = 'https://pub-810144e9d2da4271830db39c63667a63.r2.dev/dsu-logo.png';
  return `<!doctype html><html><head><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;"><tr><td align="center" style="padding:48px 20px;">
  <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;">
    <tr><td align="center" style="padding-bottom:40px;">
      <img src="${logo}" alt="DSU" height="28" style="display:block;height:28px;width:auto;border:0;"></td></tr>
    <tr><td align="center" style="font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:#777777;padding-bottom:14px;">Free Live Training</td></tr>
    <tr><td align="center" style="font-size:32px;line-height:1.2;font-weight:300;color:#000000;padding-bottom:28px;">You're in! <i style="font-family:Georgia,'Times New Roman',serif;">See you live.</i></td></tr>
    <tr><td align="center" style="border-top:1px solid #e5e5e5;border-bottom:1px solid #e5e5e5;padding:22px 0;font-size:16px;line-height:1.7;color:#333333;">
      <span style="color:#000000;">Sunday, December 20 · 2:00 PM Eastern Time</span><br>
      <span style="color:#777777;font-size:14px;">8:00 PM German time</span></td></tr>
    <tr><td align="center" style="font-size:16px;line-height:1.6;color:#333333;padding:28px 0 24px;">Here is your Zoom link for the free live training with Manjeet:</td></tr>
    <tr><td align="center" style="padding-bottom:28px;">
      <a href="${esc(zoom)}" style="display:inline-block;background:#000000;color:#ffffff;text-decoration:none;padding:16px 38px;border-radius:999px;font-size:14px;letter-spacing:.1em;text-transform:uppercase;">Join on Zoom</a></td></tr>
    <tr><td align="center" style="font-size:12px;line-height:1.6;color:#777777;padding-bottom:36px;">Button not working? Copy this link:<br><a href="${esc(zoom)}" style="color:#000000;word-break:break-all;">${esc(zoom)}</a></td></tr>
    <tr><td align="center" style="font-size:11px;color:#999999;">© DSU Platinum</td></tr>
  </table>
</td></tr></table></body></html>`;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed' }); }

  const { RESEND_API_KEY, FROM_EMAIL, REPLY_TO, AUDIENCE_ID } = process.env;
  // Zoom link is set here on purpose (overrides the ZOOM_LINK env var)
  const ZOOM_LINK = 'https://us06web.zoom.us/j/85220533678?pwd=aodbDrtbWb8RetiaxxiIR1RYHXfseb.1';
  if (!RESEND_API_KEY || !FROM_EMAIL || !ZOOM_LINK) return res.status(500).json({ error: 'Server not configured' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  // honeypot: bots fill the hidden field – pretend success
  if (body.company) return res.status(200).json({ ok: true });

  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) return res.status(400).json({ error: 'Invalid email' });

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [email],
        ...(REPLY_TO ? { reply_to: REPLY_TO } : {}),
        subject: 'Your Zoom link – Free Live Training, Sunday 2:00 PM ET',
        html: html(ZOOM_LINK),
        text: `You're in!\n\nFree live training with Manjeet\nSunday, December 20 · 2:00 PM Eastern Time (8:00 PM German time)\n\nZoom link: ${ZOOM_LINK}\n\n© DSU Platinum`,
      }),
    });
    if (!r.ok) { console.error('Resend error', r.status, await r.text()); return res.status(502).json({ error: 'Email failed' }); }

    if (AUDIENCE_ID) { // optional: store contact for reminder emails later
      fetch(`https://api.resend.com/audiences/${AUDIENCE_ID}/contacts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, unsubscribed: false }),
      }).catch(() => {});
    }
    return res.status(200).json({ ok: true, zoom: ZOOM_LINK });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Server error' });
  }
};
