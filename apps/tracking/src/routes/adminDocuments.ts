import { Elysia } from "elysia";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import {
  getDocumentById,
  listDocuments,
  saveUploadedDocument,
  updateDocument,
} from "../services/documentService";

function requireRole(role: string, allowed: string[]) {
  if (!allowed.includes(role)) throw new Error("Forbidden");
}

export const adminDocumentRoutes = new Elysia()
  // Upload document for a lead
  .post("/api/admin/leads/:leadId/documents", async ({ params, query, headers, set, request }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

      const leadId = z.string().uuid().parse(params.leadId);

      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        set.status = 400;
        return { error: "Missing file" };
      }

      const name = String(form.get("name") ?? file.name);
      const type = query.type ? String(query.type) : null;
      const isPublic = query.is_public ? String(query.is_public) === "true" : false;

      return await saveUploadedDocument({
        leadId,
        name,
        type,
        isPublic,
        file,
      });
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 400;
      return { error: msg };
    }
  })
  // List documents for a lead
  .get("/api/admin/leads/:leadId/documents", async ({ params, query, headers, set }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

      const leadId = z.string().uuid().parse(params.leadId);
      const type = query.type ? String(query.type) : null;
      const isPublic = query.is_public ? String(query.is_public) === "true" : null;

      return await listDocuments({
        leadId,
        milestoneCode: null,
        isPublic,
      });
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 400;
      return { error: msg };
    }
  })
  // Update document metadata
  .patch("/api/admin/documents/:docId", async ({ params, body, headers, set }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

      const docId = z.string().uuid().parse(params.docId);
      const payload = body as any;
      return await updateDocument(docId, {
        name: payload?.name ?? undefined,
        type: payload?.type ?? undefined,
        isPublic: payload?.isPublic ?? payload?.is_public ?? undefined,
      });
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 400;
      return { error: msg };
    }
  })
  // Download document by id
  .get("/api/admin/documents/:docId/download", async ({ params, headers, set }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

      const docId = z.string().uuid().parse(params.docId);
      const doc = await getDocumentById(docId);
      if (!doc) {
        set.status = 404;
        return { error: "Document not found" };
      }

      const file = Bun.file(doc.storage_key);
      if (!(await file.exists())) {
        set.status = 404;
        return { error: "File not found" };
      }

      const filename = doc.name || doc.id;
      return new Response(file, {
        headers: {
          "Content-Type": file.type || "application/octet-stream",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 400;
      return { error: msg };
    }
  });
