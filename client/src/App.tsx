import { useEffect, useRef } from "react";
import { Route, Routes } from "react-router-dom";
import { fetchAppSettings } from "./api/mangaApi.ts";
import { AppHeader } from "./components/AppHeader.tsx";
import HomePage from "./pages/homePage.tsx";
import MangaPage from "./pages/mangaPage.tsx";
import RatingsPage from "./pages/ratingsPage.tsx";
import SettingsPage from "./pages/settingsPage.tsx";
import StatsPage from "./pages/statsPage.tsx";
import { useAppDispatch } from "./store/hooks.ts";
import { checkUpdatesThunk } from "./store/slices/mangaSlice.ts";

function App() {
  const dispatch = useAppDispatch();
  const hasCheckedRef = useRef(false);

  useEffect(() => {
    if (hasCheckedRef.current) {
      return;
    }
    hasCheckedRef.current = true;

    fetchAppSettings()
      .then((settings) => {
        if (settings.autoCheckUpdates) {
          void dispatch(checkUpdatesThunk());
        }
      })
      .catch(() => {
        void dispatch(checkUpdatesThunk());
      });
  }, [dispatch]);

  return (
    <>
      <AppHeader />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/ratings" element={<RatingsPage />} />
        <Route path="/stats" element={<StatsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/manga/:id?" element={<MangaPage />} />
      </Routes>
    </>
  );
}

export default App;
