import { Elysia } from "elysia";
import { requireAuth } from "../middleware/auth";
import { prisma } from "@packages/database";

function requireRole(role: string, allowed: string[]) {
    if (!allowed.includes(role)) throw new Error("Forbidden");
}

/**
 * Package Items Management Routes
 * Part 7: Dynamic Configuration - Admin UI for package_items
 * 
 * Allows AdFlex admins to configure revenue split rules.
 * Price changes only affect NEW orders (immutability).
 */
export const packageItemsRoutes = new Elysia({ prefix: "/api/package-items" })
    // GET /api/package-items - List all package items configuration
    .get("/", async ({ headers, set }) => {
        try {
            const auth = await requireAuth(headers);
            if (!auth.ok) {
                set.status = 401;
                return { error: auth.error };
            }
            requireRole(auth.claims.role, ["ADMIN"]);

            const items = await prisma.package_items.findMany({
                include: {
                    package: true,
                    partner: true,
                },
                orderBy: {
                    package_code: "asc",
                },
            });

            return { package_items: items };
        } catch (e: any) {
            const msg = e?.message ?? "Internal Server Error";
            set.status = msg === "Forbidden" ? 403 : 500;
            return { error: msg };
        }
    })

    // POST /api/package-items - Create new package item configuration
    .post("/", async ({ body, headers, set }) => {
        try {
            const auth = await requireAuth(headers);
            if (!auth.ok) {
                set.status = 401;
                return { error: auth.error };
            }
            requireRole(auth.claims.role, ["ADMIN"]);

            const data = body as any;

            const newItem = await prisma.package_items.create({
                data: {
                    package_code: data.package_code,
                    item_name: data.item_name,
                    beneficiary: data.beneficiary,
                    allocation_type: data.allocation_type,
                    allocation_value: data.allocation_value,
                },
                include: {
                    package: true,
                    partner: true,
                },
            });

            return {
                success: true,
                package_item: newItem,
                message: "Package item created. Will apply to new orders only.",
            };
        } catch (e: any) {
            const msg = e?.message ?? "Internal Server Error";
            set.status = msg === "Forbidden" ? 403 : 500;
            return { error: msg };
        }
    })

    // PUT /api/package-items/:id - Update existing package item
    .put("/:id", async ({ params, body, headers, set }) => {
        try {
            const auth = await requireAuth(headers);
            if (!auth.ok) {
                set.status = 401;
                return { error: auth.error };
            }
            requireRole(auth.claims.role, ["ADMIN"]);

            const data = body as any;
            const itemId = params.id;

            const updated = await prisma.package_items.update({
                where: { id: itemId },
                data: {
                    item_name: data.item_name,
                    allocation_type: data.allocation_type,
                    allocation_value: data.allocation_value,
                },
                include: {
                    package: true,
                    partner: true,
                },
            });

            return {
                success: true,
                package_item: updated,
                message:
                    "Package item updated. Changes will apply to NEW orders only. Existing transaction_ledger entries remain unchanged (immutability).",
            };
        } catch (e: any) {
            const msg = e?.message ?? "Internal Server Error";
            set.status = msg === "Forbidden" ? 403 : 500;
            return { error: msg };
        }
    })

    // DELETE /api/package-items/:id - Delete package item configuration
    .delete("/:id", async ({ params, headers, set }) => {
        try {
            const auth = await requireAuth(headers);
            if (!auth.ok) {
                set.status = 401;
                return { error: auth.error };
            }
            requireRole(auth.claims.role, ["ADMIN"]);

            const itemId = params.id;

            await prisma.package_items.delete({
                where: { id: itemId },
            });

            return {
                success: true,
                message:
                    "Package item deleted. Existing transaction_ledger entries remain unchanged.",
            };
        } catch (e: any) {
            const msg = e?.message ?? "Internal Server Error";
            set.status = msg === "Forbidden" ? 403 : 500;
            return { error: msg };
        }
    });
