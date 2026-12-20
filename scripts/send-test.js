// Sends emails/invite.html as a test mail to one address.
// Usage (from project root, Node 18+):
//   RESEND_API_KEY=re_xxx FROM_EMAIL="Manjeet <training@yourdomain.com>" node scripts/send-test.js you@example.com
const fs = require('fs');
const path = require('path');

const to = process.argv[2];
const { RESEND_API_KEY, FROM_EMAIL } = process.env;
if (!to || !RESEND_API_KEY || !FROM_EMAIL) {
  console.error('Usage: RESEND_API_KEY=... FROM_EMAIL="Name <mail@domain>" node scripts/send-test.js you@example.com');
  process.exit(1);
}

const html = fs
  .readFileSync(path.join(__dirname, '..', 'emails', process.argv[3] || 'invite.html'), 'utf8')
  .replace('{{{RESEND_UNSUBSCRIBE_URL}}}', '#'); // placeholder only exists in real Broadcasts

fetch('https://api.resend.com/emails', {
  method: 'POST',
  headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    from: FROM_EMAIL,
    to: [to],
    subject: '[TEST] Free live training this Sunday – build your AI e-commerce business',
    html,
  }),
})
  .then(async (r) => console.log(r.status, await r.text()))
  .catch((e) => { console.error(e); process.exit(1); });
