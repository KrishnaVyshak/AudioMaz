import { useState } from "react";
import { Sidebar, type Page } from "@/components/sidebar";
import { SettingsPage } from "@/pages/settings-page";
import { SplitterPage } from "@/pages/splitter-page";
import { StoreProvider } from "@/state/store";

function App() {
  const [page, setPage] = useState<Page>("splitter");

  return (
    <StoreProvider>
      <div className="flex h-screen overflow-hidden">
        <Sidebar page={page} onNavigate={setPage} />
        <main className="min-w-0 flex-1 animate-fade-in" key={page}>
          {page === "splitter" && <SplitterPage />}
          {page === "settings" && <SettingsPage />}
        </main>
      </div>
    </StoreProvider>
  );
}

export default App;
