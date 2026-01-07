import { prisma, AllocationType } from "@packages/database";

/**
 * Seed data for Partners (MISA, ULTRA, ADFLEX)
 * Part 6: Acceptance Criteria - Partner Setup
 */
export async function seedPartners() {
    console.log("🌱 Seeding partners...");

    const partners = [
        {
            code: "MISA",
            name: "CTCP MISA",
            tax_code: "0101234567",
            contact_email: "reconciliation@misa.com.vn",
        },
        {
            code: "ULTRA",
            name: "Ultra Services",
            tax_code: "0107654321",
            contact_email: "finance@ultra.vn",
        },
        {
            code: "ADFLEX",
            name: "CTCP ADFLEX Việt Nam",
            tax_code: "0109876543",
            contact_email: "admin@adflex.vn",
        },
    ];

    for (const partner of partners) {
        await prisma.partners.upsert({
            where: { code: partner.code },
            update: partner,
            create: partner,
        });
    }

    console.log("✅ Partners seeded successfully");
}

/**
 * Seed data for Package Items
 * Part 6: Acceptance Criteria - Revenue Allocation Configuration
 * 
 * AC Scenario 1: Package 2 (GOI_2) - 3,000,000đ total
 *   - MISA: 1,000,000đ (CKS Component)
 *   - ULTRA: 2,000,000đ (Service Component)
 * 
 * AC Scenario 2: Package 3 (GOI_3) - 5,000,000đ total
 *   - ULTRA: 5,000,000đ (Full Package)
 *   - MISA: 0đ
 */
export async function seedPackageItems() {
    console.log("🌱 Seeding package items...");

    // First, check if packages exist
    const packages = await prisma.packages.findMany({
        where: {
            code: {
                in: ["GOI_1", "GOI_2", "GOI_3"],
            },
        },
    });

    if (packages.length === 0) {
        console.warn("⚠️  No packages found. Please seed packages first.");
        return;
    }

    const existingPackageCodes = packages.map(p => p.code);

    // Clear existing package items (optional - for clean re-seeding)
    await prisma.package_items.deleteMany({
        where: {
            package_code: {
                in: existingPackageCodes,
            },
        },
    });

    const packageItemsRaw = [
        // ========== Package 1 (GOI_1) ==========
        // Similar structure to Package 2 but different amounts
        {
            package_code: "GOI_1",
            item_name: "Gói 1 - License CKS MISA",
            beneficiary: "MISA",
            allocation_type: AllocationType.FIXED,
            allocation_value: 800000, // 800k
        },
        {
            package_code: "GOI_1",
            item_name: "Gói 1 - Dịch vụ Ultra",
            beneficiary: "ULTRA",
            allocation_type: AllocationType.FIXED,
            allocation_value: 1200000, // 1.2M (total package ~2M)
        },

        // ========== Package 2 (GOI_2) - AC Scenario 1 ==========
        {
            package_code: "GOI_2",
            item_name: "Gói 2 - CKS Component",
            beneficiary: "MISA",
            allocation_type: AllocationType.FIXED,
            allocation_value: 1000000, // 1M
        },
        {
            package_code: "GOI_2",
            item_name: "Gói 2 - Service Component",
            beneficiary: "ULTRA",
            allocation_type: AllocationType.FIXED,
            allocation_value: 2000000, // 2M (total 3M)
        },

        // ========== Package 3 (GOI_3) - AC Scenario 2 ==========
        {
            package_code: "GOI_3",
            item_name: "Gói 3 - Full Package",
            beneficiary: "ULTRA",
            allocation_type: AllocationType.FIXED,
            allocation_value: 5000000, // 5M - All to ULTRA
        },
    ];

    const packageItems = packageItemsRaw.filter(item => existingPackageCodes.includes(item.package_code));

    for (const item of packageItems) {
        await prisma.package_items.create({
            data: {
                package_code: item.package_code,
                item_name: item.item_name,
                beneficiary: item.beneficiary,
                allocation_type: item.allocation_type,
                allocation_value: item.allocation_value,
            },
        });
    }

    console.log(`✅ Package items seeded: ${packageItems.length} items created`);
    if (packageItems.length < packageItemsRaw.length) {
        console.warn(`⚠️  Skipped ${packageItemsRaw.length - packageItems.length} items because their packages do not exist.`);
    }
    console.log("   📦 GOI_1: MISA (800k) + ULTRA (1.2M)");
    console.log("   📦 GOI_2: MISA (1M) + ULTRA (2M) - AC Scenario 1");
    console.log("   📦 GOI_3: ULTRA (5M) - AC Scenario 2");
}

/**
 * Run all revenue splitting seeders
 */
export async function seedRevenueSplitting() {
    await seedPartners();
    await seedPackageItems();
    console.log("🎉 Revenue splitting seed data complete!");
}
