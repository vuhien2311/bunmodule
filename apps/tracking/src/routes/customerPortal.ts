import { Elysia } from "elysia";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { customerPortalService } from "../services/customerPortalService";

function requireRole(role: string, allowed: string[]) {
  if (!allowed.includes(role)) throw new Error("Forbidden");
}

function buildResponse(
  portalBaseUrl: string | null | undefined,
  payload: { leadId: string; trackingToken: string | null; accessCode?: string | null }
) {
  const baseUrl = portalBaseUrl || "https://portal.adflex.vn/track";
  const token = payload.trackingToken;
  return {
    leadId: payload.leadId,
    trackingToken: token,
    accessCode: payload.accessCode ?? null,
    portalBaseUrl: baseUrl,
    path: token ? `/track/${token}` : null,
    link: token ? customerPortalService.buildLink(baseUrl, token) : null,
  };
}

export const customerPortalRoutes = new Elysia()
  .post(
    "/api/admin/leads/:leadId/customer-portal/ensure",
    async ({ params, query, headers, set }) => {
      try {
        const auth = await requireAuth(headers);
        if (!auth.ok) {
          set.status = 401;
          return { error: auth.error };
        }
        requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

        const leadId = z.string().uuid().parse(params.leadId);
        const portalBaseUrl = query.portal_base_url
          ? String(query.portal_base_url)
          : null;

        const payload = await customerPortalService.ensurePortal(leadId);
        return buildResponse(portalBaseUrl, payload);
      } catch (e: any) {
        const msg = e?.message ?? "Internal Server Error";
        set.status = msg === "Forbidden" ? 403 : 400;
        return { error: msg };
      }
    }
  )
  .post(
    "/api/admin/leads/:leadId/customer-portal/reset-passcode",
    async ({ params, query, headers, set }) => {
      try {
        const auth = await requireAuth(headers);
        if (!auth.ok) {
          set.status = 401;
          return { error: auth.error };
        }
        requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

        const leadId = z.string().uuid().parse(params.leadId);
        const portalBaseUrl = query.portal_base_url
          ? String(query.portal_base_url)
          : null;

        const payload = await customerPortalService.resetPortalPasscode(leadId);
        return buildResponse(portalBaseUrl, payload);
      } catch (e: any) {
        const msg = e?.message ?? "Internal Server Error";
        set.status = msg === "Forbidden" ? 403 : 400;
        return { error: msg };
      }
    }
  )
  .get(
    "/api/admin/leads/:leadId/customer-portal/link",
    async ({ params, query, headers, set }) => {
      try {
        const auth = await requireAuth(headers);
        if (!auth.ok) {
          set.status = 401;
          return { error: auth.error };
        }
        requireRole(auth.claims.role, ["ADMIN", "MANAGER", "ASSOCIATE"]);

        const leadId = z.string().uuid().parse(params.leadId);
        const portalBaseUrl = query.portal_base_url
          ? String(query.portal_base_url)
          : null;

        const payload = await customerPortalService.getPortalLink(leadId);
        return buildResponse(portalBaseUrl, payload);
      } catch (e: any) {
        const msg = e?.message ?? "Internal Server Error";
        set.status = msg === "Forbidden" ? 403 : 400;
        return { error: msg };
      }
    }
  );
