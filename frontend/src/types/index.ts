export type ThemePreference = 'light' | 'dark' | 'system';

export type DocumentStatus = 'UPLOADED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export type SummaryType =
  | 'SHORT'
  | 'DETAILED'
  | 'KEY_POINTS'
  | 'IMPORTANT_DATES'
  | 'ENTITIES'
  | 'ACTION_ITEMS'
  | 'RISK_CLAUSES';

export type ChatMode = 'GENERAL' | 'DOCUMENT' | 'AGENT';

export interface UserSummary {
  id: string;
  fullName: string;
  email: string;
  role: string;
  themePreference: ThemePreference;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSeconds: number;
  user: UserSummary;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: string;
  themePreference: ThemePreference;
  storageUsedBytes: number;
  storageQuotaBytes: number;
  documentCount: number;
  createdAt: string;
}

export interface DocumentItem {
  id: string;
  originalFilename: string;
  title: string;
  contentType: string;
  fileSize: number;
  status: DocumentStatus;
  errorMessage: string | null;
  pageCount: number;
  chunkCount: number;
  wordCount: number;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PagedResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}

export interface DocumentPreview {
  id: string;
  title: string;
  originalFilename: string;
  contentType: string;
  pageCount: number;
  wordCount: number;
  chunks: Array<{
    chunkId: string;
    chunkIndex: number;
    pageNumber: number;
    sectionTitle: string | null;
    content: string;
  }>;
}

export interface Citation {
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  sectionTitle: string | null;
  snippet: string;
  similarityScore: number;
}

export interface ChatResponse {
  conversationId: string;
  conversationTitle: string;
  messageId: string;
  answer: string;
  grounded: boolean;
  citations: Citation[];
  tokensUsed: number;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  selectedDocumentIds: string[];
  mode?: ChatMode;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  grounded: boolean;
  citations: Citation[];
  tokensUsed: number;
  createdAt: string;
}

export interface ConversationDetail {
  id: string;
  title: string;
  selectedDocumentIds: string[];
  mode?: ChatMode;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface SummarizeResponse {
  documentId: string;
  documentTitle: string;
  summaryType: SummaryType;
  summary: string;
  citations: Citation[];
  tokensUsed: number;
}

export interface CompareResponse {
  firstDocumentId: string;
  firstDocumentTitle: string;
  secondDocumentId: string;
  secondDocumentTitle: string;
  comparison: string;
  citations: Citation[];
  tokensUsed: number;
}

export interface SearchHit {
  documentId: string;
  documentTitle: string;
  originalFilename: string;
  pageNumber: number;
  sectionTitle: string | null;
  snippet: string;
  similarityScore: number;
}

export interface SemanticSearchResponse {
  query: string;
  totalMatches: number;
  results: SearchHit[];
}

export interface DashboardSummary {
  totalDocuments: number;
  processedDocuments: number;
  processingDocuments: number;
  failedDocuments: number;
  totalQuestionsAsked: number;
  storageUsedBytes: number;
  storageQuotaBytes: number;
  recentDocuments: DocumentItem[];
  recentConversations: ConversationSummary[];
}
