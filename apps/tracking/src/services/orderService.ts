import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@packages/database";
import { Prisma } from "@prisma/client";
import { notifyPaymentConfirmed } from "./notificationService";
import { revenueSplittingService } from "./revenueSplittingService";

type PaymentStatus = "PENDING" | "PAID";
type ContractStatus = "PENDING" | "SIGNED_HARD_COPY";

const CONTRACT_DIR = process.env.CONTRACT_UPLOAD_DIR ?? "uploads/contracts";
const PUBLIC_BASE_URL =
  process.env.PUBLIC_PAYMENT_BASE_URL ?? "https://portal.adflex.vn";

function nowIso() {
  return new Date().toISOString();
}

function toDecimal(value: any): Prisma.Decimal {
  if (value == null) return new Prisma.Decimal(0);
  if (value instanceof Prisma.Decimal) return value;
  return new Prisma.Decimal(String(value));
}

function normalizeCode(value: any) {
  return String(value ?? "").trim().toUpperCase();
}

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}


async function unlockStepDkdnIfWaitingPayment(leadId: string) {
  const lp = await prisma.lead_progress.findUnique({
    where: {
      lead_id_milestone_code: {
        lead_id: leadId,
        milestone_code: "STEP_DKDN",
      },
    },
  });

  if (!lp) return;

  if (String(lp.status ?? "") !== "WAITING_PAYMENT") return;

  await prisma.lead_progress.update({
    where: {
      lead_id_milestone_code: {
        lead_id: leadId,
        milestone_code: "STEP_DKDN",
      },
    },
    data: {
      status: "IN_PROGRESS",
      started_at: new Date(),
      updated_at: new Date(),
    },
  });
}

function buildVietQrUrl(params: { amount: number; addInfo: string }) {
  // giống Java: hard-code bank info :contentReference[oaicite:5]{index=5}
  const bankId = "mbbank";
  const accountNo = "0915335807";
  const accountName = "CONG TY CO PHAN ADFLEX VIET NAM";
  const template = "compact2";
  const extension = "jpg";

  const qrUrl =
    `https://img.vietqr.io/image/${bankId}-${accountNo}-${template}.${extension}` +
    `?amount=${params.amount}` +
    `&addInfo=${encodeURIComponent(params.addInfo)}` +
    `&accountName=${encodeURIComponent(accountName)}`;

  return qrUrl;
}

