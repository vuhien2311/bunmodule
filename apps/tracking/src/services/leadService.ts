import { prisma } from "@packages/database";
import { Prisma } from "@prisma/client";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function toNumber(value: unknown) {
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

function mapLead(lead: any, order?: any) {
  return {
    id: lead.id,
    trackingToken: lead.tracking_token,
    fullName: lead.full_name,
    phone: lead.phone,
    email: lead.email,
    mbRefId: lead.mb_ref_id,
    status: lead.status,
    assignedToOrg: lead.assigned_to_org,
    createdAt: lead.created_at,
    updatedAt: lead.updated_at,
    isDuplicate: lead.is_duplicate,
    businessAddress: lead.business_address,
    businessNameOptions: lead.business_name_options,
    charterCapital: toNumber(lead.charter_capital),
    industryNeeds: lead.industry_needs,
    packageCode: order?.package_code ?? null,
    packageAmount: toNumber(order?.amount ?? order?.total_amount ?? null),
    paymentStatus: order?.payment_status ?? null,
    orderId: order?.id ?? null,
    contractStatus: order?.contract_status ?? null,
    addons: order?.addons ?? [],
  };
}

async function fetchLatestOrders(leadIds: string[]) {
  if (leadIds.length === 0) return new Map<string, any>();

  const orders = await prisma.orders.findMany({
    where: { lead_id: { in: leadIds } },
    orderBy: { created_at: "desc" },
  });

  const map = new Map<string, any>();
  for (const order of orders) {
    if (!map.has(order.lead_id)) {
      map.set(order.lead_id, order);
    }
  }
  return map;
}

export const leadService = {
  async listLeads(keyword?: string | null) {
    const term = keyword?.trim();

    const where = term
      ? {
          OR: [
            { full_name: { contains: term, mode: "insensitive" } },
            { phone: { contains: term, mode: "insensitive" } },
            ...(UUID_RE.test(term)
              ? [{ id: term }, { tracking_token: term }]
              : []),
          ],
        }
      : undefined;

    const leads = await prisma.leads.findMany({
      where,
      orderBy: { created_at: "desc" },
    });

    const orderMap = await fetchLatestOrders(leads.map((l) => l.id));

    return leads.map((lead) => mapLead(lead, orderMap.get(lead.id)));
  },

  async getLeadDetail(leadId: string) {
    const lead = await prisma.leads.findUnique({ where: { id: leadId } });
    if (!lead) throw new Error("Lead not found");

    const order = await prisma.orders.findFirst({
      where: { lead_id: leadId },
      orderBy: { created_at: "desc" },
    });

    return mapLead(lead, order);
  },
};
