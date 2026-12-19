// client/src/App.tsx
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { SessionProvider } from "./context/SessionContext.js";
import { ThemeProvider } from "./context/ThemeContext.js";
import { AppShell } from "./components/AppShell.js";
import { HomePage } from "./pages/HomePage.js";
import { DashboardPage } from "./pages/DashboardPage.js";
import { MentorPage } from "./pages/MentorPage.js";
import { KnowledgeMapPage } from "./pages/KnowledgeMapPage.js";
import { SecurityPage } from "./pages/SecurityPage.js";
import { RoadmapPage } from "./pages/RoadmapPage.js";
import { ContributionPage } from "./pages/ContributionPage.js";
import { ReadinessPage } from "./pages/ReadinessPage.js";

function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <SessionProvider>
          <AppShell>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/mentor" element={<MentorPage />} />
              <Route path="/knowledge" element={<KnowledgeMapPage />} />
              <Route path="/security" element={<SecurityPage />} />
              <Route path="/roadmap" element={<RoadmapPage />} />
              <Route path="/contribution" element={<ContributionPage />} />
              <Route path="/readiness" element={<ReadinessPage />} />
              <Route path="*" element={<HomePage />} />
            </Routes>
          </AppShell>
        </SessionProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
