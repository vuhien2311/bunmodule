import React, { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, Select, InputNumber, message, Tag, Popconfirm, Alert } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { financeApi } from '../../api/finance';

const { Option } = Select;

const RevenueConfig = () => {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [editingItem, setEditingItem] = useState(null);
    const [form] = Form.useForm();

    const fetchItems = async () => {
        setLoading(true);
        try {
            const result = await financeApi.getPackageItems();
            setItems(result.package_items || []);
        } catch (error) {
            message.error('Không thể tải cấu hình');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchItems();
    }, []);

    const handleAdd = () => {
        setEditingItem(null);
        form.resetFields();
        setIsModalVisible(true);
    };

    const handleEdit = (record) => {
        setEditingItem(record);
        form.setFieldsValue({
            package_code: record.package_code,
            item_name: record.item_name,
            beneficiary: record.beneficiary,
            allocation_type: record.allocation_type,
            allocation_value: record.allocation_value,
        });
        setIsModalVisible(true);
    };

    const handleDelete = async (id) => {
        try {
            await financeApi.deletePackageItem(id);
            message.success('Đã xóa thành công');
            fetchItems();
        } catch (error) {
            message.error('Xóa thất bại');
        }
    };

    const handleOk = async () => {
        try {
            const values = await form.validateFields();
            if (editingItem) {
                await financeApi.updatePackageItem(editingItem.id, values);
                message.success('Cập nhật thành công');
            } else {
                await financeApi.createPackageItem(values);
                message.success('Tạo mới thành công');
            }
            setIsModalVisible(false);
            fetchItems();
        } catch (error) {
            console.error('Validation failed:', error);
        }
    };

    const columns = [
        { title: 'Mã gói', dataIndex: 'package_code', key: 'package_code' },
        { title: 'Tên hạng mục', dataIndex: 'item_name', key: 'item_name' },
        { title: 'Thụ hưởng', dataIndex: 'beneficiary', key: 'beneficiary', render: t => <Tag color="blue">{t}</Tag> },
        { title: 'Loại phân bổ', dataIndex: 'allocation_type', key: 'allocation_type' },
        {
            title: 'Giá trị',
            dataIndex: 'allocation_value',
            key: 'allocation_value',
            render: (val, record) =>
                record.allocation_type === 'FIXED'
                    ? Number(val).toLocaleString() + ' ₫'
                    : (Number(val) * 100) + '%'
        },
        {
            title: 'Hành động',
            key: 'actions',
            render: (_, record) => (
                <>
                    <Button icon={<EditOutlined />} onClick={() => handleEdit(record)} style={{ marginRight: 8 }} />
                    <Popconfirm title="Bạn có chắc chắn muốn xóa?" onConfirm={() => handleDelete(record.id)} okText="Xóa" cancelText="Hủy">
                        <Button icon={<DeleteOutlined />} danger />
                    </Popconfirm>
                </>
            )
        }
    ];

    return (
        <div>
            <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between' }}>
                <h2>Cấu hình phân chia doanh thu</h2>
                <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}> Thêm quy tắc </Button>
            </div>

            <Table
                columns={columns}
                dataSource={items}
                rowKey="id"
                loading={loading}
                locale={{ emptyText: 'Chưa có cấu hình nào' }}
            />

            <Modal
                title={editingItem ? "Chỉnh sửa quy tắc" : "Thêm quy tắc mới"}
                open={isModalVisible}
                onOk={handleOk}
                onCancel={() => setIsModalVisible(false)}
                okText="Lưu"
                cancelText="Hủy"
            >
                <Form form={form} layout="vertical">
                    <Form.Item name="package_code" label="Mã Gói (Package Code)" rules={[{ required: true, message: 'Vui lòng chọn gói' }]}>
                        <Select disabled={!!editingItem} placeholder="Chọn gói cước">
                            <Option value="GOI_1">GOI_1</Option>
                            <Option value="GOI_2">GOI_2</Option>
                            <Option value="GOI_3">GOI_3</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item name="item_name" label="Tên hạng mục (Item Name)" rules={[{ required: true, message: 'Nhập tên hạng mục' }]}>
                        <Input placeholder="Ví dụ: Gói 2 - CKS Component" />
                    </Form.Item>
                    <Form.Item name="beneficiary" label="Bên thụ hưởng (Partner)" rules={[{ required: true, message: 'Chọn đối tác thụ hưởng' }]}>
                        <Select disabled={!!editingItem} placeholder="Chọn đối tác">
                            <Option value="MISA">MISA</Option>
                            <Option value="ULTRA">ULTRA</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item name="allocation_type" label="Loại phân bổ" rules={[{ required: true }]}>
                        <Select>
                            <Option value="FIXED">Số tiền cố định (FIXED)</Option>
                            <Option value="PERCENT">Phần trăm (PERCENT)</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item name="allocation_value" label="Giá trị (VND hoặc thập phân)" rules={[{ required: true, message: 'Nhập giá trị phân bổ' }]}>
                        <InputNumber style={{ width: '100%' }} formatter={value => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')} parser={value => value.replace(/\$\s?|(,*)/g, '')} />
                    </Form.Item>
                    <Alert message="Lưu ý: Thay đổi CHỈ áp dụng cho các đơn hàng MỚI (Tính bất biến)." type="warning" showIcon style={{ marginTop: 10 }} />
                </Form>
            </Modal>
        </div>
    );
};

export default RevenueConfig;
