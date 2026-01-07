import React, { useState, useEffect } from 'react';
import { Table, Button, Space, Card, Drawer, Tag, message, Tooltip } from 'antd';
import { DownloadOutlined, EyeOutlined } from '@ant-design/icons';
import { financeApi } from '../../api/finance';
import dayjs from 'dayjs';

const ReconciliationView = () => {
    const [periods, setPeriods] = useState([]);
    const [loading, setLoading] = useState(false);

    // Detail View State
    const [detailVisible, setDetailVisible] = useState(false);
    const [selectedPeriod, setSelectedPeriod] = useState(null);
    const [detailData, setDetailData] = useState([]);
    const [detailLoading, setDetailLoading] = useState(false);

    const fetchPeriods = async () => {
        setLoading(true);
        try {
            const result = await financeApi.getReconciliationPeriods();
            setPeriods(result.periods || []);
        } catch (error) {
            message.error('Không thể tải danh sách kỳ đối soát');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPeriods();
    }, []);

    const handleExport = async (periodId, partner) => {
        try {
            message.loading('Đang xuất file...', 0.5);

            const blob = await financeApi.exportReconciliation(periodId, partner);
            const url = window.URL.createObjectURL(new Blob([blob]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `doi-soat_${periodId}_${partner}.xlsx`);
            document.body.appendChild(link);
            link.click();
            link.remove();

            message.success('Đã bắt đầu tải xuống');
        } catch (error) {
            message.error('Xuất file thất bại');
        }
    };

    const showDetails = async (period) => {
        if (!period?.id) {
            message.error('Mã kỳ đối soát không hợp lệ');
            return;
        }
        setSelectedPeriod(period);
        setDetailVisible(true);
        setDetailLoading(true);
        try {
            const result = await financeApi.getReconciliationDetails(period.id);
            setDetailData(result.transactions || []);
        } catch (error) {
            message.error('Không thể tải chi tiết');
        } finally {
            setDetailLoading(false);
        }
    };

    const columns = [
        { title: 'Kỳ đối soát', dataIndex: 'name', key: 'name' }, // Show Name (e.g. Kỳ đối soát 2026-01)
        { title: 'Mã kỳ', dataIndex: 'code', key: 'code' },
        { title: 'Số giao dịch', dataIndex: 'transaction_count', key: 'transaction_count' },
        {
            title: 'Tổng doanh thu (Gross)',
            dataIndex: 'total_gross',
            key: 'total_gross',
            render: val => Number(val).toLocaleString() + ' ₫'
        },
        {
            title: 'Thực trả (Net)',
            dataIndex: 'total_net',
            key: 'total_net',
            render: val => <span style={{ color: 'green' }}>{Number(val).toLocaleString() + ' ₫'}</span>
        },
        {
            title: 'Hành động',
            key: 'actions',
            render: (_, record) => (
                <Space>
                    <Tooltip title="Xem chi tiết">
                        <Button icon={<EyeOutlined />} onClick={() => showDetails(record)}>Chi tiết</Button>
                    </Tooltip>
                    <Tooltip title="Xuất báo cáo MISA">
                        <Button icon={<DownloadOutlined />} onClick={() => handleExport(record.id, 'MISA')}>MISA</Button>
                    </Tooltip>
                    <Tooltip title="Xuất báo cáo ULTRA">
                        <Button icon={<DownloadOutlined />} onClick={() => handleExport(record.id, 'ULTRA')}>ULTRA</Button>
                    </Tooltip>
                </Space>
            )
        }
    ];

    const detailColumns = [
        { title: 'Thời gian', dataIndex: 'created_at', key: 'created_at', render: d => dayjs(d).format('DD/MM/YYYY HH:mm') },
        { title: 'Mã đơn hàng', dataIndex: 'order_id', key: 'order_id' },
        { title: 'Đối tác', dataIndex: 'partner_code', key: 'partner_code', render: t => <Tag color={t === 'MISA' ? 'blue' : 'purple'}>{t}</Tag> },
        { title: 'Nội dung', dataIndex: 'item_description', key: 'item_description' },
        { title: 'Gross', dataIndex: 'gross_revenue', key: 'gross_revenue', render: v => Number(v).toLocaleString() },
        { title: 'Net', dataIndex: 'net_payable', key: 'net_payable', render: v => Number(v).toLocaleString() },
    ];

    return (
        <div>
            <div style={{ marginBottom: 16 }}>
                <h2>Danh sách kỳ đối soát</h2>
            </div>
            <Table
                columns={columns}
                dataSource={periods}
                rowKey="id"
                loading={loading}
                locale={{ emptyText: 'Chưa có dữ liệu đối soát' }}
            />

            <Drawer
                title={`Chi tiết: ${selectedPeriod?.name || ''}`}
                width={900}
                onClose={() => setDetailVisible(false)}
                open={detailVisible}
            >
                <Table
                    columns={detailColumns}
                    dataSource={detailData}
                    rowKey="id"
                    loading={detailLoading}
                />
            </Drawer>
        </div>
    );
};

export default ReconciliationView;
