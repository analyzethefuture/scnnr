import React, { useState } from 'react';
import { SidebarNav, type NavRoute } from './components/common/SidebarNav';
import { TopBar } from './components/common/TopBar';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { useVaultData } from './hooks/useVaultData';
import { Dashboard } from './pages/Dashboard';
import { ReceiptScanner } from './pages/ReceiptScanner';
import { ReceiptDetails } from './pages/ReceiptDetails';
import { SurveyCenter } from './pages/SurveyCenter';
import { RewardsWallet } from './pages/RewardsWallet';
import { SpendingInsights } from './pages/SpendingInsights';
import { Reports } from './pages/Reports';
import { Settings } from './pages/Settings';

export default function App() {
  const [activeRoute, setActiveRoute] = useState<NavRoute>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
  const [selectedSurveyId, setSelectedSurveyId] = useState<string | null>(null);

  const vault = useVaultData();

  const handleSavedReceipt = async (receiptId: string) => {
    await vault.refresh();
    setSelectedReceiptId(receiptId);
    setActiveRoute('receipts');
  };

  const handleOpenReceipt = (receiptId: string) => {
    setSelectedReceiptId(receiptId);
    setActiveRoute('receipts');
  };

  const handleOpenSurvey = (surveyId: string) => {
    setSelectedSurveyId(surveyId);
    setActiveRoute('surveys');
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <SidebarNav
        activeRoute={activeRoute}
        onNavigate={(r) => {
          setActiveRoute(r);
          if (r !== 'receipts') setSelectedReceiptId(null);
        }}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        availableSurveyCount={vault.summary.surveysAvailable}
        awaitingRewardsCount={vault.summary.rewardsAwaitingRedemption}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeRoute={activeRoute}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={(r) => setActiveRoute(r)}
        />

        <main className="flex-1 px-4 py-6 md:px-8">
          <div className="mx-auto max-w-7xl">
            {activeRoute === 'overview' && (
              <Dashboard
                loading={vault.loading}
                receipts={vault.receipts}
                surveys={vault.surveys}
                rewards={vault.rewards}
                summary={vault.summary}
                defaultCurrency={vault.preferences.defaultCurrency}
                onNavigate={setActiveRoute}
                onSelectReceipt={handleOpenReceipt}
                onOpenSurvey={handleOpenSurvey}
              />
            )}

            {activeRoute === 'scanner' && (
              <ReceiptScanner
                preferences={vault.preferences}
                geminiKeyConfigured={vault.geminiKeyConfigured}
                onSavedReceipt={(id) => void handleSavedReceipt(id)}
              />
            )}

            {activeRoute === 'receipts' && (
              <ReceiptDetails
                receipts={vault.receipts}
                selectedReceiptId={selectedReceiptId}
                onSelectReceipt={setSelectedReceiptId}
                onRefresh={vault.refresh}
                onOpenSurvey={handleOpenSurvey}
                onNavigateScan={() => setActiveRoute('scanner')}
              />
            )}

            {activeRoute === 'surveys' && (
              <SurveyCenter
                surveys={vault.surveys}
                providers={vault.providers}
                preferences={vault.preferences}
                selectedSurveyId={selectedSurveyId}
                onSelectSurvey={setSelectedSurveyId}
                onRefresh={vault.refresh}
              />
            )}

            {activeRoute === 'rewards' && (
              <RewardsWallet
                rewards={vault.rewards}
                onRefresh={vault.refresh}
                onNavigateSurveys={() => setActiveRoute('surveys')}
              />
            )}

            {activeRoute === 'insights' && (
              <SpendingInsights
                summary={vault.summary}
                preferences={vault.preferences}
                geminiKeyConfigured={vault.geminiKeyConfigured}
                onNavigateScan={() => setActiveRoute('scanner')}
              />
            )}

            {activeRoute === 'reports' && (
              <Reports
                receipts={vault.receipts}
                rewards={vault.rewards}
                summary={vault.summary}
              />
            )}

            {activeRoute === 'settings' && (
              <Settings
                preferences={vault.preferences}
                logs={vault.logs}
                geminiKeyConfigured={vault.geminiKeyConfigured}
                companionAvailable={vault.companionAvailable}
                onUpdatePreferences={vault.updatePreferences}
                onRefresh={vault.refresh}
              />
            )}
          </div>
        </main>
      </div>

      <OfflineIndicator />
    </div>
  );
}
