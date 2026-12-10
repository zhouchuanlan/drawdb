import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { projectApi, useProjects } from "../api/projects";
import { signIn, signOut, useSession } from "../api/session";
import { LoginForm } from "./Login";
import WorkspacePage from "../components/WorkspacePage";

export function ProjectMenu() {
  const { systemAdmin, projects } = useProjects();
  return (
    <>
      {systemAdmin && <Link to="/admin">系统管理</Link>}
      {projects && <Link to="/projects">我的项目</Link>}
    </>
  );
}

export default function Projects({ system = false }) {
  const { projects, systemAdmin, reload, error } = useProjects();
  const location = useLocation();
  const [selected, select] = useState(location.state?.projectId || "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const visible = system ? projects : projects?.filter((p) => p.admin !== null);
  const active = visible?.find((p) => p.id === selected) || visible?.[0];
  async function create(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMessage("");
    try {
      const { id } = await projectApi("", {
        name: new FormData(form).get("name"),
      });
      reload();
      select(id);
      form.reset();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <WorkspacePage
      className="project-page"
      navigation={<Link to="/diagrams">← 工作区</Link>}
    >
      <header>
        <h1>{system ? "系统管理" : "我的项目"}</h1>
      </header>
      {error ? (
        <p role="alert">
          {error} <button onClick={reload}>重试</button>
        </p>
      ) : !projects ? (
        <p>正在加载…</p>
      ) : system && !systemAdmin ? (
        <p>需要系统管理员权限。</p>
      ) : (
        <>
          <div className="project-columns">
            <aside>
              <h2>项目</h2>
              {visible.map((p) => (
                <button
                  className="project-choice"
                  aria-pressed={p.id === active?.id}
                  key={p.id}
                  onClick={() => select(p.id)}
                >
                  {p.name}
                </button>
              ))}
              {system && (
                <form onSubmit={create}>
                  <label>
                    新项目名称
                    <input name="name" required maxLength={100} />
                  </label>
                  <button disabled={busy}>创建项目</button>
                </form>
              )}
            </aside>
            <section>
              {active ? (
                <>
                  <h2>{active.name}</h2>
                  {!system && (
                    <ProjectDiagrams key={active.id} id={active.id} />
                  )}
                  {(systemAdmin || active.admin) && (
                    <Members
                      key={active.id}
                      id={active.id}
                      appoint={system && systemAdmin}
                    />
                  )}
                </>
              ) : (
                <p>
                  {system
                    ? "创建第一个项目以邀请成员。"
                    : "使用管理员发来的邀请链接加入项目。"}
                </p>
              )}
            </section>
          </div>
        </>
      )}
      {message && <p role="alert">{message}</p>}
    </WorkspacePage>
  );
}

function ProjectDiagrams({ id }) {
  const [diagrams, setDiagrams] = useState(null);
  const [error, setError] = useState("");
  const [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    projectApi("/" + id + "/diagrams")
      .then((result) => {
        if (active) {
          setError("");
          setDiagrams(result.diagrams);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [id, version]);
  return (
    <section>
      <h3>团队图表</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : !diagrams ? (
        <p>正在加载图表…</p>
      ) : diagrams.length ? (
        <ul>
          {diagrams.map((d) => (
            <li key={d.id}>
              <Link to={`/editor/team/${d.id}`}>{d.title || "未命名图表"}</Link>
              <small>只读</small>
            </li>
          ))}
        </ul>
      ) : (
        <p>项目中还没有图表。可在编辑器的「分享」中发布到此项目。</p>
      )}
      <button onClick={() => refresh((v) => v + 1)}>刷新图表</button>
    </section>
  );
}

function Members({ id, appoint }) {
  const email = useSession();
  const [members, setMembers] = useState([]);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    projectApi("/" + id + "/members")
      .then((r) => {
        if (active) setMembers(r.members);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, version]);
  async function change(action, body, method) {
    setBusy(true);
    setError("");
    setUrl("");
    try {
      const result = await projectApi("/" + id + "/" + action, body, method);
      if (result.token) setUrl(location.origin + "/join#" + result.token);
      else refresh((v) => v + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          change("invites", {
            email: new FormData(e.currentTarget).get("email"),
          });
        }}
      >
        <label>
          受邀邮箱
          <input
            type="email"
            name="email"
            required
            placeholder="name@company.com"
          />
        </label>
        <button disabled={busy}>生成邀请链接</button>
      </form>
      {url && (
        <label>
          发送给受邀人 · 7 天内有效，可使用一次
          <input
            aria-label="邀请链接"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
      <h3>团队成员</h3>
      <ul>
        {members.map((m) => (
          <li key={m.email}>
            <span>
              {m.email}
              <small>{m.admin ? "团队管理员" : "成员"}</small>
            </span>
            {!m.admin && m.email !== email && (
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      `将 ${m.email} 移出当前项目？该成员将失去项目图表访问权限，已有的入组邀请也将失效。`,
                    )
                  )
                    change("members", { email: m.email }, "DELETE");
                }}
              >
                移除成员
              </button>
            )}
            {appoint && (
              <button
                disabled={busy}
                onClick={() =>
                  change("members", { email: m.email, admin: !m.admin })
                }
              >
                {m.admin ? "取消管理员" : "设为管理员"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function Join() {
  const email = useSession();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [login, setLogin] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [registered, setRegistered] = useState(false);
  async function join(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const { projectId } = await projectApi("/accept", {
        ...body,
        token: hash.slice(1),
      });
      if (!email) {
        setRegistered(true);
        await signIn(body.email, body.password);
      }
      navigate("/projects", { replace: true, state: { projectId } });
    } catch (e) {
      setError(e.message || "请登录后进入我的项目");
    } finally {
      setBusy(false);
    }
  }
  if (registered && email)
    return (
      <WorkspacePage className="project-page project-join">
        <Link to="/projects">进入我的项目</Link>
      </WorkspacePage>
    );
  return (
    <WorkspacePage className="project-page project-join" brandTo="/">
      <h1>{registered ? "已加入项目" : "加入项目团队"}</h1>
      {!/^[\w-]{43}$/.test(hash.slice(1)) ? (
        <p>邀请链接不完整，请向管理员索取新链接。</p>
      ) : email === undefined ? (
        <p>正在检查账号…</p>
      ) : (
        <>
          {!email && (login || registered) ? (
            <LoginForm />
          ) : (
            <form onSubmit={join}>
              {email ? (
                <p>使用 {email} 加入项目</p>
              ) : (
                <>
                  <label>
                    受邀邮箱
                    <input
                      type="email"
                      autoComplete="username"
                      name="email"
                      required
                    />
                  </label>
                  <label>
                    设置密码
                    <input
                      type="password"
                      autoComplete="new-password"
                      name="password"
                      minLength={12}
                      required
                      placeholder="至少 12 个字符"
                    />
                  </label>
                </>
              )}
              <button disabled={busy}>
                {email ? "接受邀请" : "注册并加入"}
              </button>
            </form>
          )}
          {!email && !registered && (
            <button
              onClick={() => {
                setLogin(!login);
                setError("");
              }}
            >
              {login ? "注册新账号" : "已有账号，先登录"}
            </button>
          )}
          {email && (
            <button
              onClick={() =>
                signOut().catch(() => setError("退出失败，请重试"))
              }
            >
              切换账号
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </WorkspacePage>
  );
}
