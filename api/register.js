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
  return `<!doctype html><html><head><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"></head>
<body style="margin:0;padding:0;background:#000000;font-family:Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000000;"><tr><td align="center" style="padding:48px 20px;">
  <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;width:100%;">
    <tr><td align="center" style="padding-bottom:40px;">
      <img src="${logo}" alt="DSU" height="28" style="display:block;height:28px;width:auto;border:0;"></td></tr>
    <tr><td align="center" style="font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:#8c8c8c;padding-bottom:14px;">Free Live Training</td></tr>
    <tr><td align="center" style="font-size:32px;line-height:1.2;font-weight:300;color:#ffffff;padding-bottom:28px;">You're in! <i style="font-family:Georgia,'Times New Roman',serif;">See you live.</i></td></tr>
    <tr><td align="center" style="border-top:1px solid #2a2a2a;border-bottom:1px solid #2a2a2a;padding:22px 0;font-size:16px;line-height:1.7;color:#cccccc;">
      <span style="color:#ffffff;">Sunday, December 20 · 2:00 PM Eastern Time</span><br>
      <span style="color:#8c8c8c;font-size:14px;">8:00 PM German time</span></td></tr>
    <tr><td align="center" style="font-size:16px;line-height:1.6;color:#cccccc;padding:28px 0 24px;">Here is your Zoom link for the free live training with Manjeet:</td></tr>
    <tr><td align="center" style="padding-bottom:28px;">
      <a href="${esc(zoom)}" style="display:inline-block;background:#ffffff;color:#000000;text-decoration:none;padding:16px 38px;border-radius:999px;font-size:14px;letter-spacing:.1em;text-transform:uppercase;">Join on Zoom</a></td></tr>
    <tr><td align="center" style="font-size:12px;line-height:1.6;color:#6e6e6e;padding-bottom:36px;">Button not working? Copy this link:<br><a href="${esc(zoom)}" style="color:#9a9a9a;word-break:break-all;">${esc(zoom)}</a></td></tr>
    <tr><td align="center" style="font-size:11px;color:#555555;">© DSU Platinum</td></tr>
  </table>
</td></tr></table></body></html>`;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed' }); }

  const { RESEND_API_KEY, FROM_EMAIL, ZOOM_LINK, REPLY_TO, AUDIENCE_ID } = process.env;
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
