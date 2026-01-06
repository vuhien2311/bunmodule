import { prisma } from "@packages/database";
import { Prisma } from "@prisma/client";
import fs from "node:fs/promises";
import {
  notifyPaymentConfirmed,
  notifyPaymentWaiting,
} from "./notificationService";

type MilestoneStatus =
  | "LOCKED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "FAILED"
  | "WAITING_PAYMENT";
type MilestoneType = "CORE" | "ADDON";

function nowDate() {
  return new Date();
}

function toDecimal(v: any): Prisma.Decimal {
  if (v == null) return new Prisma.Decimal(0);
  if (v instanceof Prisma.Decimal) return v;
  return new Prisma.Decimal(String(v));
}

function toNumber(value: any) {
  if (value == null) return null;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Prisma.Decimal) return Number(value.toString());
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }
  if (typeof value === "number") return value;
  return value;
}

function isBlank(x: any) {
  return x == null || String(x).trim() === "";
}

const restrictedAddonTokensForGoi3 = ["CKS", "HDDT", "TAX_3M"];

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

function hasRestrictedAddonForGoi3(addons: string[]) {
  return addons.some((addon) =>
    restrictedAddonTokensForGoi3.some((token) => addon.includes(token))
  );
}

async function getLeadPackageLevel(leadId: string) {
  const order = await prisma.orders.findFirst({
    where: { lead_id: leadId, package_code: { not: null } },
    orderBy: { created_at: "desc" },
  });

  if (!order?.package_code) return 1;

  const pkg = await prisma.packages.findUnique({
    where: { code: order.package_code },
  });

  return getPackageLevelFromCode(order.package_code, pkg?.min_package_level);
}

async function getCoreConfigsForLevel(level: number) {
  const configs = await prisma.milestone_configs.findMany();
  return configs
    .filter((c) => String(c.type).toUpperCase() === "CORE")
    .filter((c) => c.sequence_order != null)
    .filter((c) => (c.min_package_level ?? 1) <= level)
    .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0));
}

