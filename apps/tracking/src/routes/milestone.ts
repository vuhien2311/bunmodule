import { Elysia } from "elysia";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import {
  completeMilestone,
  startMilestone,
  updateMilestone,
} from "../services/milestoneService";

function requireRole(role: string, allowed: string[]) {
  if (!allowed.includes(role)) throw new Error("Forbidden");
}

export const milestoneRoutes = new Elysia({ prefix: "/api/leads" })

  .post("/:leadId/milestones/:code/start", async ({ params, headers, set }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER"]);

      const leadId = z.string().min(1).parse(params.leadId);
      const code = z.string().min(1).parse(params.code);

      await startMilestone(leadId, code);
      return { ok: true };
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 400;
      return { error: msg };
    }
  })

  .post(
    "/:leadId/milestones/:code/complete",
    async ({ params, body, headers, set }) => {
      try {
        const auth = await requireAuth(headers);
        if (!auth.ok) {
          set.status = 401;
          return { error: auth.error };
        }
        requireRole(auth.claims.role, ["ADMIN", "MANAGER"]);

        const leadId = z.string().min(1).parse(params.leadId);
        const code = z.string().min(1).parse(params.code);

        const schema = z.object({
          note: z.string().optional(),
          proofDocId: z.string().optional(),
          fileLink: z.string().optional(),
        });

        const data = schema.parse(body ?? {});

        await completeMilestone({
          leadId,
          milestoneCode: code,
          note: data.note ?? null,
          proofDocId: data.proofDocId ?? null,
          fileLink: data.fileLink ?? null,
        });

        return { ok: true };
      } catch (e: any) {
        const msg = e?.message ?? "Internal Server Error";
        set.status = msg === "Forbidden" ? 403 : 400;
        return { error: msg };
      }
    }
  )

  .patch(
    "/:leadId/milestones/:code",
    async ({ params, body, headers, set }) => {
      try {
        const auth = await requireAuth(headers);
        if (!auth.ok) {
          set.status = 401;
          return { error: auth.error };
        }
        requireRole(auth.claims.role, ["ADMIN", "MANAGER"]);

        const leadId = z.string().min(1).parse(params.leadId);
        const code = z.string().min(1).parse(params.code);

        const schema = z.object({
          status: z
            .enum([
              "LOCKED",
              "IN_PROGRESS",
              "COMPLETED",
              "FAILED",
              "WAITING_PAYMENT",
            ])
            .optional(),
          note: z.string().optional(),
          proofDocId: z.string().optional(),
          fileLink: z.string().optional(),
        });

        const data = schema.parse(body ?? {});
        await updateMilestone({
          leadId,
          milestoneCode: code,
          status: data.status,
          note: data.note ?? null,
          proofDocId: data.proofDocId ?? null,
          fileLink: data.fileLink ?? null,
        });

        return { ok: true };
      } catch (e: any) {
        const msg = e?.message ?? "Internal Server Error";
        set.status = msg === "Forbidden" ? 403 : 400;
        return { error: msg };
      }
    }
  );
