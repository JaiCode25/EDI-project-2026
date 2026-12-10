import { apiClient, API_BASE_URL } from './client';

export const verificationApi = {
  // Convert backend media paths (e.g. "frames/uuid/frame_0001.jpg") to safe streaming URLs
  getMediaUrl(relativePath) {
    if (!relativePath) return '';
    if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
      return relativePath;
    }
    const clean = relativePath.replace(/^\/+/, '');
    return `${API_BASE_URL}/api/media/${clean}`;
  },

  // Health check
  async checkHealth() {
    const res = await apiClient.get('/health');
    return res.data;
  },

  // Orders
  async getOrders() {
    const res = await apiClient.get('/api/orders');
    return res.data?.orders || [];
  },

  async getOrder(orderId) {
    const res = await apiClient.get(`/api/orders/${encodeURIComponent(orderId)}`);
    return res.data;
  },

  async getOrderReferences(orderId) {
    const res = await apiClient.get(`/api/orders/${encodeURIComponent(orderId)}/references`);
    return res.data?.references || [];
  },

  async uploadOrderReference(orderId, file) {
    const formData = new FormData();
    formData.append('files', file);
    const res = await apiClient.post(
      `/api/orders/${encodeURIComponent(orderId)}/references`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
    return res.data;
  },

  // Demo product presets
  async getDemoProducts() {
    const res = await apiClient.get('/api/demo/products');
    return res.data?.products || [];
  },

  // Shipping label & barcode quick analysis
  async analyzeLabelMedia(file, extra = {}) {
    const formData = new FormData();
    formData.append('file', file);
    if (extra.expected_platform) formData.append('expected_platform', extra.expected_platform);
    if (extra.expected_order_id) formData.append('expected_order_id', extra.expected_order_id);
    if (extra.expected_customer_name) formData.append('expected_customer_name', extra.expected_customer_name);
    if (extra.expected_product_name) formData.append('expected_product_name', extra.expected_product_name);
    if (extra.expected_colour) formData.append('expected_colour', extra.expected_colour);
    if (extra.expected_model) formData.append('expected_model', extra.expected_model);
    if (extra.expected_quantity !== undefined && extra.expected_quantity !== null && extra.expected_quantity !== '') {
      formData.append('expected_quantity', String(extra.expected_quantity));
    }
    if (extra.prepared_mode) formData.append('prepared_mode', 'true');

    const res = await apiClient.post('/api/analyze', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  // Intelligent Video Evidence Analysis
  async analyzeVideoEvidence(formData, onProgress) {
    const res = await apiClient.post('/api/video-evidence/analyze', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percentCompleted);
        }
      },
    });
    return res.data;
  },

  async getVideoEvidence(videoId) {
    const res = await apiClient.get(`/api/video-evidence/${encodeURIComponent(videoId)}`);
    return res.data;
  },

  async listVideoEvidence() {
    try {
      const res = await apiClient.get('/api/video-evidence');
      return res.data || [];
    } catch {
      return [];
    }
  },

  // Verification Reports
  async getReports() {
    try {
      const res = await apiClient.get('/api/reports');
      return res.data || [];
    } catch {
      return [];
    }
  },

  async getReport(reportId) {
    const res = await apiClient.get(`/api/reports/${encodeURIComponent(reportId)}`);
    return res.data;
  },

  getReportHtmlUrl(reportId) {
    return `${API_BASE_URL}/api/reports/${encodeURIComponent(reportId)}/html`;
  },

  async generateReport(sessionId) {
    const res = await apiClient.post(`/api/reports/generate/${encodeURIComponent(sessionId)}`);
    return res.data;
  },

  // Complaint Assistant & Email Center
  async getEmailConfig() {
    const res = await apiClient.get('/api/complaints/config');
    return res.data;
  },

  async checkComplaintEligibility(sessionId) {
    const res = await apiClient.get(`/api/complaints/eligibility/${encodeURIComponent(sessionId)}`);
    return res.data;
  },

  async createComplaintDraft(payload) {
    const res = await apiClient.post('/api/complaints/drafts', payload);
    return res.data;
  },

  async createComplaintFromFindings(payload) {
    const res = await apiClient.post('/api/complaints/drafts/from-findings', payload);
    return res.data;
  },

  async listComplaintDrafts(params = {}) {
    const query = new URLSearchParams();
    if (params.status && params.status !== 'all') query.set('status', params.status);
    if (params.search) query.set('search', params.search);
    if (params.verification_session_id) query.set('verification_session_id', params.verification_session_id);
    const qs = query.toString();
    const res = await apiClient.get(`/api/complaints/drafts${qs ? `?${qs}` : ''}`);
    return res.data || [];
  },

  async getComplaintDraft(draftId) {
    const res = await apiClient.get(`/api/complaints/drafts/${encodeURIComponent(draftId)}`);
    return res.data;
  },

  async updateComplaintDraft(draftId, payload) {
    const res = await apiClient.patch(`/api/complaints/drafts/${encodeURIComponent(draftId)}`, payload);
    return res.data;
  },

  async sendComplaintDraft(draftId, confirmed, idempotencyKey = null) {
    const res = await apiClient.post(`/api/complaints/drafts/${encodeURIComponent(draftId)}/send`, {
      confirmed: Boolean(confirmed),
      idempotency_key: idempotencyKey,
    });
    return res.data;
  },
};
