import { Elysia } from "elysia";
import { requireAuth } from "../middleware/auth";
import { reportService } from "../services/reportService.ts";

function requireRole(role: string, allowed: string[]) {
    if (!allowed.includes(role)) throw new Error("Forbidden");
}

export const reportsRoutes = new Elysia({ prefix: "/api/reports" })
    // GET /api/reports/dashboard - Real-time dashboard
    // FR 7.4: Support partner filtering (?partner=MISA or ?partner=ULTRA)
    .get("/dashboard", async ({ query, headers, set }) => {
        try {
            const auth = await requireAuth(headers);
            if (!auth.ok) {
                set.status = 401;
                return { error: auth.error };
            }
            requireRole(auth.claims.role, ["ADMIN"]);

            const partner = query.partner ? String(query.partner) : undefined;
            return await reportService.getDashboard(partner);
        } catch (e: any) {
            const msg = e?.message ?? "Internal Server Error";
            set.status = msg === "Forbidden" ? 403 : 500;
            return { error: msg };
        }
    })

    // GET /api/reports/reconciliation - List of reconciliation periods
    .get("/reconciliation", async ({ headers, set }) => {
        try {
            const auth = await requireAuth(headers);
            if (!auth.ok) {
                set.status = 401;
                return { error: auth.error };
            }
            requireRole(auth.claims.role, ["ADMIN"]);

            return await reportService.getReconciliationPeriods();
        } catch (e: any) {
            const msg = e?.message ?? "Internal Server Error";
            set.status = msg === "Forbidden" ? 403 : 500;
            return { error: msg };
        }
    })

    // GET /api/reports/reconciliation/:period_id/details - Period details with partner filter
    .get("/reconciliation/:period_id/details", async ({ params, query, headers, set }) => {
        try {
            const auth = await requireAuth(headers);
            if (!auth.ok) {
                set.status = 401;
                return { error: auth.error };
            }
            requireRole(auth.claims.role, ["ADMIN"]);

            const periodId = params.period_id;
            const partner = query.partner ? String(query.partner) : undefined;

            return await reportService.getReconciliationDetails(periodId, partner);
        } catch (e: any) {
            const msg = e?.message ?? "Internal Server Error";
            set.status = msg === "Forbidden" ? 403 : 500;
            return { error: msg };
        }
    })

    // POST /api/reports/reconciliation/:period_id/lock - Lock reconciliation period
    .post("/reconciliation/:period_id/lock", async ({ params, headers, set }) => {
        try {
            const auth = await requireAuth(headers);
            if (!auth.ok) {
                set.status = 401;
                return { error: auth.error };
            }
            // Note: AdFlex-specific role - adjust as needed
            requireRole(auth.claims.role, ["ADMIN", "ADFLEX"]);

            const periodId = params.period_id;
            return await reportService.lockReconciliationPeriod(periodId);
        } catch (e: any) {
            const msg = e?.message ?? "Internal Server Error";
            set.status = msg === "Forbidden" ? 403 : 500;
            return { error: msg };
        }
    })

    // GET /api/reports/export/:period_id - Export Excel with partner format
    .get("/export/:period_id", async ({ params, query, headers, set }) => {
        try {
            const auth = await requireAuth(headers);
            if (!auth.ok) {
                set.status = 401;
                return { error: auth.error };
            }
            requireRole(auth.claims.role, ["ADMIN"]);

            const periodId = params.period_id;
            const partner = query.partner ? String(query.partner) : undefined;

            const excelBuffer = await reportService.exportToExcel(periodId, partner);

            // Set headers for file download
            set.headers = {
                "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "Content-Disposition": `attachment; filename="reconciliation_${periodId}_${partner || 'all'}.xlsx"`,
            };

            return excelBuffer;
        } catch (e: any) {
            const msg = e?.message ?? "Internal Server Error";
            set.status = msg === "Forbidden" ? 403 : 500;
            return { error: msg };
        }
    });
