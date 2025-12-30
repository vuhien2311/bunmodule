import { prisma } from "@packages/database";
import { notifySlaExceeded } from "./notificationService";

let started = false;

const POLL_INTERVAL_MS = Number(process.env.SLA_POLL_INTERVAL_MS ?? 300000);
const DEDUPE_WINDOW_MS = Number(process.env.SLA_NOTIFY_DEDUP_MS ?? 86400000);

async function alreadyNotified(
  leadId: string,
  milestoneCode: string,
  since: Date
) {
  const marker = `(${milestoneCode})`;
  const existing = await prisma.notification_logs.findFirst({
    where: {
      lead_id: leadId,
      event_type: "TRACKING_SLA_EXCEEDED",
      created_at: { gte: since },
      content_preview: { contains: marker },
    },
  });
  return Boolean(existing);
}

async function scanOverdue() {
  const now = new Date();
  const progresses = await prisma.lead_progress.findMany({
    where: { status: "IN_PROGRESS", started_at: { not: null } },
  });
  if (!progresses.length) return;

  const milestoneCodes = Array.from(
    new Set(progresses.map((p) => p.milestone_code))
  );
  const configs = await prisma.milestone_configs.findMany({
    where: { code: { in: milestoneCodes } },
  });
  const configMap = new Map(configs.map((c) => [c.code, c]));

  const leadIds = Array.from(new Set(progresses.map((p) => p.lead_id)));
  const leads = await prisma.leads.findMany({
    where: { id: { in: leadIds } },
    select: { id: true, full_name: true, phone: true },
  });
  const leadMap = new Map(leads.map((l) => [l.id, l]));

  const since = new Date(Date.now() - DEDUPE_WINDOW_MS);

  for (const lp of progresses) {
    const cfg = configMap.get(lp.milestone_code);
    const slaHours = cfg?.sla_hours;
    if (!slaHours || !lp.started_at) continue;

    const deadline = new Date(
      lp.started_at.getTime() + Number(slaHours) * 60 * 60 * 1000
    );
    if (now <= deadline) continue;

    const already = await alreadyNotified(
      lp.lead_id,
      lp.milestone_code,
      since
    );
    if (already) continue;

    const lead = leadMap.get(lp.lead_id);
    await notifySlaExceeded({
      leadId: lp.lead_id,
      phone: lead?.phone ?? null,
      name: lead?.full_name ?? null,
      milestoneCode: lp.milestone_code,
      milestoneName: cfg?.name ?? null,
      deadline,
    });
  }
}

export function startSlaMonitor() {
  if (started) return;
  started = true;

  const run = async () => {
    try {
      await scanOverdue();
    } catch (err) {
      console.warn("SLA monitor failed", err);
    }
  };

  run();
  setInterval(run, POLL_INTERVAL_MS);
}
