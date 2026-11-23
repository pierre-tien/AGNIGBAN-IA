import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { I18nProvider } from './i18n';
import { AuthProvider } from './authContext';
import { PlatformConfigProvider } from './platformConfigContext';
import { VoiceProvider } from './voiceContext';
import { Layout } from './components/Layout';
import { VoiceAssistant } from './components/VoiceAssistant';
import { MapWorkspace } from './pages/MapWorkspace';
import { TerritoriesDirectory } from './pages/TerritoriesDirectory';
import { TerritoryDetail } from './pages/TerritoryDetail';
import { ComparePage } from './pages/ComparePage';
import { AssistantPage } from './pages/AssistantPage';
import { SourcesPage } from './pages/SourcesPage';
import { AccountPage } from './pages/AccountPage';
import { AdminControlCenter } from './pages/AdminControlCenter';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
      refetchOnWindowFocus: false
    }
  }
});

export default function App() {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <AuthProvider>
            <PlatformConfigProvider>
              <BrowserRouter>
                <VoiceProvider>
                  {gmpQuotaExceeded && (
                    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
                      <span>
                        Google Maps Platform quota reached. If you are the app owner, visit{' '}
                        <a
                          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline font-semibold text-amber-950 hover:text-amber-800"
                        >
                          maps developer site
                        </a>{' '}
                        for instructions to update your account.
                      </span>
                    </div>
                  )}
                  <Layout>
                    <Routes>
                      <Route path="/" element={<MapWorkspace />} />
                      <Route path="/territoires" element={<TerritoriesDirectory />} />
                      <Route path="/territoire/:code" element={<TerritoryDetail />} />
                      <Route path="/comparateur" element={<ComparePage />} />
                      <Route path="/assistant" element={<AssistantPage />} />
                      <Route path="/sources" element={<SourcesPage />} />
                      <Route path="/compte" element={<AccountPage />} />
                      <Route path="/admin" element={<AdminControlCenter />} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Layout>
                  <VoiceAssistant />
                </VoiceProvider>
              </BrowserRouter>
            </PlatformConfigProvider>
          </AuthProvider>
        </I18nProvider>
      </QueryClientProvider>
    </MotionConfig>
  );
}
