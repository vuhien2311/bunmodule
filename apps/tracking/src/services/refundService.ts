import { prisma } from "@packages/database";

/**
 * Refund Service
 * Part 7: Developer Notes - Refund Handling
 * 
 * IMPORTANT: When refunding, create NEGATIVE entries in transaction_ledger.
 * NEVER delete existing records (immutability principle).
 */

interface RefundResult {
    success: boolean;
    refundTransactionIds: string[];
    error?: string;
}

export const refundService = {
    /**
     * Process a full or partial refund for an order
     * Creates negative amount entries in transaction_ledger
     * 
     * @param orderId - The order to refund
     * @param refundAmount - Optional partial refund amount. If not provided, refunds entire order.
     * @param reason - Reason for refund (for audit trail)
     */
    async processRefund(
        orderId: string,
        refundAmount?: number,
        reason?: string
    ): Promise<RefundResult> {
        try {
            // 1. Get original transaction ledger entries for this order
            const originalTransactions = await prisma.transaction_ledger.findMany({
                where: { order_id: orderId },
            });

            if (originalTransactions.length === 0) {
                return {
                    success: false,
                    refundTransactionIds: [],
                    error: "No transactions found for this order",
                };
            }

            // 2. Calculate total original amount
            const totalOriginal = originalTransactions.reduce(
                (sum, t) => sum + Number(t.gross_revenue),
                0
            );

            // 3. Determine refund ratio (for partial refunds)
            const refundRatio = refundAmount
                ? Math.min(refundAmount / totalOriginal, 1)
                : 1;

            const refundTransactionIds: string[] = [];

            // 4. Create negative entries (proportional to original split)
            for (const original of originalTransactions) {
                const refundGross = Number(original.gross_revenue) * refundRatio * -1;
                const refundCommission =
                    Number(original.adflex_commission) * refundRatio * -1;
                const refundNet = Number(original.net_payable) * refundRatio * -1;

                // Create negative transaction entry
                const refundTransaction = await prisma.transaction_ledger.create({
                    data: {
                        order_id: orderId,
                        period_id: original.period_id,
                        partner_code: original.partner_code,
                        item_description: `REFUND: ${original.item_description}${reason ? ` (${reason})` : ""}`,
                        gross_revenue: refundGross,
                        adflex_commission: refundCommission,
                        net_payable: refundNet,
                        // created_at will be set automatically to now
                    },
                });

                refundTransactionIds.push(refundTransaction.id);
            }

            console.log(
                `✅ Refund processed for order ${orderId}: ${refundTransactionIds.length} negative entries created`
            );

            return {
                success: true,
                refundTransactionIds,
            };
        } catch (error: any) {
            console.error("Error processing refund:", error);
            return {
                success: false,
                refundTransactionIds: [],
                error: error.message,
            };
        }
    },

    /**
     * Get refund history for an order
     * Shows both original and refund transactions
     */
    async getRefundHistory(orderId: string) {
        const allTransactions = await prisma.transaction_ledger.findMany({
            where: { order_id: orderId },
            orderBy: { created_at: "asc" },
        });

        const original = allTransactions.filter(
            (t) => Number(t.gross_revenue) > 0
        );
        const refunds = allTransactions.filter(
            (t) => Number(t.gross_revenue) < 0
        );

        const netAmounts = allTransactions.reduce(
            (acc, t) => {
                const partner = t.partner_code;
                if (!acc[partner]) {
                    acc[partner] = { gross: 0, net: 0 };
                }
                acc[partner].gross += Number(t.gross_revenue);
                acc[partner].net += Number(t.net_payable);
                return acc;
            },
            {} as Record<string, { gross: number; net: number }>
        );

        return {
            order_id: orderId,
            original_transactions: original,
            refund_transactions: refunds,
            net_amounts_by_partner: netAmounts,
            total_refunded:
                refunds.reduce((sum, t) => sum + Number(t.gross_revenue), 0) * -1,
        };
    },
};
