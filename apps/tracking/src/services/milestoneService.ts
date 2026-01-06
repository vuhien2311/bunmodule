import { prisma } from "@packages/database";

type MilestoneStatus =
  | "LOCKED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "FAILED"
  | "WAITING_PAYMENT";

async function getConfigOrThrow(code: string) {
  const cfg = await prisma.milestone_configs.findUnique({ where: { code } });
  if (!cfg) throw new Error(`Milestone config not found: ${code}`);
  return cfg;
}

function normalizeCode(value: any) {
  return String(value ?? "").trim().toUpperCase();
}

function getPackageLevelFromCode(
  packageCode: string | null,
  minPackageLevel?: number | null
) {
  if (minPackageLevel != null) {
    const parsed = Number(minPackageLevel);
    return Number.isFinite(parsed) ? parsed : 1;
  }
  const normalized = normalizeCode(packageCode);
  if (normalized === "GOI_3") return 3;
  if (normalized === "GOI_2") return 2;
  return 1;
}

async function getCoreConfigsForLevel(level: number) {
  const configs = await prisma.milestone_configs.findMany();
  return configs
    .filter((c) => String(c.type).toUpperCase() === "CORE")
    .filter((c) => c.sequence_order != null)
    .filter((c) => (c.min_package_level ?? 1) <= level)
    .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0));
}

/**
 * Map "package level" của lead:
 * - Nếu lead có order -> lấy package_code -> join packages.min_package_level (nếu có)
 * - Nếu không có order -> default level = 1 (để không chặn luồng dev)
 */
async function getLeadPackageLevel(leadId: string): Promise<number> {
  const order = await prisma.orders.findFirst({
    where: { lead_id: leadId, package_code: { not: null } },
    orderBy: { created_at: "desc" },
  });

  if (!order?.package_code) return 1;

  const pkg = await prisma.packages.findUnique({
    where: { code: order.package_code },
  });

  // packages.min_package_level có thể null
  return getPackageLevelFromCode(order.package_code, pkg?.min_package_level);
}

async function isPaymentConfirmed(leadId: string) {
  const order = await prisma.orders.findFirst({
    where: { lead_id: leadId, package_code: { not: null } },
    orderBy: { created_at: "desc" },
  });

  if (!order) return false;

  const status = String(order.payment_status ?? "").toUpperCase();
  return (
    status === "PAID" ||
    Boolean(order.paid_at || order.payment_confirmed_at)
  );
}

async function setWaitingPayment(leadId: string, milestoneCode: string) {
  await prisma.lead_progress.upsert({
    where: {
      lead_id_milestone_code: {
        lead_id: leadId,
        milestone_code: milestoneCode,
      },
    },
    create: {
      id: crypto.randomUUID(),
      lead_id: leadId,
      milestone_code: milestoneCode,
      status: "WAITING_PAYMENT",
      started_at: null,
      created_at: new Date(),
      updated_at: new Date(),
    },
    update: {
      status: "WAITING_PAYMENT",
      started_at: null,
      updated_at: new Date(),
    },
  });
}

async function assertProofIfRequired(params: {
  leadId: string;
  milestoneCode: string;
  requiredProof: boolean | null;
  proofDocId?: string | null;
}) {
  if (!params.requiredProof) return;

  // Nếu client gửi proof_doc_id -> ok
  if (params.proofDocId) return;

  // Nếu không gửi proof_doc_id, kiểm tra documents theo (lead_id uuid + milestone_code)
  // documents.lead_id là UUID nên chỉ query được nếu leadId là UUID hợp lệ
  try {
    const docs = await prisma.documents.findMany({
      where: {
        lead_id: params.leadId as any,
        milestone_code: params.milestoneCode,
      },
      take: 1,
    });

    if (docs.length > 0) return;
  } catch {
    // ignore (leadId không phải UUID)
  }

  throw new Error("Proof document is required for this milestone.");
}

export async function startMilestone(leadId: string, milestoneCode: string) {
  const cfg = await getConfigOrThrow(milestoneCode);
  const cfgType = String(cfg.type).toUpperCase();

  // min package level
  const level = await getLeadPackageLevel(leadId);
  if (cfg.min_package_level && level < cfg.min_package_level) {
    throw new Error(
      `Milestone ${milestoneCode} requires package level ${cfg.min_package_level} (current ${level}).`
    );
  }

  if (cfgType === "CORE") {
    const ok = await canStartCoreStep(leadId, cfg.sequence_order ?? 0);
    if (!ok) {
      throw new Error(
        "Cannot start this step before previous core step is completed."
      );
    }
  }

  if (cfg.payment_required) {
    const paid = await isPaymentConfirmed(leadId);
    if (!paid) {
      await setWaitingPayment(leadId, milestoneCode);
      throw new Error("Payment not confirmed for this milestone.");
    }
  }

  return prisma.lead_progress.upsert({
    where: {
      lead_id_milestone_code: {
        lead_id: leadId,
        milestone_code: milestoneCode,
      },
    },
    create: {
      id: crypto.randomUUID(),
      lead_id: leadId,
      milestone_code: milestoneCode,
      status: "IN_PROGRESS",
      started_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    },
    update: {
      status: "IN_PROGRESS",
      started_at: new Date(),
      updated_at: new Date(),
    },
  });
}

