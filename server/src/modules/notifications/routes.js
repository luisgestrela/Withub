import { Router } from "express";
import { asyncRoute, HttpError, unwrap, validate } from "../../core/errors.js";
import { forUser } from "../../core/supabase.js";
import { config } from "../../core/config.js";
import { KIND_LABELS, KINDS, loadPreferences, pushSubscriptionSchema, pushUnsubscribeSchema, updatePreferencesSchema } from "./preferences.js";

// Rotas do usuário logado. Tudo é lido e gravado com o token dele (RLS: só as próprias linhas).
export function notificationsRouter({ userDbFor = forUser } = {}) {
  const router = Router();

  router.get("/notifications/preferences", asyncRoute(async (req, res) => {
    const prefs = await loadPreferences(userDbFor(req.user.token), req.user.id);
    res.set("Cache-Control", "private, no-store");
    res.json({
      kinds: KINDS.map((kind) => ({ kind, label: KIND_LABELS[kind], ...prefs[kind] })),
      push: { available: Boolean(config.vapidPublicKey), publicKey: config.vapidPublicKey || null },
      email: { available: Boolean(config.resendApiKey) },
    });
  }));

  router.put("/notifications/preferences", validate({ body: updatePreferencesSchema }), asyncRoute(async (req, res) => {
    const db = userDbFor(req.user.token);
    const rows = req.valid.body.preferences.map((p) => ({ user_id: req.user.id, kind: p.kind, channel: p.channel, enabled: p.enabled, updated_at: new Date().toISOString() }));
    unwrap(await db.from("notification_preferences").upsert(rows, { onConflict: "user_id,kind,channel" }));
    const prefs = await loadPreferences(db, req.user.id);
    res.json({ kinds: KINDS.map((kind) => ({ kind, label: KIND_LABELS[kind], ...prefs[kind] })) });
  }));

  router.post("/notifications/push-subscriptions", validate({ body: pushSubscriptionSchema }), asyncRoute(async (req, res) => {
    const { endpoint, keys } = req.valid.body;
    const db = userDbFor(req.user.token);
    const { error } = await db.from("push_subscriptions").insert({ user_id: req.user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth });
    if (error && error.code === "23505") {
      // Mesmo navegador inscrito de novo: se a inscrição já é deste usuário, está tudo certo.
      const mine = unwrap(await db.from("push_subscriptions").select("id").eq("endpoint", endpoint).maybeSingle());
      if (!mine) throw new HttpError(409, "Este navegador já está inscrito por outra conta.");
    } else if (error) {
      throw new Error(error.message);
    }
    res.status(201).json({ ok: true });
  }));

  router.delete("/notifications/push-subscriptions", validate({ body: pushUnsubscribeSchema }), asyncRoute(async (req, res) => {
    unwrap(await userDbFor(req.user.token).from("push_subscriptions").delete().eq("endpoint", req.valid.body.endpoint));
    res.status(204).end();
  }));

  return router;
}
