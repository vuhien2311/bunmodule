import { prisma } from "@packages/database";
import {
  notifyRenewalCustomer,
  notifyRenewalWithTax,
} from "./notificationService";
import { orderService } from "./orderService";

let started = false;

const RENEWAL_RUN_HOUR = Number(process.env.RENEWAL_RUN_HOUR ?? 9);
const RENEWAL_RUN_MINUTE = Number(process.env.RENEWAL_RUN_MINUTE ?? 0);
const RENEWAL_INTERVAL_MS = 24 * 60 * 60 * 1000;

const RENEWAL_ADDONS = ["ADDON_CKS_RENEW", "ADDON_HDDT_RENEW"];
const TAX_ADDON_CODES = ["ADDON_TAX_3M"];

function normalizeCode(value: any) {
  return String(value ?? "").trim().toUpperCase();
}

function getRangeFor11MonthsAgo(now: Date) {
  const target = new Date(now);
  target.setMonth(target.getMonth() - 11);

  const start = new Date(target);
  start.setHours(0, 0, 0, 0);

  const end = new Date(target);
  end.setHours(23, 59, 59, 999);

  return { start, end };
}

function getDelayToNextRun(now: Date) {
  const next = new Date(now);
  next.setHours(RENEWAL_RUN_HOUR, RENEWAL_RUN_MINUTE, 0, 0);
  if (next <= now) {
    next.setDate(next.getDate() + 1);
  }
  return Math.max(0, next.getTime() - now.getTime());
}

function hasTaxAddon(addons: unknown) {
  if (!Array.isArray(addons)) return false;
  const normalized = addons.map(normalizeCode);
  return normalized.some((code) => TAX_ADDON_CODES.includes(code));
}

async function markRenewalReminded(orderId: string) {
  await prisma.orders.update({
    where: { id: orderId },
    data: { renewal_status: "REMINDED", updated_at: new Date() },
  });
}

async function scanRenewals() {
  const now = new Date();
  const { start, end } = getRangeFor11MonthsAgo(now);

  const orders = await prisma.orders.findMany({
    where: {
      package_code: { in: ["GOI_1", "GOI_2"] },
      original_completed_at: { gte: start, lte: end },
      OR: [{ renewal_status: null }, { renewal_status: "NONE" }],
    },
    orderBy: { created_at: "desc" },
  });

  if (!orders.length) return;

  const leadIds = Array.from(new Set(orders.map((o) => o.lead_id)));
  const leads = await prisma.leads.findMany({
    where: { id: { in: leadIds } },
    select: { id: true, full_name: true, phone: true },
  });
  const leadMap = new Map(leads.map((l) => [l.id, l]));

  for (const order of orders) {
    const lead = leadMap.get(order.lead_id);
    const leadName = lead?.full_name ?? "";
    const leadPhone = lead?.phone ?? "";

    if (!leadPhone) continue;

    const taxAddon = hasTaxAddon(order.addons);

    try {
      if (taxAddon) {
        const ok = await notifyRenewalWithTax({
          leadId: order.lead_id,
          phone: leadPhone,
          name: leadName,
          packageCode: order.package_code ?? null,
          addons: Array.isArray(order.addons)
            ? order.addons.map(normalizeCode)
            : [],
        });
        if (ok) await markRenewalReminded(order.id);
        continue;
      }

      const renewOrder = await orderService.createRenewalOrder(
        order.lead_id,
        RENEWAL_ADDONS
      );
      const paymentInfo = orderService.generatePublicPaymentInfo(renewOrder);

      const ok = await notifyRenewalCustomer({
        leadId: order.lead_id,
        phone: leadPhone,
        name: leadName,
        packageCode: order.package_code ?? null,
        renewLink: paymentInfo.paymentLink,
      });
      if (ok) await markRenewalReminded(order.id);
    } catch (err) {
      console.warn("Renewal monitor failed for lead", order.lead_id, err);
    }
  }
}

export function startRenewalMonitor() {
  if (started) return;
  started = true;

  const run = async () => {
    try {
      await scanRenewals();
    } catch (err) {
      console.warn("Renewal monitor failed", err);
    }
  };

  const delay = getDelayToNextRun(new Date());
  setTimeout(() => {
    run();
    setInterval(run, RENEWAL_INTERVAL_MS);
  }, delay);
}
