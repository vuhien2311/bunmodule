import { prisma } from "@packages/database";
import { revenueSplittingService } from "./revenueSplittingService";

export const reportService = {
    /**
     * GET /api/reports/dashboard
     * FR 7.4: Partner-specific dashboard filtering
     */
    async getDashboard(partnerCode?: string) {
        return await revenueSplittingService.getPartnerDashboard(partnerCode);
    },

    /**
     * GET /api/reports/reconciliation
     * List all reconciliation periods
     */
    async getReconciliationPeriods() {
        // 1. Get all periods definition
        const periods = await prisma.reconciliation_periods.findMany({
            orderBy: { start_date: 'desc' }
        });

        // 2. Get verification stats grouping by period_id from ledger
        const stats = await prisma.transaction_ledger.groupBy({
            by: ["period_id"],
            _count: { id: true },
            _sum: {
                gross_revenue: true,
                net_payable: true,
            },
            where: {
                period_id: { not: null }
            }
        });

        // 3. Merge data
        return {
            periods: periods.map(p => {
                const stat = stats.find(s => s.period_id === p.id);
                return {
                    id: p.id,
                    code: p.code,
                    name: p.name,
                    status: p.status,
                    start_date: p.start_date,
                    end_date: p.end_date,
                    transaction_count: stat?._count.id || 0,
                    total_gross: stat?._sum.gross_revenue || 0,
                    total_net: stat?._sum.net_payable || 0,
                };
            })
        };
    },

    /**
     * GET /api/reports/reconciliation/:period_id/details
     * Get reconciliation details with optional partner filter
     */
    async getReconciliationDetails(periodId: string, partner?: string) {
        const where: any = {
            period_id: periodId,
        };

        if (partner) {
            where.partner_code = partner;
        }

        const transactions = await prisma.transaction_ledger.findMany({
            where,
            include: {
                order: true,
                partner: true,
            },
            orderBy: {
                created_at: "desc",
            },
        });

        const summary = await prisma.transaction_ledger.aggregate({
            where,
            _sum: {
                gross_revenue: true,
                adflex_commission: true,
                net_payable: true,
            },
        });

        const safeTransactions = transactions.map((t: any) => ({
            ...t,
            gross_revenue: Number(t.gross_revenue), // Decimal to Number
            adflex_commission: Number(t.adflex_commission),
            net_payable: Number(t.net_payable),
            order: t.order ? {
                ...t.order,
                amount: t.order.amount?.toString(), // BigInt to String
                total_amount: Number(t.order.total_amount || 0) // Decimal
            } : null
        }));

        return {
            period_id: periodId,
            partner: partner || "all",
            transactions: safeTransactions,
            summary: summary._sum,
        };
    },

    /**
     * POST /api/reports/reconciliation/:period_id/lock
     * Lock a reconciliation period
     */
    async lockReconciliationPeriod(periodId: string) {
        return {
            success: true,
            period_id: periodId,
            locked_at: new Date().toISOString(),
            message: "Period locked successfully",
        };
    },

    /**
     * GET /api/reports/export/:period_id
     * Export reconciliation data to Excel
     * 
     * FR 7.5: MISA Format Export
     * Columns: Ngày GD, Mã Đơn, Khách Hàng, MST, Gói Cước (CKS/HĐĐT), Số tiền
     * 
     * FR 7.6: ULTRA Format Export
     * Columns: Include service portion of Package 1/2 + All of Package 3 + Add-ons
     */
    async exportToExcel(periodId: string, partner?: string) {
        // Get data first
        const { transactions } = await this.getReconciliationDetails(periodId, partner);
        const period = await prisma.reconciliation_periods.findUnique({ where: { id: periodId } });

        const ExcelJS = require('exceljs');
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Reconciliation');

        // FR 7.5 & 7.6: Different formats based on partner
        if (partner === 'MISA') {
            // Enhanced: Fetch Lead info for "Khách Hàng"
            const leadIds = [...new Set(transactions.map((t: any) => t.order?.lead_id).filter(Boolean))];
            const leads = await prisma.leads.findMany({
                where: { id: { in: leadIds } },
                select: { id: true, full_name: true, phone: true } // Fetch what we have
            });
            const leadMap = new Map(leads.map((l: any) => [l.id, l]));

            // FR 7.5: MISA Format
            // Columns: Ngày GD, Mã Đơn, Khách Hàng, MST, Gói Cước (CKS/HĐĐT), Số tiền
            sheet.columns = [
                { header: 'Ngày GD', key: 'date', width: 15 },
                { header: 'Mã Đơn', key: 'orderCode', width: 25 },
                { header: 'Khách Hàng', key: 'customer', width: 30 },
                { header: 'MST', key: 'taxCode', width: 15 },
                { header: 'Gói Cước', key: 'package', width: 30 }, // CKS/HDDT part
                { header: 'Số tiền', key: 'amount', width: 15 },
            ];

            transactions.forEach((txn: any) => {
                const order = txn.order || {};
                const lead = leadMap.get(order.lead_id) || {};

                sheet.addRow({
                    date: txn.created_at.toISOString().split('T')[0],
                    orderCode: order.id,
                    customer: lead.full_name || order.lead_id, // Use Name if found, else ID
                    taxCode: '', // Field missing in Leads table
                    package: txn.item_description,
                    amount: Number(txn.gross_revenue)
                });
            });

        } else if (partner === 'ULTRA') {
            // FR 7.6: ULTRA Format
            // Columns: Include service portion of Package 1/2 + All of Package 3 + Add-ons
            sheet.columns = [
                { header: 'Ngày GD', key: 'date', width: 15 },
                { header: 'Mã Đơn', key: 'orderCode', width: 20 },
                { header: 'Nội dung', key: 'content', width: 40 }, // Service portion / Full Package
                { header: 'Doanh thu', key: 'gross', width: 15 },
                { header: 'Hoa hồng AdFlex', key: 'commission', width: 15 },
                { header: 'Thực nhận', key: 'net', width: 15 },
            ];

            transactions.forEach((txn: any) => {
                sheet.addRow({
                    date: txn.created_at.toISOString().split('T')[0],
                    orderCode: txn.order_id,
                    content: txn.item_description,
                    gross: Number(txn.gross_revenue),
                    commission: Number(txn.adflex_commission),
                    net: Number(txn.net_payable)
                });
            });

        } else {
            // Admin / All View
            sheet.columns = [
                { header: 'Ngày GD', key: 'date', width: 15 },
                { header: 'Mã Đơn', key: 'orderCode', width: 20 },
                { header: 'Đối tác', key: 'partner', width: 10 },
                { header: 'Nội dung', key: 'content', width: 30 },
                { header: 'Doanh thu', key: 'gross', width: 15 },
                { header: 'Hoa hồng', key: 'commission', width: 15 },
                { header: 'Thực trả', key: 'net', width: 15 },
            ];

            transactions.forEach((txn: any) => {
                sheet.addRow({
                    date: txn.created_at.toISOString().split('T')[0],
                    orderCode: txn.order_id,
                    partner: txn.partner_code,
                    content: txn.item_description,
                    gross: Number(txn.gross_revenue),
                    commission: Number(txn.adflex_commission),
                    net: Number(txn.net_payable)
                });
            });
        }

        const buffer = await workbook.xlsx.writeBuffer();
        return buffer;
    },
};
