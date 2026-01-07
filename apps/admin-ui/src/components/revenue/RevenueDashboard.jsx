import React, { useState, useEffect } from 'react';
import { Card, Row, Col, Statistic, Select, Spin, Alert } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { financeApi } from '../../api/finance';

const { Option } = Select;

const RevenueDashboard = () => {
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState(null);
    const [partner, setPartner] = useState(undefined); // undefined = All

    const fetchData = async () => {
        setLoading(true);
        try {
            const result = await financeApi.getDashboard(partner);
            setData(result);
        } catch (error) {
            console.error('Failed to fetch dashboard', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [partner]);

    const handlePartnerChange = (value) => {
        setPartner(value === 'ALL' ? undefined : value);
    };

    if (!data && loading) return <Spin tip="Đang tải dữ liệu..." />;

    if (!data) return <Alert message="Không có dữ liệu" type="info" />;

    return (
        <div>
            <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2>Tổng quan doanh thu</h2>
                <div style={{ display: 'flex', gap: 10 }}>
                    <Select defaultValue="ALL" style={{ width: 140 }} onChange={handlePartnerChange}>
                        <Option value="ALL">Tất cả đối tác</Option>
                        <Option value="MISA">MISA</Option>
                        <Option value="ULTRA">ULTRA</Option>
                    </Select>
                    <a onClick={fetchData}><ReloadOutlined /></a>
                </div>
            </div>

            <Row gutter={16}>
                <Col span={8}>
                    <Card>
                        <Statistic
                            title="Tổng doanh thu (Gross)"
                            value={data.totalRevenue?.gross_revenue || 0}
                            precision={0}
                            suffix="₫"
                        />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic
                            title="Thực nhận (Net Payable)"
                            value={data.totalRevenue?.net_payable || 0}
                            precision={0}
                            suffix="₫"
                            valueStyle={{ color: '#3f8600' }}
                        />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic
                            title="Số lượng giao dịch"
                            value={data.transactionCount || 0}
                        />
                    </Card>
                </Col>
            </Row>

            <h3 style={{ marginTop: 24 }}>Chi tiết theo đối tác</h3>
            <Row gutter={16} style={{ marginTop: 16 }}>
                {data.revenueByPartner?.map(p => (
                    <Col span={8} key={p.partner_code}>
                        <Card title={p.partner_code} bordered={false}>
                            <Statistic
                                title="Thực nhận (Net)"
                                value={p._sum?.net_payable || 0}
                                precision={0}
                                suffix="₫"
                            />
                            <div style={{ marginTop: 8, color: '#888' }}>
                                Gross: {(Number(p._sum?.gross_revenue) || 0).toLocaleString()} ₫
                            </div>
                        </Card>
                    </Col>
                ))}
            </Row>
        </div>
    );
};

export default RevenueDashboard;
