import { Link } from "react-router-dom";
import { useThemedPage } from "../hooks";
import "../pages/Projects.css";

export function WorkspaceBrand() {
  return (
    <span className="workspace-brand">
      <i aria-hidden="true" />
      <span>
        <strong>drawDB</strong> Plus
      </span>
    </span>
  );
}

export default function WorkspacePage({
  children,
  navigation,
  className = "",
  brandTo = "/diagrams",
}) {
  useThemedPage();
  return (
    <div className="workspace-page">
      <header className="workspace-masthead">
        <div className="workspace-masthead-inner">
          <Link to={brandTo}>
            <WorkspaceBrand />
          </Link>
          {navigation && <nav>{navigation}</nav>}
        </div>
      </header>
      <main className={`workspace-surface ${className}`}>{children}</main>
    </div>
  );
}
