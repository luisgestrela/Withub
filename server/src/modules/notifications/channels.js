import webpush from "web-push";
import { config } from "../../core/config.js";

// E-mail pela API HTTP do Resend (um POST; dispensa o SDK).
export function createEmailSender({ apiKey = config.resendApiKey, from = config.emailFrom, fetchImpl = fetch } = {}) {
  return {
    enabled: Boolean(apiKey),
    async send({ to, subject, html, text, attachments = [] }) {
      if (!apiKey) return { skipped: true };
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from, to: [to], subject, html, text,
          attachments: attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString("base64"), content_type: a.contentType })),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Resend respondeu ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return res.json();
    },
  };
}

// Web push com VAPID. Inscrições expiradas (404/410) são devolvidas para remoção.
export function createPushSender({ publicKey = config.vapidPublicKey, privateKey = config.vapidPrivateKey, subject = config.publicAppUrl, client = webpush } = {}) {
  const enabled = Boolean(publicKey && privateKey);
  if (enabled) client.setVapidDetails(subject.startsWith("http") ? subject : `mailto:${subject}`, publicKey, privateKey);
  return {
    enabled,
    async send(subscriptions, payload) {
      if (!enabled) return { sent: 0, expired: [] };
      const expired = [];
      let sent = 0;
      for (const sub of subscriptions) {
        try {
          await client.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 3600 });
          sent += 1;
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) expired.push(sub.endpoint);
          else throw err;
        }
      }
      return { sent, expired };
    },
  };
}
