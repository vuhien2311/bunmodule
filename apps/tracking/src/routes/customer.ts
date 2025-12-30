import { Elysia } from "elysia";
import { z } from "zod";
import { prisma } from "@packages/database";
import { createCustomerToken, verifyCustomerToken } from "../lib/customerJwt";
import { progressService } from "../services/progressService";

async function requireCustomerAuth(headers: Record<string, string | undefined>) {
  const auth = headers["authorization"];
  if (!auth?.startsWith("Bearer ")) {
    return { ok: false as const, error: "Missing Bearer token" };
  }

  const token = auth.slice("Bearer ".length).trim();
  try {
    const claims = await verifyCustomerToken(token);
    return { ok: true as const, claims };
  } catch {
    return { ok: false as const, error: "Invalid token" };
  }
}

function getCompanyName(lead: any) {
  const options = Array.isArray(lead.business_name_options)
    ? lead.business_name_options
    : [];
  return options[0] || lead.full_name || "";
}

function deriveStatus(milestones: any[]) {
  if (milestones.some((m) => String(m.status) === "WAITING_PAYMENT")) {
    return "WAITING_PAYMENT";
  }
  if (milestones.some((m) => String(m.status) === "IN_PROGRESS")) {
    return "IN_PROGRESS";
  }
  if (
    milestones.length > 0 &&
    milestones.every((m) => String(m.status) === "COMPLETED")
  ) {
    return "COMPLETED";
  }
  return "IN_PROGRESS";
}

export const customerRoutes = new Elysia({ prefix: "/api/customer" })
  .post("/auth/:trackingToken", async ({ params, body, set }) => {
    try {
      const parsed = z.string().uuid().safeParse(params.trackingToken);
      if (!parsed.success) {
        set.status = 400;
        return { error: "Invalid tracking token" };
      }
      const trackingToken = parsed.data;

      const payload = body as any;
      const accessCodeRaw = payload?.access_code
        ? String(payload.access_code)
        : "";
      const accessCode = accessCodeRaw.trim().toUpperCase();

      if (!accessCode) {
        set.status = 400;
        return { error: "Missing passcode" };
      }

      const lead = await prisma.leads.findUnique({
        where: { tracking_token: trackingToken },
      });
      if (!lead) {
        set.status = 404;
        return { error: "Lead not found" };
      }
      if (!lead.access_code) {
        set.status = 400;
        return { error: "Passcode not set" };
      }

      let ok = false;
      try {
        ok = await Bun.password.verify(accessCode, lead.access_code);
      } catch {
        ok = false;
      }
      if (!ok) {
        set.status = 401;
        return { error: "Invalid passcode" };
      }

      const token = await createCustomerToken(lead.id, trackingToken);
      return { token };
    } catch (err: any) {
      console.error("customer auth error", err);
      set.status = 500;
      return { error: err?.message ?? "Internal Server Error" };
    }
  })
  .get("/tracking", async ({ headers, set }) => {
    const auth = await requireCustomerAuth(headers);
    if (!auth.ok) {
      set.status = 401;
      return { error: auth.error };
    }

    const lead = await prisma.leads.findUnique({
      where: { id: auth.claims.leadId },
    });
    if (!lead) {
      set.status = 404;
      return { error: "Lead not found" };
    }

    const milestones = await progressService.getLeadMilestones(lead.id);
    const coreTimeline = milestones
      .filter((m: any) => String(m.milestoneType).toUpperCase() === "CORE")
      .map((m: any) => ({
        code: m.milestoneCode,
        name: m.milestoneName,
        milestoneType: m.milestoneType,
        status: m.status,
        date: m.completedAt ?? m.startedAt ?? null,
        note: m.note ?? null,
      }));

    const documents = await prisma.documents.findMany({
      where: { lead_id: lead.id, is_public: true },
      orderBy: { uploaded_at: "desc" },
    });

    return {
      lead_info: {
        company_name: getCompanyName(lead),
        mst: lead.mb_ref_id ?? null,
      },
      current_status: deriveStatus(coreTimeline),
      timeline: coreTimeline,
      documents: documents.map((d) => ({
        id: d.id,
        name: d.name,
        type: d.type,
        date: d.uploaded_at,
        milestone_code: d.milestone_code,
      })),
    };
  })
  .get("/documents/:docId/download", async ({ params, headers, set }) => {
    const auth = await requireCustomerAuth(headers);
    if (!auth.ok) {
      set.status = 401;
      return { error: auth.error };
    }

    const docId = z.string().uuid().parse(params.docId);
    const doc = await prisma.documents.findUnique({ where: { id: docId } });

    if (!doc || doc.lead_id !== auth.claims.leadId || !doc.is_public) {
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
        "Content-Disposition": `attachment; filename=\"${filename}\"`,
      },
    });
  });
