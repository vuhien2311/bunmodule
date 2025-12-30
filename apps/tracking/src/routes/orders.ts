import { Elysia } from "elysia";
import { requireAuth } from "../middleware/auth";
import { orderService } from "../services/orderService";

function toNumber(value: any) {
  if (value == null) return null;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const n = Number(value);
    return Number.isFinite(n) ? n : value;
  }
  if (typeof value?.toString === "function") {
    const text = value.toString();
    const n = Number(text);
    return Number.isFinite(n) ? n : text;
  }
  return value;
}

function toOrderResponse(order: any) {
  return {
    id: order.id,
    leadId: order.lead_id,
    packageCode: order.package_code,
    addons: order.addons ?? [],
    paymentStatus: order.payment_status,
    contractStatus: order.contract_status,
    amount: toNumber(order.amount),
    totalAmount: toNumber(order.total_amount),
    paidAt: order.paid_at ?? null,
    paymentConfirmedAt: order.payment_confirmed_at ?? null,
    publicToken: order.public_token ?? null,
    createdAt: order.created_at ?? null,
    updatedAt: order.updated_at ?? null,
  };
}

export const ordersRoutes = new Elysia({ name: "ordersRoutes" })
  // ADMIN: confirm payment
  .post(
    "/api/admin/orders/:orderId/confirm-payment",
    async ({ params, headers, set }) => {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      if (auth.claims.role !== "ADMIN") {
        set.status = 403;
        return { error: "Forbidden" };
      }

      const updated = await orderService.confirmPayment(
        params.orderId,
        auth.claims.sub
      );
      return toOrderResponse(updated);
    }
  )
  // ADMIN: legacy endpoint /api/admin/payment/pay/:orderId
  .post(
    "/api/admin/payment/pay/:orderId",
    async ({ params, headers, set }) => {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      if (auth.claims.role !== "ADMIN") {
        set.status = 403;
        return { error: "Forbidden" };
      }

      const updated = await orderService.confirmPayment(
        params.orderId,
        auth.claims.sub
      );
      return toOrderResponse(updated);
    }
  )

  // ADMIN: confirm contract
  .post(
    "/api/admin/orders/:orderId/confirm-contract",
    async ({ params, headers, set }) => {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      if (auth.claims.role !== "ADMIN") {
        set.status = 403;
        return { error: "Forbidden" };
      }

      const updated = await orderService.confirmContract(params.orderId);
      return toOrderResponse(updated);
    }
  )

  // ADMIN: get public payment info by orderId
  .get(
    "/api/admin/orders/:orderId/public-payment",
    async ({ params, headers, set }) => {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      if (auth.claims.role !== "ADMIN") {
        set.status = 403;
        return { error: "Forbidden" };
      }

      return await orderService.getPublicPaymentInfoByOrderId(params.orderId);
    }
  )

  // ADMIN: upload contract pdf (multipart)
  .post(
    "/api/admin/orders/:orderId/upload-contract",
    async ({ params, headers, set, body }) => {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      if (auth.claims.role !== "ADMIN") {
        set.status = 403;
        return { error: "Forbidden" };
      }

      const file = (body as any)?.file as File | undefined;
      if (!file) {
        set.status = 400;
        return { error: "Missing file" };
      }

      return await orderService.uploadContractScan(
        params.orderId,
        file,
        auth.claims.sub
      );
    }
  )

  // PUBLIC: /pay/:token
  .get("/pay/:token", async ({ params }) => {
    const order = await orderService.getPublicOrderByToken(params.token);
    return orderService.generatePublicPaymentInfo(order);
  })

  // PUBLIC: /api/orders/:orderId/public-payment
  .get("/api/orders/:orderId/public-payment", async ({ params }) => {
    return await orderService.getPublicPaymentInfoByOrderId(params.orderId);
  });
