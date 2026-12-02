import { Router } from "express";
import { asyncRoute, HttpError, validate } from "../../core/errors.js";
import { forUser } from "../../core/supabase.js";
import { config } from "../../core/config.js";
import { meetingParamsSchema } from "./schemas.js";
import { loadMeetingForUser, meetingIcs } from "./service.js";

// GET /api/v1/meetings/:id/ics: convite da reunião para quem pode vê-la.
export function meetingsRouter({ userDbFor = forUser } = {}) {
  const router = Router();
  router.get("/meetings/:id/ics", validate({ params: meetingParamsSchema }), asyncRoute(async (req, res) => {
    const meeting = await loadMeetingForUser(userDbFor(req.user.token), req.valid.params.id);
    if (!meeting) throw new HttpError(404, "Reunião não encontrada ou sem permissão.");
    if (meeting.status === "cancelled") throw new HttpError(410, "Esta reunião foi cancelada.");
    res.set("Content-Type", "text/calendar; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="mentoria-${meeting.id}.ics"`);
    res.set("Cache-Control", "private, no-store");
    res.send(meetingIcs(meeting, config.publicAppUrl));
  }));
  return router;
}
