import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private baseUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getJobs(status: 'ALL' | 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' = 'OPEN') {
    return this.http.get<any[]>(`${this.baseUrl}/jobs?status=${encodeURIComponent(status)}`);
  }

  getMyAssignedJobs(status: 'ALL' | 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' = 'ALL') {
    return this.http.get<any[]>(`${this.baseUrl}/jobs/assigned/me?status=${encodeURIComponent(status)}`);
  }

  getTools() {
    return this.http.get<any[]>(`${this.baseUrl}/tools`);
  }

  getTaskerCategories() {
    return this.http.get<any[]>(`${this.baseUrl}/taskers/categories`);
  }

  getTaskers(params: {
    category?: string;
    search?: string;
    city?: string;
    parish?: string;
    availability?: string;
    availability_window?: string;
    max_radius_km?: number;
    sort?: string;
  } = {}) {
    const query = new URLSearchParams();
    if (params.category) query.set('category', params.category);
    if (params.search) query.set('search', params.search);
    if (params.city) query.set('city', params.city);
    if (params.parish) query.set('parish', params.parish);
    if (params.availability) query.set('availability', params.availability);
    if (params.availability_window) query.set('availability_window', params.availability_window);
    if (params.max_radius_km !== undefined && params.max_radius_km !== null) query.set('max_radius_km', String(params.max_radius_km));
    if (params.sort) query.set('sort', params.sort);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return this.http.get<any[]>(`${this.baseUrl}/taskers${suffix}`);
  }

  getTaskerById(id: number) {
    return this.http.get<any>(`${this.baseUrl}/taskers/${id}`);
  }

  getMyTaskerProfile() {
    return this.http.get<any>(`${this.baseUrl}/taskers/me/profile`);
  }

  updateMyTaskerProfile(payload: {
    bio: string;
    hourly_rate: number;
    avatar_url?: string;
    city?: string;
    parish?: string;
    service_radius_km?: number;
    availability?: string;
    availability_windows?: string[];
    category_ids: number[];
  }) {
    return this.http.put<any>(`${this.baseUrl}/taskers/me/profile`, payload);
  }

  getMyCustomerProfile() {
    return this.http.get<any>(`${this.baseUrl}/customers/me/profile`);
  }

  updateMyCustomerProfile(payload: { avatar_url?: string; city?: string; parish?: string }) {
    return this.http.put<any>(`${this.baseUrl}/customers/me/profile`, payload);
  }

  sendMessage(message: string) {
    return this.http.post<{ reply: string }>(`${this.baseUrl}/chat`, { message });
  }

  streamMessage(message: string): EventSource {
    const token = localStorage.getItem('token') || '';
    const url = `${this.baseUrl}/chat/stream?message=${encodeURIComponent(message)}&token=${encodeURIComponent(token)}`;
    return new EventSource(url);
  }

  addJob(job: {
    title: string;
    description: string;
    budget: number;
    location?: string;
    preferred_date?: string;
    preferred_time_window?: string;
  }) {
    return this.http.post(`${this.baseUrl}/jobs`, job);
  }

  getMyJobs(status: 'ALL' | 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' = 'ALL') {
    return this.http.get<any[]>(`${this.baseUrl}/jobs/my?status=${encodeURIComponent(status)}`);
  }

  updateJobStatus(jobId: number, status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED') {
    return this.http.patch<any>(`${this.baseUrl}/jobs/${jobId}/status`, { status });
  }

  updateJobBudget(jobId: number, budget: number) {
    return this.http.patch<any>(`${this.baseUrl}/jobs/${jobId}/budget`, { budget });
  }

  addTool(tool: { name: string; description: string; price: number; type: 'RENT' | 'SALE'; image_url?: string }) {
    return this.http.post(`${this.baseUrl}/tools`, tool);
  }

  getJobById(id: number) {
    return this.http.get(`${this.baseUrl}/jobs/${id}`);
  }

  applyToJob(jobId: number, payload: { message?: string } = {}) {
    return this.http.post<any>(`${this.baseUrl}/jobs/${jobId}/apply`, payload);
  }

  withdrawJobApplication(jobId: number) {
    return this.http.post<any>(`${this.baseUrl}/jobs/${jobId}/withdraw`, {});
  }

  acceptJob(jobId: number) {
    return this.http.post<any>(`${this.baseUrl}/jobs/${jobId}/accept`, {});
  }

  getMyJobApplication(jobId: number) {
    return this.http.get<any>(`${this.baseUrl}/jobs/${jobId}/my-application`);
  }

  getJobApplications(jobId: number) {
    return this.http.get<any[]>(`${this.baseUrl}/jobs/${jobId}/applications`);
  }

  hireTasker(jobId: number, taskerId: number) {
    return this.http.post<any>(`${this.baseUrl}/jobs/${jobId}/hire`, { tasker_id: taskerId });
  }

  getToolById(id: number) {
    return this.http.get(`${this.baseUrl}/tools/${id}`);
  }

  createConversation(payload: { job_id?: number; tool_id?: number; seller_id?: number; buyer_id?: number; other_user_id?: number }) {
    return this.http.post<any>(`${this.baseUrl}/messages/conversations`, payload);
  }

  getInbox(userId: number) {
    return this.http.get<any[]>(`${this.baseUrl}/messages/inbox/${userId}`);
  }

  getConversationMessages(conversationId: number) {
    return this.http.get<any[]>(`${this.baseUrl}/messages/conversations/${conversationId}`);
  }

  sendConversationMessage(conversationId: number, payload: { message: string }) {
    return this.http.post(`${this.baseUrl}/messages/conversations/${conversationId}`, payload);
  }

  getNotifications() {
    return this.http.get<any[]>(`${this.baseUrl}/notifications`);
  }

  getTaskerReviews(taskerId: number) {
    return this.http.get<any[]>(`${this.baseUrl}/reviews/tasker/${taskerId}`);
  }

  getJobReview(jobId: number) {
    return this.http.get<any>(`${this.baseUrl}/reviews/job/${jobId}`);
  }

  submitJobReview(jobId: number, payload: { rating: number; comment?: string }) {
    return this.http.post<any>(`${this.baseUrl}/reviews/${jobId}`, payload);
  }

  getNotificationUnreadCount() {
    return this.http.get<{ count: number }>(`${this.baseUrl}/notifications/unread-count`);
  }

  markNotificationRead(id: number) {
    return this.http.patch<any>(`${this.baseUrl}/notifications/${id}/read`, {});
  }

  markAllNotificationsRead() {
    return this.http.patch<any>(`${this.baseUrl}/notifications/read-all`, {});
  }

  uploadFile(file: File) {
    const formData = new FormData();
    formData.append('image', file);
    return this.http.post<{ url: string }>(`${this.baseUrl}/upload`, formData);
  }

  createPaymentIntent(jobId: number) {
    return this.http.post<any>(`${this.baseUrl}/payments/create-intent`, { jobId });
  }

  confirmPayment(paymentIntentId: string) {
    return this.http.post<any>(`${this.baseUrl}/payments/confirm`, { paymentIntentId });
  }

  getPaymentStatus(jobId: number) {
    return this.http.get<{status: string | null}>(`${this.baseUrl}/payments/job/${jobId}`);
  }

  releasePayment(jobId: number) {
    return this.http.post<any>(`${this.baseUrl}/payments/release/${jobId}`, {});
  }

  withdrawBalance() {
    return this.http.post<any>(`${this.baseUrl}/payments/withdraw`, {});
  }

  submitReport(payload: { job_id: number; reported_user_id: number; reason: string; details?: string }) {
    return this.http.post<any>(`${this.baseUrl}/reports`, payload);
  }

  getAdminReports() {
    return this.http.get<any[]>(`${this.baseUrl}/reports`);
  }

  updateReport(reportId: number, payload: { status: string; admin_notes?: string }) {
    return this.http.patch<any>(`${this.baseUrl}/reports/${reportId}`, payload);
  }

  suspendUser(reportId: number) {
    return this.http.post<any>(`${this.baseUrl}/reports/${reportId}/suspend`, {});
  }

  getAdminReviews() {
    return this.http.get<any[]>(`${this.baseUrl}/reviews/all`);
  }

  forgotPassword(email: string) {
    return this.http.post<any>(`${this.baseUrl}/users/forgot-password`, { email });
  }

  resetPassword(token: string, newPassword: string) {
    return this.http.post<any>(`${this.baseUrl}/users/reset-password`, { token, newPassword });
  }

  getPendingTaskers() {
    return this.http.get<any[]>(`${this.baseUrl}/users/pending-taskers`);
  }

  approveTasker(id: number) {
    return this.http.patch<any>(`${this.baseUrl}/users/approve/${id}`, {});
  }

  rejectTasker(id: number) {
    return this.http.patch<any>(`${this.baseUrl}/users/reject/${id}`, {});
  }
}

