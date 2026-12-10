import Projects, { Join } from "./pages/Projects";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { useEffect, useLayoutEffect } from "react";
import MyDiagrams from "./pages/MyDiagrams";
import TeamEditor from "./pages/TeamEditor";
import Editor from "./pages/Editor";
import BugReport from "./pages/BugReport";
import Templates from "./pages/Templates";
import Login from "./pages/Login";
import { refreshSession } from "./api/session";
import SettingsContextProvider from "./context/SettingsContext";
import NotFound from "./pages/NotFound";
import MigrationBanner, { isLegacyHost } from "./components/MigrationBanner";

export default function App() {
  useEffect(() => {
    refreshSession();
    window.addEventListener("focus", refreshSession);
    window.addEventListener("drawdb-session-expired", refreshSession);
    return () => {
      window.removeEventListener("focus", refreshSession);
      window.removeEventListener("drawdb-session-expired", refreshSession);
    };
  }, []);
  const routes = (
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/login" element={<Login />} />
      <Route
        path="/admin"
        element={
          <Login>
            <Projects system />
          </Login>
        }
      />
      <Route
        path="/projects"
        element={
          <Login>
            <Projects />
          </Login>
        }
      />
      <Route path="/join" element={<Join />} />
      <Route path="/diagrams" element={<MyDiagrams />} />
      <Route path="/editor" element={<EditorEntry />} />
      <Route
        path="/editor/team/:id"
        element={
          <Login>
            <TeamEditor />
          </Login>
        }
      />
      <Route path="/editor/diagrams/:id" element={<Editor />} />
      <Route path="/editor/templates/:id" element={<Editor />} />
      <Route path="/bug-report" element={<BugReport />} />
      <Route path="/templates" element={<Templates />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );

  return (
    <BrowserRouter>
      <SettingsContextProvider>
        <RestoreScroll />
        {isLegacyHost() ? (
          <div className="h-full flex flex-col">
            <MigrationBanner />
            <div className="flex-1 min-h-0">{routes}</div>
          </div>
        ) : (
          routes
        )}
      </SettingsContextProvider>
    </BrowserRouter>
  );
}

function RestoreScroll() {
  const location = useLocation();
  useLayoutEffect(() => {
    window.scroll(0, 0);
  }, [location.pathname]);
  return null;
}

function EditorEntry() {
  const location = useLocation();
  return new URLSearchParams(location.search).has("shareId") ? (
    <Login>
      <Editor />
    </Login>
  ) : (
    <Editor />
  );
}
