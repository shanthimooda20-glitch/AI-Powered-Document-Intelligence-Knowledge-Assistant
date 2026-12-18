import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentUploadPage } from './pages/DocumentUploadPage';
import { AiChatWorkspacePage } from './pages/AiChatWorkspacePage';
import {
  aiService,
  authService,
  conversationService,
  dashboardService,
  documentService,
  userService,
} from './services/apiServices';

vi.mock('./services/apiServices', () => ({
  authService: {
    login: vi.fn(),
    register: vi.fn(),
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
    logout: vi.fn(),
  },
  dashboardService: {
    getSummary: vi.fn(),
  },
  documentService: {
    upload: vi.fn(),
    list: vi.fn(),
    get: vi.fn(),
    preview: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
    retry: vi.fn(),
    download: vi.fn(),
  },
  aiService: {
    chat: vi.fn(),
    summarize: vi.fn(),
    compare: vi.fn(),
    search: vi.fn(),
  },
  conversationService: {
    list: vi.fn(),
    create: vi.fn(),
    get: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
  userService: {
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
    changePassword: vi.fn(),
  },
}));

function renderWithProviders(ui: React.ReactElement, initialEntry = '/') {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

describe('DocuMind AI Frontend', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('submits login form and authenticates user', async () => {
    const user = userEvent.setup();
    vi.mocked(authService.login).mockResolvedValue({
      accessToken: 'jwt-access',
      refreshToken: 'jwt-refresh',
      tokenType: 'Bearer',
      expiresInSeconds: 900,
      user: {
        id: 'u1',
        fullName: 'Alice',
        email: 'alice@documind.ai',
        role: 'USER',
        themePreference: 'light',
      },
    });

    renderWithProviders(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<div>Dashboard Home</div>} />
      </Routes>,
      '/login'
    );

    await user.type(screen.getByLabelText(/Email Address/i), 'alice@documind.ai');
    await user.type(screen.getByLabelText(/Password/i), 'StrongPass!123');
    await user.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(authService.login).toHaveBeenCalledWith({
        email: 'alice@documind.ai',
        password: 'StrongPass!123',
      });
    });
  });

  it('validates and submits registration form', async () => {
    const user = userEvent.setup();
    vi.mocked(authService.register).mockResolvedValue({
      accessToken: 'jwt-access',
      refreshToken: 'jwt-refresh',
      tokenType: 'Bearer',
      expiresInSeconds: 900,
      user: {
        id: 'u2',
        fullName: 'Bob Engineer',
        email: 'bob@documind.ai',
        role: 'USER',
        themePreference: 'system',
      },
    });

    renderWithProviders(
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/" element={<div>Dashboard Home</div>} />
      </Routes>,
      '/register'
    );

    await user.type(screen.getByLabelText(/Full Name/i), 'Bob Engineer');
    await user.type(screen.getByLabelText(/Work Email/i), 'bob@documind.ai');
    await user.type(screen.getByLabelText(/Password/i), 'SecurePass!123');
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(authService.register).toHaveBeenCalledWith({
        fullName: 'Bob Engineer',
        email: 'bob@documind.ai',
        password: 'SecurePass!123',
      });
    });
  });

  it('renders dashboard metrics and recent activity', async () => {
    vi.mocked(userService.getProfile).mockResolvedValue({
      id: 'u1',
      fullName: 'Alice',
      email: 'alice@documind.ai',
      role: 'USER',
      themePreference: 'light',
      storageUsedBytes: 2048,
      storageQuotaBytes: 262144000,
      documentCount: 3,
      createdAt: '2026-12-18T00:00:00Z',
    });

    vi.mocked(dashboardService.getSummary).mockResolvedValue({
      totalDocuments: 4,
      processedDocuments: 3,
      processingDocuments: 1,
      failedDocuments: 0,
      totalQuestionsAsked: 12,
      storageUsedBytes: 204800,
      storageQuotaBytes: 262144000,
      recentDocuments: [
        {
          id: 'd1',
          originalFilename: 'handbook.pdf',
          title: 'Employee Handbook',
          contentType: 'application/pdf',
          fileSize: 102400,
          status: 'COMPLETED',
          errorMessage: null,
          pageCount: 12,
          chunkCount: 24,
          wordCount: 4200,
          processedAt: '2026-12-18T00:00:00Z',
          createdAt: '2026-12-18T00:00:00Z',
          updatedAt: '2026-12-18T00:00:00Z',
        },
      ],
      recentConversations: [
        {
          id: 'c1',
          title: 'Leave policy details',
          selectedDocumentIds: [],
          messageCount: 4,
          createdAt: '2026-12-18T00:00:00Z',
          updatedAt: '2026-12-18T00:00:00Z',
        },
      ],
    });

    renderWithProviders(<DashboardPage />);

    expect(await screen.findByText('Employee Handbook')).toBeInTheDocument();
    expect(screen.getByText('Leave policy details')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('uploads selected document files and shows queued status', async () => {
    const user = userEvent.setup();
    vi.mocked(documentService.upload).mockResolvedValue([
      {
        id: 'd9',
        originalFilename: 'policy.txt',
        title: 'policy',
        contentType: 'text/plain',
        fileSize: 128,
        status: 'COMPLETED',
        errorMessage: null,
        pageCount: 1,
        chunkCount: 1,
        wordCount: 20,
        processedAt: '2026-12-18T00:00:00Z',
        createdAt: '2026-12-18T00:00:00Z',
        updatedAt: '2026-12-18T00:00:00Z',
      },
    ]);

    renderWithProviders(<DocumentUploadPage />);

    const fileInput = screen.getByLabelText(/Select document files/i) as HTMLInputElement;
    const file = new File(['Leave policy content'], 'policy.txt', { type: 'text/plain' });
    await user.upload(fileInput, file);

    expect(screen.getByText('policy.txt')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Start Upload & Processing/i }));

    expect(await screen.findByText(/Upload Queued Successfully/i)).toBeInTheDocument();
    expect(screen.getByText('policy')).toBeInTheDocument();
  });

  it('sends chat question and displays grounded answer with citations', async () => {
    const user = userEvent.setup();
    vi.mocked(conversationService.list).mockResolvedValue([]);
    vi.mocked(documentService.list).mockResolvedValue({
      content: [
        {
          id: 'd1',
          originalFilename: 'handbook.pdf',
          title: 'Employee Handbook',
          contentType: 'application/pdf',
          fileSize: 5000,
          status: 'COMPLETED',
          errorMessage: null,
          pageCount: 5,
          chunkCount: 8,
          wordCount: 1000,
          processedAt: '2026-12-18T00:00:00Z',
          createdAt: '2026-12-18T00:00:00Z',
          updatedAt: '2026-12-18T00:00:00Z',
        },
      ],
      page: 0,
      size: 50,
      totalElements: 1,
      totalPages: 1,
      last: true,
    });
    vi.mocked(aiService.chat).mockResolvedValue({
      conversationId: 'conv-1',
      conversationTitle: 'What is the leave policy?',
      messageId: 'msg-1',
      answer: 'Employees receive 20 paid leave days annually [Employee Handbook, Page 2].',
      grounded: true,
      citations: [
        {
          documentId: 'd1',
          documentTitle: 'Employee Handbook',
          pageNumber: 2,
          sectionTitle: 'Time Off',
          snippet: 'Full-time staff receive 20 paid leave days annually.',
          similarityScore: 0.91,
        },
      ],
      tokensUsed: 145,
      createdAt: '2026-12-18T00:00:00Z',
    });
    vi.mocked(conversationService.get).mockResolvedValue({
      id: 'conv-1',
      title: 'What is the leave policy?',
      selectedDocumentIds: ['d1'],
      createdAt: '2026-12-18T00:00:00Z',
      updatedAt: '2026-12-18T00:00:00Z',
      messages: [
        {
          id: 'u-msg-1',
          role: 'USER',
          content: 'What is the leave policy?',
          grounded: true,
          citations: [],
          tokensUsed: 0,
          createdAt: '2026-12-18T00:00:00Z',
        },
        {
          id: 'msg-1',
          role: 'ASSISTANT',
          content: 'Employees receive 20 paid leave days annually [Employee Handbook, Page 2].',
          grounded: true,
          citations: [
            {
              documentId: 'd1',
              documentTitle: 'Employee Handbook',
              pageNumber: 2,
              sectionTitle: 'Time Off',
              snippet: 'Full-time staff receive 20 paid leave days annually.',
              similarityScore: 0.91,
            },
          ],
          tokensUsed: 145,
          createdAt: '2026-12-18T00:00:00Z',
        },
      ],
    });

    renderWithProviders(
      <Routes>
        <Route path="/assistant" element={<AiChatWorkspacePage />} />
        <Route path="/assistant/:conversationId" element={<AiChatWorkspacePage />} />
      </Routes>,
      '/assistant'
    );

    expect(await screen.findByText('Employee Handbook')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Ask a question/i), 'What is the leave policy?');
    await user.click(screen.getByRole('button', { name: /Send message/i }));

    expect(
      await screen.findByText(/Employees receive 20 paid leave days annually/i)
    ).toBeInTheDocument();
    expect(screen.getByText('Page 2')).toBeInTheDocument();
    expect(screen.getByText(/Relevance: 91%/i)).toBeInTheDocument();
  });
});
