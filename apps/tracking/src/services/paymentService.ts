import { prisma } from "@packages/database";
import { notifyPaymentConfirmed } from "./notificationService";

// string enums theo DB (vì schema Prisma của bạn đang để String)
type PaymentStatus = "PENDING" | "PAID" | "FAILED";
type MilestoneStatus = "WAITING_PAYMENT" | "IN_PROGRESS" | "COMPLETED" | string;

async function getAddonsByLeadId(leadId: string) {
  const list = await prisma.lead_progress.findMany({
    where: { lead_id: leadId },
    orderBy: { created_at: "asc" },
    select: { milestone_code: true },
  });

  return list
    .map((x) => x.milestone_code)
    .filter((code) => typeof code === "string" && code.startsWith("ADDON_"))
    .map((code) => code.replace("ADDON_", ""));
}

async function unlockStepDkdnIfWaitingPayment(leadId: string) {
  const lp = await prisma.lead_progress.findFirst({
    where: { lead_id: leadId, milestone_code: "STEP_DKDN" },
  });

  if (lp && (lp.status as MilestoneStatus) === "WAITING_PAYMENT") {
    await prisma.lead_progress.update({
      where: { id: lp.id },
      data: {
        status: "IN_PROGRESS",
        started_at: new Date(),
      },
    });
  }
}

export const paymentService = {
  async pay(orderId: string) {
    return handlePayment(orderId, true);
  },

  async callback(input: { orderId: string; success?: boolean | null }) {
    const success = input && input.success === true;
    return handlePayment(input.orderId, success);
  },
};

async function handlePayment(orderId: string, success: boolean) {
  const order = await prisma.orders.findUnique({
    where: { id: orderId },
  });
  if (!order) throw new Error("Order not found");

  if (!success) return order;

  if ((order.payment_status as PaymentStatus) !== "PAID") {
    const updated = await prisma.orders.update({
      where: { id: orderId },
      data: {
        payment_status: "PAID",
        paid_at: new Date(),
      },
    });

    // (Java bắn event + telegram) — bên TS tạm log để giữ luồng
    try {
      const lead = await prisma.leads.findUnique({
        where: { id: updated.lead_id },
        select: { full_name: true, phone: true },
      });
      const addons = await getAddonsByLeadId(updated.lead_id);

      if (lead) {
        console.log("[payment-confirmed]", {
          leadId: updated.lead_id,
          fullName: lead.full_name,
          phone: lead.phone,
          packageCode: updated.package_code,
          addons,
        });

        try {
          await notifyPaymentConfirmed({
            leadId: updated.lead_id,
            phone: lead.phone ?? null,
            name: lead.full_name ?? null,
            packageCode: updated.package_code ?? "NO_PACKAGE",
            addons,
          });
        } catch (err) {
          console.warn("Failed to send payment confirmed notification", err);
        }
      }
    } catch (e) {
      console.warn("Failed to build payment confirmed info", e);
    }

    await unlockStepDkdnIfWaitingPayment(updated.lead_id);
    return updated;
  }

  // đã PAID rồi thì vẫn đảm bảo unlock (đúng ý Java)
  await unlockStepDkdnIfWaitingPayment(order.lead_id);
  return order;
}
