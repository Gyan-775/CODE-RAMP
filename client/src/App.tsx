// client/src/App.tsx
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { SessionProvider } from "./context/SessionContext.js";
import { Sidebar } from "./components/Sidebar.js";
import { HomePage } from "./pages/HomePage.js";
import { DashboardPage } from "./pages/DashboardPage.js";
import { MentorPage } from "./pages/MentorPage.js";
import { KnowledgeMapPage } from "./pages/KnowledgeMapPage.js";
import { SecurityPage } from "./pages/SecurityPage.js";
import { RoadmapPage } from "./pages/RoadmapPage.js";
import { ContributionPage } from "./pages/ContributionPage.js";
import { ReadinessPage } from "./pages/ReadinessPage.js";

function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 flex flex-col overflow-hidden">
        {children}
      </main>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Layout>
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
        </Layout>
      </SessionProvider>
    </BrowserRouter>
  );
}

export default App;
