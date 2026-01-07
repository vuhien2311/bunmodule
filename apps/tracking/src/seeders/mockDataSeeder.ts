import { prisma } from "@packages/database";
import { revenueSplittingService } from "../services/revenueSplittingService";

/**
 * Mock Data Seeder
 * Creates realistic test data for Revenue Splitting System
 */
export async function seedMockData() {
    console.log("🌱 START: Seeding Mock Data...");

    // 1. Ensure Lead exists
    let lead = await prisma.leads.findFirst({ where: { phone: "0999888777" } });
    if (!lead) {
        lead = await prisma.leads.create({
            data: {
                id: `mock-lead-${Date.now()}`,
                full_name: "Nguyễn Văn Test",
                phone: "0999888777",
                email: "test_mock@example.com",
                status: "NEW",
            },
        });
        console.log("   - Created Mock Lead");
    }

    // 2. Create Orders for each scenario

    // Scenario 1: GOI_2 (3M) - Should split MISA 1M / ULTRA 2M
    const order2 = await prisma.orders.create({
        data: {
            id: `mock-order-goi2-${Date.now()}`,
            lead_id: lead.id,
            package_code: "GOI_2",
            total_amount: 3000000,
            amount: 3000000,
            payment_status: "PAID", // Already paid
            payment_confirmed_at: new Date(),
            created_at: new Date(),
            updated_at: new Date(),
        },
    });
    console.log("   - Created Order GOI_2 (3,000,000d)");

    // Scenario 2: GOI_3 (5M) - Should split ULTRA 5M
    const order3 = await prisma.orders.create({
        data: {
            id: `mock-order-goi3-${Date.now()}`,
            lead_id: lead.id,
            package_code: "GOI_3",
            total_amount: 5000000,
            amount: 5000000,
            payment_status: "PAID",
            payment_confirmed_at: new Date(),
            created_at: new Date(),
            updated_at: new Date(),
        },
    });
    console.log("   - Created Order GOI_3 (5,000,000d)");

    // Scenario 3: GOI_1 (2M) - Older date (Last Month)
    const lastMonth = new Date();
    lastMonth.setMonth(lastMonth.getMonth() - 1);

    const order1 = await prisma.orders.create({
        data: {
            id: `mock-order-goi1-${Date.now()}`,
            lead_id: lead.id,
            package_code: "GOI_1",
            total_amount: 2000000,
            amount: 2000000,
            payment_status: "PAID",
            payment_confirmed_at: lastMonth,
            created_at: lastMonth,
            updated_at: lastMonth,
        },
    });
    console.log("   - Created Order GOI_1 (2,000,000d) - Last Month");

    // 3. Trigger Revenue Allocation Implementation
    console.log("   🔄 Processing Revenue Splits...");

    await revenueSplittingService.splitOrderRevenue(order2.id); // Current Month
    await revenueSplittingService.splitOrderRevenue(order3.id); // Current Month

    // For last month order, we need to manually update created_at after split
    // because splitOrderRevenue uses NOW()
    const split1 = await revenueSplittingService.splitOrderRevenue(order1.id);
    if (split1.success) {
        await prisma.transaction_ledger.updateMany({
            where: { order_id: order1.id },
            data: { created_at: lastMonth }
        });
    }

    console.log("✅ Mock Data Seeding Complete!");
    console.log("   👉 Go to Admin UI > Revenue to see the data.");
}
