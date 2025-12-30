import { Elysia } from "elysia";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { notificationLogService } from "../services/notificationLogService";

function requireRole(role: string, allowed: string[]) {
  if (!allowed.includes(role)) throw new Error("Forbidden");
}

export const notificationRoutes = new Elysia()
  .get("/api/admin/notifications", async ({ query, headers, set }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER"]);

      const page = query.page ? Number(query.page) : 0;
      const size = query.size ? Number(query.size) : 50;

      return await notificationLogService.list(
        Number.isFinite(page) ? page : 0,
        Number.isFinite(size) ? size : 50
      );
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 400;
      return { error: msg };
    }
  })
  .post(
    "/api/admin/notifications/:id/retry",
    async ({ params, body, headers, set }) => {
      try {
        const auth = await requireAuth(headers);
        if (!auth.ok) {
          set.status = 401;
          return { error: auth.error };
        }
        requireRole(auth.claims.role, ["ADMIN", "MANAGER"]);

        const id = z.string().min(1).parse(params.id);
        const note =
          body && typeof (body as any).note === "string"
            ? String((body as any).note)
            : null;

        return await notificationLogService.retry(id, note);
      } catch (e: any) {
        const msg = e?.message ?? "Internal Server Error";
        set.status = msg === "Forbidden" ? 403 : 400;
        return { error: msg };
      }
    }
  );
