import api from './api';

export const financeApi = {
    // Dashboard
    getDashboard: async (partner) => {
        const params = partner ? { partner } : {};
        const response = await api.get('/api/reports/dashboard', { params });
        return response.data;
    },

    // Reconciliation
    getReconciliationPeriods: async () => {
        const response = await api.get('/api/reports/reconciliation');
        return response.data;
    },

    getReconciliationDetails: async (periodId, partner) => {
        const params = partner ? { partner } : {};
        const response = await api.get(`/api/reports/reconciliation/${periodId}/details`, { params });
        return response.data;
    },

    exportReconciliation: async (periodId, partner) => {
        const params = partner ? { partner } : {};
        const response = await api.get(`/api/reports/export/${periodId}`, {
            params,
            responseType: 'blob', // Important for file download
        });
        return response.data;
    },

    // Package Items Configuration
    getPackageItems: async () => {
        const response = await api.get('/api/package-items');
        return response.data;
    },

    createPackageItem: async (data) => {
        const response = await api.post('/api/package-items', data);
        return response.data;
    },

    updatePackageItem: async (id, data) => {
        const response = await api.put(`/api/package-items/${id}`, data);
        return response.data;
    },

    deletePackageItem: async (id) => {
        const response = await api.delete(`/api/package-items/${id}`);
        return response.data;
    },
};
