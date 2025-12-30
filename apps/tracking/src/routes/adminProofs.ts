import { Elysia } from "elysia";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { getDocumentById, saveUploadedDocument } from "../services/documentService";

function requireRole(role: string, allowed: string[]) {
  if (!allowed.includes(role)) throw new Error("Forbidden");
}

async function getFileSizeSafe(path: string) {
  try {
    const file = Bun.file(path);
    return await file.size;
  } catch {
    return 0;
  }
}

export const adminProofRoutes = new Elysia()
  // Upload proof document
  .post("/api/admin/proofs", async ({ query, headers, set, request }) => {
    try {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

      const leadId = z.string().uuid().parse(String(query.lead_id ?? ""));
      const milestoneCode = query.milestone_code
        ? String(query.milestone_code)
        : null;
      const isPublic = query.is_public
        ? String(query.is_public) === "true"
        : false;

      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        set.status = 400;
        return { error: "Missing file" };
      }

      const saved = await saveUploadedDocument({
        leadId,
        name: file.name,
        type: "PROOF",
        milestoneCode,
        isPublic,
        file,
      });

      const size = saved.storageKey ? await getFileSizeSafe(saved.storageKey) : 0;

      return {
        id: saved.id,
        fileName: saved.name,
        milestoneCode: saved.milestoneCode,
        storedName: saved.storageKey?.split("/").pop() ?? saved.id,
        fileLink: `/api/admin/proofs/${saved.id}`,
        size,
        uploadedAt: saved.uploadedAt,
        isPublic: saved.isPublic,
      };
    } catch (e: any) {
      const msg = e?.message ?? "Internal Server Error";
      set.status = msg === "Forbidden" ? 403 : 400;
      return { error: msg };
    }
  })
  // Download proof file (same as document)
  .get("/api/admin/proofs/:docId", async ({ params, headers, set }) => {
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
