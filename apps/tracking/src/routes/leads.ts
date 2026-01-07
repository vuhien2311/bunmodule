import { Elysia } from "elysia";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { leadService } from "../services/leadService";

function requireRole(role: string, allowed: string[]) {
  if (!allowed.includes(role)) throw new Error("Forbidden");
}

export const leadsRoutes = new Elysia({ prefix: "/api/leads" })
  .get("/", async ({ query, headers, set }) => {
    try {
      // Debug: log whether Authorization header is present (do not log token value)
      console.debug('[leads.get] authorization header present:', !!headers['authorization']);

      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

      const q = query.q ? String(query.q) : null;
      return await leadService.listLeads(q);
    } catch (e: any) {
      // Debug: log full error to console for triage
      console.error('[leads.get /api/leads] error', e);
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 500;
      return { error: msg };
    }
  })
  .get("/:leadId", async ({ params, headers, set }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

      const leadId = z.string().uuid().parse(params.leadId);
      return await leadService.getLeadDetail(leadId);
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 500;
      return { error: msg };
    }
  });
