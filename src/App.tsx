import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './contexts/AuthContext';
import { AdminLayout } from './pages/admin/AdminLayout';
import { EditionPublicPage } from './pages/EditionPublicPage';
import { HomePage } from './pages/HomePage';
import { PersonalResultPage } from './pages/PersonalResultPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { StandaloneReceivePage } from './pages/StandaloneReceivePage';

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/recevoir/:year" element={<StandaloneReceivePage />} />
            <Route
              path="/recevoir/:year/resultat/:token"
              element={<PersonalResultPage standalone />}
            />
            <Route path="/verset/:year" element={<EditionPublicPage />} />
            <Route path="/mon-verset/:token" element={<PersonalResultPage />} />
            <Route path="/confidentialite" element={<PrivacyPage />} />
            <Route path="/admin/*" element={<AdminLayout />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
