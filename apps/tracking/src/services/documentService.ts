import { prisma } from "@packages/database";
import fs from "node:fs/promises";
import path from "path";

function storageRoot() {
  // lưu dưới working dir của apps/tracking
  return process.env.TRACKING_STORAGE_DIR?.trim() || "storage";
}


async function isPaymentConfirmed(leadId: string) {
  const order = await prisma.orders.findFirst({
    where: { lead_id: leadId },
    orderBy: { created_at: "desc" },
  });

  if (!order) return false;

  const status = String(order.payment_status ?? "").toUpperCase();
  return (
    status === "PAID" ||
    Boolean(order.paid_at || order.payment_confirmed_at)
  );
}

export async function saveUploadedDocument(params: {
  leadId: string; // UUID string
  name: string;
  type?: string | null;
  milestoneCode?: string | null;
  isPublic?: boolean | null;
  file: File;
}) {
  const id = crypto.randomUUID();

  if (params.milestoneCode) {
    const cfg = await prisma.milestone_configs.findUnique({
      where: { code: params.milestoneCode },
    });
    if (cfg?.payment_required) {
      const paid = await isPaymentConfirmed(params.leadId);
      if (!paid) {
        throw new Error("Cần xác nhận thanh toán trước khi upload hồ sơ.");
      }
    }
  }

  const root = storageRoot();
  const safeLead = params.leadId;
  const safeName = params.file.name.replace(/[^\w.\-]+/g, "_");

  // path dạng: storage/<leadId>/<docId>-filename.ext
  const relKey = path
    .join(root, safeLead, `${id}-${safeName}`)
    .replaceAll("\\", "/");

  // đảm bảo folder tồn tại
  await fs.mkdir(path.dirname(relKey), { recursive: true });

  // write file to disk
  const buf = await params.file.arrayBuffer();
  await Bun.write(relKey, new Uint8Array(buf));

  // insert DB
  const doc = await prisma.documents.create({
    data: {
      id,
      lead_id: params.leadId as any, // uuid
      name: params.name,
      type: params.type ?? null,
      milestone_code: params.milestoneCode ?? null,
      storage_key: relKey,
      is_public: params.isPublic ?? false,
      uploaded_at: new Date(),
    },
  });

  return {
    id: doc.id,
    leadId: doc.lead_id,
    name: doc.name,
    type: doc.type,
    milestoneCode: doc.milestone_code,
    storageKey: doc.storage_key,
    isPublic: doc.is_public,
    uploadedAt:
      (doc.uploaded_at as any)?.toISOString?.() ??
      new Date(doc.uploaded_at as any).toISOString(),
  };
}

export async function listDocuments(params: {
  leadId: string; // UUID string
  milestoneCode?: string | null;
  isPublic?: boolean | null;
}) {
  const docs = await prisma.documents.findMany({
    where: {
      lead_id: params.leadId as any,
      milestone_code: params.milestoneCode ?? undefined,
      is_public: params.isPublic ?? undefined,
    },
    orderBy: { uploaded_at: "desc" },
  });

  return docs.map((d) => ({
    id: d.id,
    leadId: d.lead_id,
    name: d.name,
    type: d.type,
    milestoneCode: d.milestone_code,
    storageKey: d.storage_key,
    isPublic: d.is_public,
    uploadedAt:
      (d.uploaded_at as any)?.toISOString?.() ??
      new Date(d.uploaded_at as any).toISOString(),
  }));
}

export async function getDocumentById(docId: string) {
  return prisma.documents.findUnique({ where: { id: docId } });
}

export async function updateDocument(
  docId: string,
  payload: { name?: string | null; type?: string | null; isPublic?: boolean }
) {
  const data: any = {};
  if (payload.name !== undefined) data.name = payload.name ?? null;
  if (payload.type !== undefined) data.type = payload.type ?? null;
  if (payload.isPublic !== undefined) data.is_public = payload.isPublic;

  const updated = await prisma.documents.update({
    where: { id: docId },
    data,
  });

  return {
    id: updated.id,
    leadId: updated.lead_id,
    name: updated.name,
    type: updated.type,
    milestoneCode: updated.milestone_code,
    storageKey: updated.storage_key,
    isPublic: updated.is_public,
    uploadedAt:
      (updated.uploaded_at as any)?.toISOString?.() ??
      new Date(updated.uploaded_at as any).toISOString(),
  };
}
