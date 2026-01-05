import { prisma } from "@packages/database";

type MilestoneType = "CORE" | "ADDON";

type MilestoneSeed = {
  code: string;
  name: string;
  type: MilestoneType;
  sequence_order: number | null;
  payment_required: boolean;
  required_proof: boolean;
  sla_hours: number;
  min_package_level: number;
};

const SEEDS: MilestoneSeed[] = [
  {
    code: "STEP_CONSULT",
    name: "Tư vấn & Chốt gói",
    type: "CORE",
    sequence_order: 1,
    payment_required: false,
    required_proof: false,
    sla_hours: 24,
    min_package_level: 1,
  },
  {
    code: "STEP_DKDN",
    name: "Đăng ký kinh doanh",
    type: "CORE",
    sequence_order: 2,
    payment_required: true,
    required_proof: true,
    sla_hours: 48,
    min_package_level: 1,
  },
  {
    code: "STEP_MST",
    name: "Mã số thuế",
    type: "CORE",
    sequence_order: 3,
    payment_required: false,
    required_proof: true,
    sla_hours: 48,
    min_package_level: 1,
  },
  {
    code: "STEP_CKS",
    name: "Chữ ký số",
    type: "CORE",
    sequence_order: 4,
    payment_required: false,
    required_proof: true,
    sla_hours: 48,
    min_package_level: 1,
  },
  {
    code: "STEP_HDDT",
    name: "Hóa đơn điện tử",
    type: "CORE",
    sequence_order: 5,
    payment_required: false,
    required_proof: true,
    sla_hours: 48,
    min_package_level: 1,
  },
  {
    code: "STEP_PM_KT",
    name: "PM kế toán",
    type: "CORE",
    sequence_order: 6,
    payment_required: false,
    required_proof: true,
    sla_hours: 72,
    min_package_level: 3,
  },
  {
    code: "STEP_BHXH",
    name: "BHXH",
    type: "CORE",
    sequence_order: 7,
    payment_required: false,
    required_proof: true,
    sla_hours: 72,
    min_package_level: 3,
  },
  {
    code: "STEP_TAX_SVC",
    name: "Dịch vụ thuế",
    type: "CORE",
    sequence_order: 8,
    payment_required: false,
    required_proof: true,
    sla_hours: 72,
    min_package_level: 2,
  },

  // ADDON
  {
    code: "ADDON_ZALO",
    name: "Zalo OA Business",
    type: "ADDON",
    sequence_order: null,
    payment_required: false,
    required_proof: false,
    sla_hours: 72,
    min_package_level: 1,
  },
  {
    code: "ADDON_WEB",
    name: "Khởi tạo Website",
    type: "ADDON",
    sequence_order: null,
    payment_required: false,
    required_proof: false,
    sla_hours: 120,
    min_package_level: 1,
  },
  {
    code: "ADDON_TAX_3M",
    name: "Dịch vụ thuế 3 tháng (Gói 2, 10% commission AdFlex)",
    type: "ADDON",
    sequence_order: null,
    payment_required: false,
    required_proof: false,
    sla_hours: 168,
    min_package_level: 2,
  },
  {
    code: "ADDON_CKS_RENEW",
    name: "Renewable CKS",
    type: "ADDON",
    sequence_order: null,
    payment_required: false,
    required_proof: false,
    sla_hours: 72,
    min_package_level: 1,
  },
  {
    code: "ADDON_HDDT_RENEW",
    name: "Renewable HDDT",
    type: "ADDON",
    sequence_order: null,
    payment_required: false,
    required_proof: false,
    sla_hours: 72,
    min_package_level: 1,
  },
  {
    code: "ADDON_GOOGLE_BUSINESS",
    name: "Tài khoản Google Business",
    type: "ADDON",
    sequence_order: null,
    payment_required: false,
    required_proof: false,
    sla_hours: 72,
    min_package_level: 1,
  },
  {
    code: "ADDON_ZALO_MINIAPP",
    name: "MiniApp Zalo",
    type: "ADDON",
    sequence_order: null,
    payment_required: false,
    required_proof: false,
    sla_hours: 96,
    min_package_level: 1,
  },
];

export async function seedMilestoneConfigs() {
  for (const seed of SEEDS) {
    const existing = await prisma.milestone_configs.findUnique({
      where: { code: seed.code },
    });

    if (!existing) {
      await prisma.milestone_configs.create({ data: seed });
      continue;
    }

    // update-if-changed (y hệt Spring)
    const changed =
      existing.name !== seed.name ||
      existing.type !== seed.type ||
      existing.sequence_order !== seed.sequence_order ||
      existing.payment_required !== seed.payment_required ||
      existing.required_proof !== seed.required_proof ||
      existing.sla_hours !== seed.sla_hours ||
      existing.min_package_level !== seed.min_package_level;

    if (changed) {
      await prisma.milestone_configs.update({
        where: { code: seed.code },
        data: seed,
      });
    }
  }
}
