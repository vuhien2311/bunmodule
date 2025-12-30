import { Elysia } from "elysia";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import {
  listDocuments,
  saveUploadedDocument,
} from "../services/documentService";

function requireRole(role: string, allowed: string[]) {
  if (!allowed.includes(role)) throw new Error("Forbidden");
}

export const documentRoutes = new Elysia({ prefix: "/api/leads" })

  // Upload proof document
  // POST /api/leads/:leadId/documents (multipart/form-data)
  .post("/:leadId/documents", async ({ params, headers, set, request }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER"]);

      const leadId = z.string().uuid().parse(params.leadId);

      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        set.status = 400;
        return { error: "Missing file" };
      }

      const name = String(form.get("name") ?? file.name);
      const type = form.get("type") ? String(form.get("type")) : null;
      const milestoneCode = form.get("milestoneCode")
        ? String(form.get("milestoneCode"))
        : null;
      const isPublic = form.get("isPublic")
        ? String(form.get("isPublic")) === "true"
        : false;

      const saved = await saveUploadedDocument({
        leadId,
        name,
        type,
        milestoneCode,
        isPublic,
        file,
      });

      return saved;
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 400;
      return { error: msg };
    }
  })

  // List documents by lead (optional milestoneCode/isPublic query)
  // GET /api/leads/:leadId/documents?milestoneCode=STEP_DKDN&isPublic=true
  .get("/:leadId/documents", async ({ params, query, headers, set }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER"]);

      const leadId = z.string().uuid().parse(params.leadId);

      const milestoneCode = query.milestoneCode
        ? String(query.milestoneCode)
        : null;
      const isPublic = query.isPublic
        ? String(query.isPublic) === "true"
        : null;

      return await listDocuments({ leadId, milestoneCode, isPublic });
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 400;
      return { error: msg };
    }
  });