async function setOriginalCompletedAtIfNeeded(leadId: string) {
  const order = await prisma.orders.findFirst({
    where: { lead_id: leadId, package_code: { not: null } },
    orderBy: { created_at: "desc" },
  });

  if (!order || order.original_completed_at) return;

  const level = await getLeadPackageLevel(leadId);
  const coreConfigs = await getCoreConfigsForLevel(level);
  const coreCodes = coreConfigs
    .map((cfg) => cfg.code)
    .filter((code) => code && code !== "STEP_CONSULT");

  if (coreCodes.length === 0) return;

  const progresses = await prisma.lead_progress.findMany({
    where: { lead_id: leadId, milestone_code: { in: coreCodes } },
    select: { milestone_code: true, status: true, completed_at: true },
  });

  const progressMap = new Map(
    progresses.map((p) => [p.milestone_code, p])
  );

  let latestCompleted: Date | null = null;
  for (const code of coreCodes) {
    const item = progressMap.get(code);
    if (!item || String(item.status) !== "COMPLETED") return;
    if (item.completed_at instanceof Date) {
      if (!latestCompleted || item.completed_at > latestCompleted) {
        latestCompleted = item.completed_at;
      }
    }
  }

  const completedAt = latestCompleted ?? nowDate();
  await prisma.orders.update({
    where: { id: order.id },
    data: {
      original_completed_at: completedAt,
      renewal_status: order.renewal_status ?? "NONE",
      updated_at: nowDate(),
    },
  });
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

async function setWaitingPaymentIfNeeded(lp: { id: string; status?: any }) {
  if (String(lp.status ?? "") === "WAITING_PAYMENT") return;

  await prisma.lead_progress.update({
    where: { id: lp.id },
    data: {
      status: "WAITING_PAYMENT" as any,
      started_at: null,
      updated_at: nowDate(),
    },
  });
}

export const progressService = {
  // --- 1. onLeadCreated: tạo STEP_CONSULT nếu chưa có :contentReference[oaicite:13]{index=13}
  async onLeadCreated(leadId: string) {
    const exist = await prisma.lead_progress.findFirst({
      where: { lead_id: leadId, milestone_code: "STEP_CONSULT" },
    });
    if (exist) return exist;

    return await prisma.lead_progress.create({
      data: {
        id: crypto.randomUUID(),
        lead_id: leadId,
        milestone_code: "STEP_CONSULT",
        status: "IN_PROGRESS" as any,
        started_at: nowDate(),
      },
    });
  },

  // --- 2. confirmPackage: y hệt Spring flow :contentReference[oaicite:14]{index=14}
  async confirmPackage(
    leadId: string,
    packageCode: string | null,
    addons: string[] | null,
    isPaid: boolean
  ) {
    // Lead phải tồn tại :contentReference[oaicite:15]{index=15}
    const lead = await prisma.leads.findUnique({ where: { id: leadId } });
    if (!lead) throw new Error(`Lead not found: ${leadId}`);

    // 1) tính total server-side từ packages :contentReference[oaicite:16]{index=16}
    let total = new Prisma.Decimal(0);

    const normalizedPackageCode = !isBlank(packageCode)
      ? normalizeCode(packageCode)
      : null;
    const addonList = (addons ?? [])
      .map(normalizeCode)
      .filter((code) => !isBlank(code));
    const isGoi3 = normalizedPackageCode === "GOI_3";

    let mainPkg: any | null = null;
    if (normalizedPackageCode) {
      mainPkg = await prisma.packages.findUnique({
        where: { code: normalizedPackageCode },
      });
      if (!mainPkg) {
        throw new Error(`Invalid package code: ${normalizedPackageCode}`);
      }

      total = total.add(toDecimal(mainPkg.price));
    }

    const packageLevel = normalizedPackageCode
      ? getPackageLevelFromCode(normalizedPackageCode, mainPkg?.min_package_level)
      : 1;

    if (isGoi3 && hasRestrictedAddonForGoi3(addonList)) {
      throw new Error("GOI_3 does not allow CKS/HDDT/TAX_3M addons.");
    }

    for (const addonCode of addonList) {
      const addon = await prisma.packages.findUnique({
        where: { code: addonCode },
      });
      if (!addon) throw new Error(`Invalid addon code: ${addonCode}`);
      total = total.add(toDecimal(addon.price));
    }

    // 2) tạo hoặc update order (lấy newest theo created_at) :contentReference[oaicite:17]{index=17}
    const existingOrder = await prisma.orders.findFirst({
      where: { lead_id: leadId, package_code: { not: null } },
      orderBy: { created_at: "desc" },
    });

    const renewalStatus = existingOrder?.renewal_status ?? "NONE";

    const orderId = existingOrder?.id ?? crypto.randomUUID();
    const publicToken = existingOrder?.public_token ?? crypto.randomUUID();

    const savedOrder = await prisma.orders.upsert({
      where: { id: orderId },
      create: {
        id: orderId,
        lead_id: leadId,
        package_code: normalizedPackageCode,
        addons: addonList as any,
        public_token: publicToken,
        payment_status: isPaid ? "PAID" : "PENDING",
        paid_at: isPaid ? nowDate() : null,
        contract_status: "PENDING",
        renewal_status: renewalStatus,
        total_amount: total,
        amount: BigInt(total.toFixed(0)),
        created_at: nowDate(),
        updated_at: nowDate(),
      },
      update: {
        package_code: normalizedPackageCode,
        addons: addonList as any,
        // Java luôn set publicToken mới mỗi lần confirm :contentReference[oaicite:18]{index=18}
        public_token: crypto.randomUUID(),
        payment_status: isPaid ? "PAID" : "PENDING",
        paid_at: isPaid ? nowDate() : null,
        contract_status: "PENDING",
        renewal_status: renewalStatus,
        total_amount: total,
        amount: BigInt(total.toFixed(0)),
        updated_at: nowDate(),
      },
    });

    try {
      const notifyPayload = {
        leadId,
        phone: lead.phone ?? null,
        name: lead.full_name ?? null,
        packageCode: normalizedPackageCode ?? "NO_PACKAGE",
        addons: addonList,
      };
      if (isPaid) {
        await notifyPaymentConfirmed(notifyPayload);
      } else {
        await notifyPaymentWaiting(notifyPayload);
      }
    } catch (err) {
      console.warn("Failed to send payment notification", err);
    }

    // 3) Hoàn thành STEP_CONSULT :contentReference[oaicite:19]{index=19}
    let consult = await prisma.lead_progress.findFirst({
      where: { lead_id: leadId, milestone_code: "STEP_CONSULT" },
    });
    if (!consult) consult = await this.onLeadCreated(leadId);

    await prisma.lead_progress.update({
      where: { id: consult.id },
      data: {
        status: "COMPLETED" as any,
        completed_at: nowDate(),
        updated_at: nowDate(),
      },
    });

    // 4) t???o core steps theo milestone_configs :contentReference[oaicite:20]{index=20}
    const hasPackage = !isBlank(normalizedPackageCode);
    const level = hasPackage ? packageLevel : 1;

    const coreSteps = hasPackage
      ? (await getCoreConfigsForLevel(level)).filter(
          (c) => c.code !== "STEP_CONSULT"
        )
      : [];

    const steps_created: any[] = [];

    for (const cfg of coreSteps) {
      const exist = await prisma.lead_progress.findFirst({
        where: { lead_id: leadId, milestone_code: cfg.code },
      });
      if (exist) continue;

      let status: MilestoneStatus = "LOCKED";
      if (cfg.sequence_order === 2) {
        status =
          cfg.payment_required && !isPaid ? "WAITING_PAYMENT" : "IN_PROGRESS";
      }

      const created = await prisma.lead_progress.create({
        data: {
          id: crypto.randomUUID(),
          lead_id: leadId,
          milestone_code: cfg.code,
          status: status as any,
          started_at: status === "IN_PROGRESS" ? nowDate() : null,
          created_at: nowDate(),
          updated_at: nowDate(),
        },
      });

      steps_created.push(created);
    }

    if (hasPackage) {
      const allCoreConfigs = await prisma.milestone_configs.findMany({
        where: { type: "CORE" },
      });
      const disallowedCoreCodes = allCoreConfigs
        .filter((cfg) => (cfg.min_package_level ?? 1) > level)
        .map((cfg) => cfg.code);

      if (disallowedCoreCodes.length > 0) {
        await prisma.lead_progress.deleteMany({
          where: {
            lead_id: leadId,
            milestone_code: { in: disallowedCoreCodes },
          },
        });
      }
    }

    // 5) tạo addon steps (normalize + candidates) :contentReference[oaicite:21]{index=21}
    for (const addonCode of addonList) {
      if (!addonCode) continue;

      const base = addonCode.toUpperCase().replace(/^ADDON_/, "");
      const candidates = [
        `ADDON_${base}`,
        ...(base.endsWith("_OA") ? [`ADDON_${base.replace(/_OA$/, "")}`] : []),
        ...(base === "WEBSITE" ? ["ADDON_WEB"] : []),
        base,
      ];

      let matched: string | null = null;
      let matchedCfg: any | null = null;
      for (const candidate of candidates) {
        const cfg = await prisma.milestone_configs.findUnique({
          where: { code: candidate },
        });
        if (cfg) {
          matched = candidate;
          matchedCfg = cfg;
          break;
        }
      }

      if (!matched || !matchedCfg) continue;

      if (String(matchedCfg.type).toUpperCase() !== "ADDON") continue;
      if (
        matchedCfg.min_package_level != null &&
        level < Number(matchedCfg.min_package_level)
      ) {
        continue;
      }

      const exist = await prisma.lead_progress.findFirst({
        where: { lead_id: leadId, milestone_code: matched },
      });
      if (exist) continue;

      const created = await prisma.lead_progress.create({
        data: {
          id: crypto.randomUUID(),
          lead_id: leadId,
          milestone_code: matched,
          status: "IN_PROGRESS" as any,
          started_at: nowDate(),
          created_at: nowDate(),
          updated_at: nowDate(),
        },
      });
      steps_created.push(created);
    }

    // response giống Java :contentReference[oaicite:22]{index=22}
    return {
      orderId: savedOrder.id,
      publicToken: savedOrder.public_token,
      totalAmount: total,
      qrUrl: `/payment/qr/${savedOrder.public_token}`,
      steps_created,
    };
  },

  // --- updateProgress START/COMPLETE/FAIL :contentReference[oaicite:23]{index=23}
  async updateProgress(
    leadId: string,
    milestoneCode: string,
    action: string,
    proofDocId: string | null,
    proofFileLink: string | null,
    note: string | null
  ) {
    const lp = await prisma.lead_progress.findFirst({
      where: { lead_id: leadId, milestone_code: milestoneCode },
    });
    if (!lp) throw new Error("Không tìm thấy milestone!");

    const cfg = await prisma.milestone_configs.findUnique({
      where: { code: milestoneCode },
    });
    if (!cfg) throw new Error("Config không tồn tại!");

    const ACT = String(action || "").toUpperCase();
    const cfgType = String(cfg.type).toUpperCase();

    if (ACT === "START") {
      if (cfgType === "CORE") {
        const ok = await this.canStartCoreStep(leadId, cfg.sequence_order ?? 0);
        if (!ok)
          throw new Error("Không thể START vì step trước chưa COMPLETE.");
        if (cfg.payment_required) {
          const paid = await isPaymentConfirmed(leadId);
          if (!paid) {
            await setWaitingPaymentIfNeeded(lp);
            throw new Error("Payment not confirmed for this milestone.");
          }
        }
      }
      return await prisma.lead_progress.update({
        where: { id: lp.id },
        data: {
          status: "IN_PROGRESS" as any,
          started_at: nowDate(),
          updated_at: nowDate(),
        },
      });
    }

    if (ACT === "COMPLETE") {
      if (cfgType === "CORE") {
        const ok = await this.canStartCoreStep(leadId, cfg.sequence_order ?? 0);
        if (!ok) {
          throw new Error("Cannot complete this step before previous core step is completed.");
        }
        if (cfg.payment_required) {
          const paid = await isPaymentConfirmed(leadId);
          if (!paid) {
            await setWaitingPaymentIfNeeded(lp);
            throw new Error("Payment not confirmed for this milestone.");
          }
        }
      }

      // resolve proofDocId giống Java: nếu missing thì lấy latest document theo lead + milestone :contentReference[oaicite:24]{index=24}
      let docIdToUse = proofDocId;

      if (isBlank(docIdToUse) && !isBlank(milestoneCode)) {
        const latestDoc = await prisma.documents.findFirst({
          where: { lead_id: leadId, milestone_code: milestoneCode },
          orderBy: { uploaded_at: "desc" },
        });
        docIdToUse = latestDoc?.id ?? null;
      }

      if (cfg.required_proof && isBlank(docIdToUse)) {
        throw new Error("Bước này cần upload proof.");
      }

      const link = !isBlank(proofFileLink)
        ? String(proofFileLink)
        : !isBlank(docIdToUse)
        ? `/api/admin/proofs/${docIdToUse}`
        : null;

      const updated = await prisma.lead_progress.update({
        where: { id: lp.id },
        data: {
          status: "COMPLETED" as any,
          completed_at: nowDate(),
          proof_doc_id: !isBlank(docIdToUse) ? String(docIdToUse) : null,
          file_link: link,
          note: note ?? null,
          updated_at: nowDate(),
        },
      });

      if (cfgType === "CORE") {
        await this.unlockNextCoreStep(leadId, cfg.sequence_order ?? 0);
        await setOriginalCompletedAtIfNeeded(leadId);
      }

      return updated;
    }

    if (ACT === "FAIL") {
      return await prisma.lead_progress.update({
        where: { id: lp.id },
        data: {
          status: "FAILED" as any,
          completed_at: nowDate(),
          updated_at: nowDate(),
        },
      });
    }

    throw new Error(`Action không hợp lệ: ${action}`);
  },

  async canStartCoreStep(leadId: string, seq: number) {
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
  },

  async unlockNextCoreStep(leadId: string, seq: number) {
    const level = await getLeadPackageLevel(leadId);
    const coreConfigs = await getCoreConfigsForLevel(level);
    const nextCfg = coreConfigs.find(
      (cfg) => (cfg.sequence_order ?? 0) > seq
    );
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
        await setWaitingPaymentIfNeeded(nextStep);
        return;
      }
    }

    if (st === "LOCKED" || st === "WAITING_PAYMENT") {
      await prisma.lead_progress.update({
        where: { id: nextStep.id },
        data: {
          status: "IN_PROGRESS" as any,
          started_at: nowDate(),
          updated_at: nowDate(),
        },
      });
    }
  },

  // --- getLeadMilestones :contentReference[oaicite:25]{index=25}
  async getLeadMilestones(leadId: string) {
    const configs = await prisma.milestone_configs.findMany();
    const configMap = new Map(configs.map((c) => [c.code, c]));

    // preload docs & group by milestone_code :contentReference[oaicite:26]{index=26}
    const docs = await prisma.documents.findMany({
      where: { lead_id: leadId },
      orderBy: { uploaded_at: "desc" },
    });

    const proofsByMilestone = new Map<string, any[]>();
    for (const d of docs) {
      if (!d.milestone_code) continue;
      const arr = proofsByMilestone.get(d.milestone_code) ?? [];
      arr.push({
        id: d.id,
        name: d.name,
        milestoneCode: d.milestone_code,
        fileLink: `/api/admin/proofs/${d.id}`,
        isPublic: Boolean(d.is_public),
        size: await this.getFileSizeSafe(d.storage_key),
        uploadedAt: d.uploaded_at,
      });
      proofsByMilestone.set(d.milestone_code, arr);
    }

    const progresses = await prisma.lead_progress.findMany({
      where: { lead_id: leadId },
      orderBy: { created_at: "asc" },
    });

    return progresses.map((lp) => {
      const cfg = configMap.get(lp.milestone_code);
      return {
        milestoneCode: lp.milestone_code,
        milestoneName: cfg?.name ?? null,
        milestoneType: cfg?.type ?? null,
        status: lp.status,
        sequenceOrder: cfg?.sequence_order ?? null,
        slaHours: cfg?.sla_hours ?? null,
        requiredProof: cfg?.required_proof ?? null,
        paymentRequired: cfg?.payment_required ?? null,
        startedAt: lp.started_at,
        completedAt: lp.completed_at,
        createdAt: lp.created_at,
        updatedAt: lp.updated_at,
        proofDocId: lp.proof_doc_id,
        fileLink: lp.file_link,
        note: lp.note,
        proofs: proofsByMilestone.get(lp.milestone_code) ?? [],
      };
    });
  },

  async getFileSizeSafe(storageKey: string | null) {
    if (!storageKey) return 0;
    try {
      const st = await fs.stat(storageKey);
      return st.size;
    } catch {
      return 0;
    }
  },

  // --- PATCH lead info (tương đương updateLeadInfo trong controller) :contentReference[oaicite:27]{index=27}
  async updateLeadInfo(leadId: string, request: any) {
    const lead = await prisma.leads.findUnique({ where: { id: leadId } });
    if (!lead) throw new Error("Lead not found");

    const data: any = {};
    if (request?.fullName !== undefined) data.full_name = request.fullName;
    if (request?.email !== undefined)
      data.email = request.email?.trim() ? request.email : null;
    if (request?.mbRefId !== undefined) data.mb_ref_id = request.mbRefId;
    if (request?.businessAddress !== undefined)
      data.business_address = request.businessAddress;
    if (request?.businessNameOptions !== undefined)
      data.business_name_options = request.businessNameOptions;
    if (request?.charterCapital !== undefined)
      data.charter_capital = request.charterCapital;
    if (request?.industryNeeds !== undefined)
      data.industry_needs = request.industryNeeds;
    if (request?.assignedToOrg !== undefined)
      data.assigned_to_org = request.assignedToOrg;

    const updatedLead = await prisma.leads.update({
      where: { id: leadId },
      data: { ...data, updated_at: nowDate() },
    });

    const order = await prisma.orders.findFirst({
      where: { lead_id: leadId },
      orderBy: { created_at: "desc" },
    });

    return {
      id: updatedLead.id,
      trackingToken: updatedLead.tracking_token,
      fullName: updatedLead.full_name,
      phone: updatedLead.phone,
      email: updatedLead.email,
      mbRefId: updatedLead.mb_ref_id,
      status: updatedLead.status,
      assignedToOrg: updatedLead.assigned_to_org,
      createdAt: updatedLead.created_at,
      updatedAt: updatedLead.updated_at,
      isDuplicate: updatedLead.is_duplicate,
      businessAddress: updatedLead.business_address,
      businessNameOptions: updatedLead.business_name_options,
      charterCapital: toNumber(updatedLead.charter_capital),
      industryNeeds: updatedLead.industry_needs,
      packageCode: order?.package_code ?? null,
      packageAmount: toNumber(order?.amount ?? order?.total_amount ?? null),
      paymentStatus: order?.payment_status ?? null,
      orderId: order?.id ?? null,
      contractStatus: order?.contract_status ?? null,
      addons: order?.addons ?? [],
    };
  },
};
