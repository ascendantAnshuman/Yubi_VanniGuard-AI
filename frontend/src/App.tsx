import React, { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Layout } from "./components/Layout";
import { ToastProvider } from "./components/Toast";
import { OverviewDashboard } from "./pages/OverviewDashboard";
import { LiveStreamPage } from "./pages/LiveStreamPage";
import { ConversationAuditor } from "./pages/ConversationAuditor";
import { CallExplorer } from "./pages/CallExplorer";
import { CallDetail } from "./pages/CallDetail";
import { IncidentManagement } from "./pages/IncidentManagement";
import { PolicyManagement } from "./pages/PolicyManagement";
import { InvariantCenter } from "./pages/InvariantCenter";
import { BenchmarksPage } from "./pages/BenchmarksPage";
import { ReportsLogsPage } from "./pages/ReportsLogsPage";
import { SettingsPage } from "./pages/SettingsPage";

const createDefaultQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });

export const AppRoutes: React.FC<{ theme: "light" | "dark"; onToggleTheme: () => void }> = ({
  theme,
  onToggleTheme,
}) => {
  const [queryClient] = useState(() => createDefaultQueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <Layout theme={theme} onToggleTheme={onToggleTheme}>
          <Routes>
            <Route path="/" element={<OverviewDashboard />} />
            <Route path="/stream" element={<LiveStreamPage />} />
            <Route path="/auditor" element={<ConversationAuditor />} />
            <Route path="/calls" element={<CallExplorer />} />
            <Route path="/calls/:callId" element={<CallDetail />} />
            <Route path="/incidents" element={<IncidentManagement />} />
            <Route path="/policies" element={<PolicyManagement />} />
            <Route path="/invariants" element={<InvariantCenter />} />
            <Route path="/benchmarks" element={<BenchmarksPage />} />
            <Route path="/reports" element={<ReportsLogsPage />} />
            <Route path="/settings" element={<SettingsPage theme={theme} onToggleTheme={onToggleTheme} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </ToastProvider>
    </QueryClientProvider>
  );
};

export function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    return (localStorage.getItem("vg_theme") as "light" | "dark") || "light";
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("vg_theme", theme);
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === "light" ? "dark" : "light"));

  return (
    <BrowserRouter>
      <AppRoutes theme={theme} onToggleTheme={toggleTheme} />
    </BrowserRouter>
  );
}

export default App;
