import { WorkspaceBrand } from "../components/WorkspacePage";
import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  IconMailStroked,
  IconLockStroked,
  IconEyeClosed,
  IconEyeOpened,
} from "@douyinfe/semi-icons";
import { signIn, useSession } from "../api/session";
import { teamSharingEnabled } from "../api/teamDiagrams";
import "./Login.css";

export function LoginForm() {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await signIn(fields.get("email"), fields.get("password"));
    } catch (err) {
      setError(
        err.status === 401
          ? "邮箱或密码错误"
          : err.status === 429
            ? "尝试次数过多，请稍后再试"
            : "无法连接认证服务，请稍后再试",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="workspace-form" onSubmit={submit}>
      <label>
        邮箱
        <span className="workspace-input">
          <IconMailStroked />
          <input
            name="email"
            type="email"
            autoComplete="username"
            placeholder="example@company.com"
            required
          />
        </span>
      </label>
      <label>
        密码
        <span className="workspace-input">
          <IconLockStroked />
          <input
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            placeholder="••••••••"
            required
          />
          <button
            type="button"
            aria-label={visible ? "隐藏密码" : "显示密码"}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <IconEyeClosed /> : <IconEyeOpened />}
          </button>
        </span>
      </label>
      {error && <p role="alert">{error}</p>}
      {!teamSharingEnabled && <small>此部署仅支持本地编辑。</small>}
      <button
        className="workspace-submit"
        disabled={busy || !teamSharingEnabled}
      >
        {busy ? "登录中…" : "登录"}
      </button>
    </form>
  );
}

export default function Login({ children }) {
  const email = useSession();
  const [lastEmail, setLastEmail] = useState(null);
  if (email && email !== lastEmail) setLastEmail(email);
  if (email && !children) return <Navigate to="/diagrams" replace />;
  // Keep unsaved team edits mounted while the same user renews an expired session.
  const protectedEditor = children && lastEmail && (
    <div key={lastEmail} hidden={!email} className="h-full">
      {children}
    </div>
  );
  if (children && email === undefined)
    return (
      <main className="workspace-wait" role="status">
        正在检查登录状态…
      </main>
    );
  return (
    <>
      {protectedEditor}
      {!email && (
        <main className="workspace-login">
          <header>
            <WorkspaceBrand />
          </header>
          <div className="workspace-card">
            <section className="workspace-panel">
              <h1>登录工作区</h1>
              <LoginForm />
              <Link
                className="workspace-guest"
                to="/editor"
                title="使用本地 IndexedDB 工作区"
              >
                直接打开编辑器
              </Link>
            </section>
            <div className="workspace-art" aria-hidden="true" />
          </div>
        </main>
      )}
    </>
  );
}
