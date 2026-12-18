import { apiClient } from '../lib/api';
import type {
  AuthResponse,
  ChatResponse,
  CompareResponse,
  ConversationDetail,
  ConversationSummary,
  DashboardSummary,
  DocumentItem,
  DocumentPreview,
  DocumentStatus,
  PagedResponse,
  SemanticSearchResponse,
  SummarizeResponse,
  SummaryType,
  ThemePreference,
  UserProfile,
} from '../types';

export const authService = {
  async register(payload: { fullName: string; email: string; password: string }): Promise<AuthResponse> {
    const { data } = await apiClient.post<AuthResponse>('/auth/register', payload);
    return data;
  },
  async login(payload: { email: string; password: string }): Promise<AuthResponse> {
    const { data } = await apiClient.post<AuthResponse>('/auth/login', payload);
    return data;
  },
  async forgotPassword(email: string): Promise<{ message: string }> {
    const { data } = await apiClient.post<{ message: string }>('/auth/forgot-password', { email });
    return data;
  },
  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const { data } = await apiClient.post<{ message: string }>('/auth/reset-password', { token, newPassword });
    return data;
  },
  async logout(): Promise<{ message: string }> {
    const { data } = await apiClient.post<{ message: string }>('/auth/logout');
    return data;
  },
};

export const dashboardService = {
  async getSummary(): Promise<DashboardSummary> {
    const { data } = await apiClient.get<DashboardSummary>('/dashboard/summary');
    return data;
  },
};

export const documentService = {
  async upload(files: File[], onProgress?: (pct: number) => void): Promise<DocumentItem[]> {
    const formData = new FormData();
    files.forEach((f) => formData.append('files', f));
    const { data } = await apiClient.post<DocumentItem[]>('/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    });
    return data;
  },
  async list(params?: { page?: number; size?: number; search?: string; status?: DocumentStatus | '' }): Promise<PagedResponse<DocumentItem>> {
    const { data } = await apiClient.get<PagedResponse<DocumentItem>>('/documents', {
      params: {
        page: params?.page ?? 0,
        size: params?.size ?? 12,
        search: params?.search || undefined,
        status: params?.status || undefined,
      },
    });
    return data;
  },
  async get(id: string): Promise<DocumentItem> {
    const { data } = await apiClient.get<DocumentItem>(`/documents/${id}`);
    return data;
  },
  async preview(id: string): Promise<DocumentPreview> {
    const { data } = await apiClient.get<DocumentPreview>(`/documents/${id}/preview`);
    return data;
  },
  async rename(id: string, title: string): Promise<DocumentItem> {
    const { data } = await apiClient.patch<DocumentItem>(`/documents/${id}`, { title });
    return data;
  },
  async remove(id: string): Promise<void> {
    await apiClient.delete(`/documents/${id}`);
  },
  async retry(id: string): Promise<void> {
    await apiClient.post(`/documents/${id}/retry`);
  },
  async download(id: string, filename: string): Promise<void> {
    const response = await apiClient.get(`/documents/${id}/download`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};

const VOICE_TRANSCRIBE_ENDPOINT =
  import.meta.env.VITE_VOICE_TRANSCRIBE_URL || '/voice/transcribe';

export const voiceService = {
  async transcribe(audio: Blob, language: string): Promise<{ text: string }> {
    const formData = new FormData();
    formData.append('audio', audio, 'voice-recording.webm');
    formData.append('language', language);
    const { data } = await apiClient.post<{ text: string }>(VOICE_TRANSCRIBE_ENDPOINT, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },
};

export const aiService = {
  async chat(payload: { conversationId?: string; question: string; documentIds?: string[]; chatMode?: 'GENERAL' | 'DOCUMENT' | 'AGENT' }): Promise<ChatResponse> {
    const { data } = await apiClient.post<ChatResponse>('/ai/chat', payload);
    return data;
  },
  async summarize(documentId: string, summaryType: SummaryType): Promise<SummarizeResponse> {
    const { data } = await apiClient.post<SummarizeResponse>(`/ai/summarize/${documentId}`, { summaryType });
    return data;
  },
  async compare(payload: { firstDocumentId: string; secondDocumentId: string; focusTopic?: string }): Promise<CompareResponse> {
    const { data } = await apiClient.post<CompareResponse>('/ai/compare', payload);
    return data;
  },
  async search(payload: { query: string; documentIds?: string[]; limit?: number }): Promise<SemanticSearchResponse> {
    const { data } = await apiClient.post<SemanticSearchResponse>('/ai/search', payload);
    return data;
  },
};

export const conversationService = {
  async list(): Promise<ConversationSummary[]> {
    const { data } = await apiClient.get<ConversationSummary[]>('/conversations');
    return data;
  },
  async create(payload?: { title?: string; selectedDocumentIds?: string[] }): Promise<ConversationSummary> {
    const { data } = await apiClient.post<ConversationSummary>('/conversations', payload ?? {});
    return data;
  },
  async get(id: string): Promise<ConversationDetail> {
    const { data } = await apiClient.get<ConversationDetail>(`/conversations/${id}`);
    return data;
  },
  async update(id: string, payload: { title: string; selectedDocumentIds?: string[] }): Promise<ConversationSummary> {
    const { data } = await apiClient.patch<ConversationSummary>(`/conversations/${id}`, payload);
    return data;
  },
  async remove(id: string): Promise<void> {
    await apiClient.delete(`/conversations/${id}`);
  },
};

export const userService = {
  async getProfile(): Promise<UserProfile> {
    const { data } = await apiClient.get<UserProfile>('/users/profile');
    return data;
  },
  async updateProfile(payload: { fullName?: string; themePreference?: ThemePreference }): Promise<UserProfile> {
    const { data } = await apiClient.patch<UserProfile>('/users/profile', payload);
    return data;
  },
  async changePassword(payload: { currentPassword: string; newPassword: string }): Promise<{ message: string }> {
    const { data } = await apiClient.patch<{ message: string }>('/users/change-password', payload);
    return data;
  },
};
