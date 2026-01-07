import { prisma, AllocationType } from "@packages/database";

/**
 * Revenue Splitting Engine
 * FR 7.1: Automatically split order revenue when payment_status = PAID
 */

interface RevenueSplitResult {
    success: boolean;
    transactionIds: string[];
    error?: string;
}

export const revenueSplittingService = {
    /**
     * FR 7.1: Split revenue for an order based on package_items configuration
     * Called when orders.payment_status changes to PAID
     */
    async splitOrderRevenue(
        orderId: string,
        periodId?: string
    ): Promise<RevenueSplitResult> {
        try {
            // 1. Get order details
            const order = await prisma.orders.findUnique({
                where: { id: orderId },
            });

            if (!order) {
                return { success: false, transactionIds: [], error: "Order not found" };
            }

            if (order.payment_status !== "PAID") {
                return {
                    success: false,
                    transactionIds: [],
                    error: "Order is not paid",
                };
            }

            if (!order.package_code) {
                return {
                    success: false,
                    transactionIds: [],
                    error: "Order is missing package_code",
                };
            }

            // 2. Get package_items configuration for this package
            const packageItems = await prisma.package_items.findMany({
                where: {
                    package_code: order.package_code,
                },
                include: {
                    partner: true,
                },
            });

            if (packageItems.length === 0) {
                return {
                    success: false,
                    transactionIds: [],
                    error: `No package_items found for package ${order.package_code}`,
                };
            }

            // 3. Calculate total order amount
            const totalAmount = order.total_amount
                ? Number(order.total_amount)
                : Number(order.amount);

            // 4. Create transaction_ledger entries for each item
            const transactionIds: string[] = [];

            for (const item of packageItems) {
                let grossRevenue: number;

                // Calculate revenue based on allocation_type
                if (item.allocation_type === AllocationType.FIXED) {
                    grossRevenue = Number(item.allocation_value);
                } else if (item.allocation_type === AllocationType.PERCENT) {
                    grossRevenue = totalAmount * Number(item.allocation_value);
                } else {
                    console.error(`Unknown allocation_type: ${item.allocation_type}`);
                    continue;
                }

                // For now, adflex_commission = 0, net_payable = gross_revenue
                // This can be enhanced later with commission rules
                const netPayable = grossRevenue;

                // Auto-generate period_id (YYYY-MM) based on txnDate
                // Format: YYYY-MM
                const txnDate = order.payment_confirmed_at || new Date();
                const periodCode = `${txnDate.getFullYear()}-${String(txnDate.getMonth() + 1).padStart(2, '0')}`;

                // Lookup or Create Period
                // We use a small helper or just inline prisma call
                let period = await prisma.reconciliation_periods.findUnique({
                    where: { code: periodCode }
                });

                if (!period) {
                    // Create new period if not exists
                    const startDate = new Date(txnDate.getFullYear(), txnDate.getMonth(), 1);
                    const endDate = new Date(txnDate.getFullYear(), txnDate.getMonth() + 1, 0); // Last day of month

                    period = await prisma.reconciliation_periods.create({
                        data: {
                            code: periodCode,
                            name: `Kỳ đối soát ${periodCode}`,
                            start_date: startDate,
                            end_date: endDate,
                            status: "OPEN"
                        }
                    });
                }

                // Create transaction ledger entry
                const transaction = await prisma.transaction_ledger.create({
                    data: {
                        period_id: period.id, // Use the UUID from the period
                        order_id: order.id,
                        partner_code: item.beneficiary,
                        item_description: item.item_name,
                        gross_revenue: grossRevenue,
                        adflex_commission: 0, // Default 0 for now
                        net_payable: netPayable,
                    },
                });

                transactionIds.push(transaction.id);
            }

            return {
                success: true,
                transactionIds,
            };
        } catch (error: any) {
            console.error("Error splitting order revenue:", error);
            return {
                success: false,
                transactionIds: [],
                error: error.message,
            };
        }
    },

    /**
     * FR 7.4: Get dashboard data filtered by partner (for partner-specific users)
     */
    async getPartnerDashboard(partnerCode?: string) {
        const where = partnerCode ? { partner_code: partnerCode } : {};

        const totalRevenue = await prisma.transaction_ledger.aggregate({
            where,
            _sum: {
                gross_revenue: true,
                adflex_commission: true,
                net_payable: true,
            },
            _count: {
                id: true,
            },
        });

        const revenueByPartner = await prisma.transaction_ledger.groupBy({
            where,
            by: ["partner_code"],
            _sum: {
                gross_revenue: true,
                net_payable: true,
            },
        });

        return {
            totalRevenue: totalRevenue._sum,
            transactionCount: totalRevenue._count.id,
            revenueByPartner,
            filteredBy: partnerCode || "all",
        };
    },

    /**
     * Check if revenue has already been split for an order
     */
    async isRevenueSplit(orderId: string): Promise<boolean> {
        const count = await prisma.transaction_ledger.count({
            where: { order_id: orderId },
        });
        return count > 0;
    },

    /**
     * FR: Refund Handling
     * If an order is refunded, create a new transaction with NEGATIVE amount.
     * Do NOT delete the original transaction.
     */
    async refundOrderRevenue(orderId: string, reason: string) {

        console.log(`Refund requested for order ${orderId} due to: ${reason}`);
        return { success: true, message: "Refund logic to be implemented" };
    },
};