export async function completeMilestone(params: {
  leadId: string;
  milestoneCode: string;
  note?: string | null;
  proofDocId?: string | null;
  fileLink?: string | null;
}) {
  const cfg = await getConfigOrThrow(params.milestoneCode);
  const cfgType = String(cfg.type).toUpperCase();

  // min package level
  const level = await getLeadPackageLevel(params.leadId);
  if (cfg.min_package_level && level < cfg.min_package_level) {
    throw new Error(
      `Milestone ${params.milestoneCode} requires package level ${cfg.min_package_level} (current ${level}).`
    );
  }

  if (cfgType === "CORE") {
    const ok = await canStartCoreStep(params.leadId, cfg.sequence_order ?? 0);
    if (!ok) {
      throw new Error(
        "Cannot complete this step before previous core step is completed."
      );
    }
  }

  if (cfg.payment_required) {
    const paid = await isPaymentConfirmed(params.leadId);
    if (!paid) {
      await setWaitingPayment(params.leadId, params.milestoneCode);
      throw new Error("Payment not confirmed for this milestone.");
    }
  }

  // required proof -> phải có proofDocId hoặc có documents
  await assertProofIfRequired({
    leadId: params.leadId,
    milestoneCode: params.milestoneCode,
    requiredProof: cfg.required_proof,
    proofDocId: params.proofDocId,
  });

  const updated = await prisma.lead_progress.update({
    where: {
      lead_id_milestone_code: {
        lead_id: params.leadId,
        milestone_code: params.milestoneCode,
      },
    },
    data: {
      status: "COMPLETED",
      completed_at: new Date(),
      note: params.note ?? undefined,
      proof_doc_id: params.proofDocId ?? undefined,
      file_link: params.fileLink ?? undefined,
      updated_at: new Date(),
    },
  });

  if (cfgType === "CORE") {
    await unlockNextCoreStep(params.leadId, cfg.sequence_order ?? 0);
  }

  return updated;
}

/**
 * Optional: update status/note/link linh hoạt (giống kiểu PATCH)
 */
export async function updateMilestone(params: {
  leadId: string;
  milestoneCode: string;
  status?: MilestoneStatus;
  note?: string | null;
  fileLink?: string | null;
  proofDocId?: string | null;
}) {
  await getConfigOrThrow(params.milestoneCode);

  return prisma.lead_progress.update({
    where: {
      lead_id_milestone_code: {
        lead_id: params.leadId,
        milestone_code: params.milestoneCode,
      },
    },
    data: {
      status: params.status ?? undefined,
      note: params.note ?? undefined,
      file_link: params.fileLink ?? undefined,
      proof_doc_id: params.proofDocId ?? undefined,
      updated_at: new Date(),
    },
  });
}

async function canStartCoreStep(leadId: string, seq: number) {
  if (seq <= 1) return true;

  const level = await getLeadPackageLevel(leadId);
  const coreConfigs = await getCoreConfigsForLevel(level);
  const prevCfg = [...coreConfigs]
    .reverse()
    .find((cfg) => (cfg.sequence_order ?? 0) < seq);
  if (!prevCfg) return true;

  const prev = await prisma.lead_progress.findFirst({
    where: { lead_id: leadId, milestone_code: prevCfg.code },
  });

  return prev != null && String(prev.status) === "COMPLETED";
}

async function unlockNextCoreStep(leadId: string, seq: number) {
  const level = await getLeadPackageLevel(leadId);
  const coreConfigs = await getCoreConfigsForLevel(level);
  const nextCfg = coreConfigs.find((cfg) => (cfg.sequence_order ?? 0) > seq);
  if (!nextCfg) return;

  const nextStep = await prisma.lead_progress.findFirst({
    where: { lead_id: leadId, milestone_code: nextCfg.code },
  });
  if (!nextStep) return;

  const st = String(nextStep.status);
  if (st === "COMPLETED" || st === "IN_PROGRESS") return;

  if (nextCfg.payment_required) {
    const paid = await isPaymentConfirmed(leadId);
    if (!paid) {
      await setWaitingPayment(leadId, nextCfg.code);
      return;
    }
  }

  if (st === "LOCKED" || st === "WAITING_PAYMENT") {
    await prisma.lead_progress.update({
      where: { id: nextStep.id },
      data: {
        status: "IN_PROGRESS",
        started_at: new Date(),
        updated_at: new Date(),
      },
    });
  }
}