export const orderService = {
  async getById(orderId: string) {
    const order = await prisma.orders.findUnique({ where: { id: orderId } });
    if (!order) throw new Error(`Order not found: ${orderId}`);
    return order;
  },

  async confirmPayment(orderId: string, confirmedByUserId?: string) {
    const order = await this.getById(orderId);

    if ((order.payment_status ?? "PENDING") === "PAID") {
      await unlockStepDkdnIfWaitingPayment(order.lead_id);
      await this.checkIfBothConfirmedAndTrigger(order);
      return order;
    }

    let confirmedByUuid: string | null = null;
    if (confirmedByUserId) {
      const user = await prisma.user.findUnique({
        where: { username: confirmedByUserId },
      });
      confirmedByUuid = user?.id ?? null;
    }

    const updated = await prisma.orders.update({
      where: { id: orderId },
      data: {
        payment_status: "PAID",
        payment_confirmed_at: new Date(),
        // Java đang hard-code UUID 0000... :contentReference[oaicite:6]{index=6}
        payment_confirmed_by: confirmedByUuid,
        updated_at: new Date(),
      },
    });

    try {
      const lead = await prisma.leads.findUnique({
        where: { id: updated.lead_id },
        select: { full_name: true, phone: true },
      });
      const addons = Array.isArray(updated.addons)
        ? updated.addons.map((x) => String(x))
        : [];
      if (lead) {
        await notifyPaymentConfirmed({
          leadId: updated.lead_id,
          phone: lead.phone ?? null,
          name: lead.full_name ?? null,
          packageCode: updated.package_code ?? "NO_PACKAGE",
          addons,
        });
      }
    } catch (err) {
      console.warn("Failed to send payment confirmed notification", err);
    }

    // FR 7.1: Revenue Splitting Engine - Auto-split when payment_status = PAID
    try {
      const alreadySplit = await revenueSplittingService.isRevenueSplit(orderId);
      if (!alreadySplit) {
        const splitResult = await revenueSplittingService.splitOrderRevenue(orderId);
        if (splitResult.success) {
          console.log(`✅ Revenue split complete for order ${orderId}: ${splitResult.transactionIds.length} transactions created`);
        } else {
          console.error(`⚠️ Revenue split failed for order ${orderId}:`, splitResult.error);
        }
      }
    } catch (err) {
      console.error("Failed to split revenue:", err);
    }

    await unlockStepDkdnIfWaitingPayment(updated.lead_id);
    await this.checkIfBothConfirmedAndTrigger(updated);

    return updated;
  },

  async confirmContract(orderId: string) {
    const order = await this.getById(orderId);

    if ((order.contract_status ?? "PENDING") === "SIGNED_HARD_COPY") {
      throw new Error("Contract already confirmed");
    }

    const updated = await prisma.orders.update({
      where: { id: orderId },
      data: {
        contract_status: "SIGNED_HARD_COPY",
        updated_at: new Date(),
      },
    });

    await this.checkIfBothConfirmedAndTrigger(updated);

    return updated;
  },

  async getPublicOrderByToken(token: string) {
    const order = await prisma.orders.findUnique({
      where: { public_token: token },
    });
    if (!order) throw new Error("Invalid or expired payment link");
    return order;
  },

  generatePublicPaymentInfo(order: any) {
    const totalAmount =
      order.total_amount != null
        ? Number(order.total_amount)
        : order.amount != null
          ? Number(order.amount)
          : 0;

    const addInfo = `Thanh toan HD ${order.lead_id}`;
    const qrCodeUrl = buildVietQrUrl({
      amount: Math.trunc(totalAmount),
      addInfo,
    });

    return {
      orderId: order.id,
      leadId: order.lead_id,
      packageCode: order.package_code,
      addons: order.addons ?? [],
      totalAmount: order.total_amount ?? order.amount ?? 0,
      paymentStatus: order.payment_status,
      qrCodeUrl,
      paymentLink: `${PUBLIC_BASE_URL}/pay/${order.public_token}`,
    };
  },

  async getPublicPaymentInfoByOrderId(orderId: string) {
    const order = await this.getById(orderId);
    return this.generatePublicPaymentInfo(order);
  },

  async createRenewalOrder(leadId: string, addons: string[]) {
    const addonCodes = (addons ?? [])
      .map(normalizeCode)
      .filter((code) => code);
    if (addonCodes.length === 0) {
      throw new Error("Missing renewal addons");
    }

    let total = new Prisma.Decimal(0);
    for (const code of addonCodes) {
      const pkg = await prisma.packages.findUnique({ where: { code } });
      if (!pkg) throw new Error(`Invalid package code: ${code}`);
      total = total.add(toDecimal(pkg.price));
    }

    const orderId = crypto.randomUUID();
    const publicToken = crypto.randomUUID();

    const order = await prisma.orders.create({
      data: {
          id: orderId,
          lead_id: leadId,
          package_code: null,
          addons: addonCodes as any,
          public_token: publicToken,
          payment_status: "PENDING",
          contract_status: "PENDING",
          total_amount: total,
          amount: BigInt(total.toFixed(0)),
          renewal_status: "NONE",
          created_at: new Date(),
          updated_at: new Date(),
        },
      });

    return order;
  },

  async uploadContractScan(orderId: string, file: File, uploadedBy: string) {
    // validate pdf (giống Java: chỉ nhận pdf) :contentReference[oaicite:7]{index=7}
    if (!file || file.size === 0) throw new Error("File rỗng");
    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      throw new Error("Chỉ chấp nhận file PDF");
    }

    const order = await this.getById(orderId);

    await ensureDir(CONTRACT_DIR);

    const originalFilename = file.name;
    const fileName = `contract_order_${orderId}_${Date.now()}.pdf`;
    const filePath = path.join(CONTRACT_DIR, fileName);

    const buf = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(filePath, buf);

    const fileLink = `/uploads/contracts/${fileName}`;

    // cố gắng tạo record documents (giống Java, fail thì không chặn upload) :contentReference[oaicite:8]{index=8}
    let documentId: string | null = null;
    try {
      const leadUuid = order.lead_id; // Java: UUID.fromString(order.getLeadId()) :contentReference[oaicite:9]{index=9}
      const saved = await prisma.documents.create({
        data: {
          id: crypto.randomUUID(),
          lead_id: leadUuid,
          name: originalFilename,
          type: "CONTRACT",
          milestone_code: null,
          storage_key: path.resolve(filePath),
          is_public: true,
          uploaded_at: new Date(),
        },
      });
      documentId = saved.id;
    } catch (e) {
      console.error(
        "Failed to save contract document record for order",
        orderId,
        e
      );
    }

    return {
      fileLink,
      message: "Upload hợp đồng thành công",
      ...(documentId ? { documentId } : {}),
    };
  },

  async checkIfBothConfirmedAndTrigger(order: any) {
    const paymentStatus: PaymentStatus = (order.payment_status ??
      "PENDING") as any;
    const contractStatus: ContractStatus = (order.contract_status ??
      "PENDING") as any;

    if (paymentStatus !== "PAID" || contractStatus !== "SIGNED_HARD_COPY")
      return;

    const leadId = order.lead_id;

    // Java: unlock STEP_DKDN nếu chưa completed :contentReference[oaicite:10]{index=10}
    const lp = await prisma.lead_progress.findUnique({
      where: {
        // Prisma có @@unique([lead_id, milestone_code]) :contentReference[oaicite:11]{index=11}
        lead_id_milestone_code: {
          lead_id: leadId,
          milestone_code: "STEP_DKDN",
        },
      },
    });

    if (lp && lp.status !== "COMPLETED") {
      await prisma.lead_progress.update({
        where: {
          lead_id_milestone_code: {
            lead_id: leadId,
            milestone_code: "STEP_DKDN",
          },
        },
        data: {
          status: "IN_PROGRESS",
          started_at: new Date(),
          updated_at: new Date(),
        },
      });
    }

    console.log(
      `✅ Both payment & contract confirmed → Trigger full workflow for lead ${leadId}`
    );
  },
};
