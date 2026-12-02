import { z } from "zod";

export const meetingParamsSchema = z.object({ id: z.uuid() });
