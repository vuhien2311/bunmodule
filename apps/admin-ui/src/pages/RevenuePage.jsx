import React from 'react';
import { Tabs } from 'antd';
import RevenueDashboard from '../components/revenue/RevenueDashboard';
import ReconciliationView from '../components/revenue/ReconciliationView';
import RevenueConfig from '../components/revenue/RevenueConfig';

const { TabPane } = Tabs;

const RevenuePage = () => {
    return (
        <div style={{ padding: 24 }}>
            <h1>Revenue Splitting System</h1>
            <Tabs defaultActiveKey="1">
                <TabPane tab="Dashboard" key="1">
                    <RevenueDashboard />
                </TabPane>
                <TabPane tab="Reconciliation" key="2">
                    <ReconciliationView />
                </TabPane>
                <TabPane tab="Configuration" key="3">
                    <RevenueConfig />
                </TabPane>
            </Tabs>
        </div>
    );
};

export default RevenuePage;
