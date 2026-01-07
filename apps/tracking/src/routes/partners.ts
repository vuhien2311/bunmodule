import { Elysia, t } from "elysia";
import { prisma } from "@packages/database";
import { requireAuth } from "../middleware/auth";

export const partnersRoutes = new Elysia({ prefix: "/api/partners" })
    .get("/", async ({ headers, set }) => {
        const auth = await requireAuth(headers);
        if (!auth.ok) {
            set.status = 401;
            return { error: auth.error };
        }

        try {
            const partners = await prisma.partners.findMany({
                orderBy: { code: 'asc' }
            });
            return partners;
        } catch (e) {
            console.error("Error fetching partners:", e);
            set.status = 500;
            return { error: "Internal Server Error" };
        }
    });
