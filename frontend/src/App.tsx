import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppLayout } from './components/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentLibraryPage } from './pages/DocumentLibraryPage';
import { DocumentUploadPage } from './pages/DocumentUploadPage';
import { DocumentPreviewPage } from './pages/DocumentPreviewPage';
import { AiChatWorkspacePage } from './pages/AiChatWorkspacePage';
import { SearchPage } from './pages/SearchPage';
import { ChatHistoryPage } from './pages/ChatHistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { VoiceConversationPage } from './pages/VoiceConversationPage';

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/documents" element={<DocumentLibraryPage />} />
                  <Route path="/documents/:id" element={<DocumentPreviewPage />} />
                  <Route path="/upload" element={<DocumentUploadPage />} />
                  <Route path="/assistant" element={<AiChatWorkspacePage />} />
                  <Route path="/assistant/:conversationId" element={<AiChatWorkspacePage />} />
                  <Route path="/voice" element={<VoiceConversationPage />} />
                  <Route path="/search" element={<SearchPage />} />
                  <Route path="/history" element={<ChatHistoryPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/profile" element={<SettingsPage />} />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
