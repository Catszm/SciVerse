import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "./AuthProvider";
import { api, type Account } from "./api";
import { useTheme } from "../theme/ThemeProvider";
import { localTime } from "../english/types";
export function AccountPage() {
  const { account, loading, error, accept, logout, changeGrade } = useAuth();
  const { style, mode } = useTheme();
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const f = new FormData(e.currentTarget);
    try {
      const body = register
        ? {
            username: f.get("username"),
            email: f.get("email"),
            password: f.get("password"),
            confirmPassword: f.get("confirmPassword"),
            grade: Number(f.get("grade")),
            themeStyle: style,
            themeMode: mode,
          }
        : { identifier: f.get("identifier"), password: f.get("password") };
      accept(
        await api<{ account: Account; csrfToken: string }>(
          register ? "/auth/register" : "/auth/login",
          "POST",
          body,
        ),
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
      setMessage("操作已完成");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="simple-page">
      <Link to="/" className="back-link">
        ‹ 返回探索首页
      </Link>
      <section className="panel simple-panel">
        <span className="section-label">我的宇宙</span>
        <h1>个人中心</h1>
        {loading ? (
          <p>正在恢复登录状态…</p>
        ) : account ? (
          <>
            <div className="account-heading">
              <div>
                <h2>{account.username}</h2>
                <p>{account.grade} 年级 · 邮箱仅本人可见</p>
              </div>
              <button disabled={busy} onClick={() => action(logout)}>
                退出登录
              </button>
            </div>
            <p className="private-email">{account.email}</p>
            <label className="account-grade">
              年级设置
              <select
                value={account.grade}
                disabled={busy}
                onChange={(e) =>
                  action(() => changeGrade(Number(e.target.value)))
                }
              >
                {[7, 8, 9].map((n) => (
                  <option key={n} value={n}>
                    {["七", "八", "九"][n - 7]}年级
                  </option>
                ))}
              </select>
            </label>
            <div className="account-stats">
              <div>
                <strong>{account.points}</strong>
                <span>总积分</span>
              </div>
              <div>
                <strong>{account.exploredSubjects} / 4</strong>
                <span>已探索学科</span>
              </div>
              <div>
                <strong>{account.totalActivities}</strong>
                <span>活动记录</span>
              </div>
            </div>
            <p className="panel-subtitle">
              首次进入每个学科获得 5 分；探索四大学科获得成就与额外 20
              分。探索进度不代表知识掌握程度。
            </p>
            <Link className="secondary-link" to="/english">继续英语综合练习</Link>
            <h2>成就</h2>
            <div className="achievement-list">
              {account.achievements.map((a) => (
                <article key={a.id}>
                  <strong>{a.title}</strong>
                  <p>{a.description}</p>
                </article>
              ))}
            </div>
            <h2>最近学习记录</h2>
            {account.recentRecords.length ? (
              <ul className="record-list">
                {account.recentRecords.map((r) => (
                  <li key={r.id}>
                    <strong>{r.subjectName}</strong>
                    <span>
                      {r.activityKind === "word_practice"
                        ? "单词练习"
                        : r.activityKind === "experiment_practice"
                          ? `实验报告 · ${r.activityTitle ?? "基础实验"}`
                          : "场馆探索"}{" "}
                      · {localTime(r.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>还没有学习记录。进入感兴趣的学科开始探索吧。</p>
            )}
          </>
        ) : (
          <>
            <div className="auth-tabs">
              <button
                aria-pressed={!register}
                onClick={() => {
                  setRegister(false);
                  setMessage("");
                }}
              >
                登录
              </button>
              <button
                aria-pressed={register}
                onClick={() => {
                  setRegister(true);
                  setMessage("");
                }}
              >
                注册账号
              </button>
            </div>
            <form
              onSubmit={submit}
              className="auth-form"
              key={String(register)}
            >
              {register ? (
                <>
                  <label>
                    用户名
                    <input
                      aria-label="用户名"
                      name="username"
                      required
                      minLength={3}
                      maxLength={24}
                      autoComplete="username"
                    />
                    <small>3 至 24 位中文、字母、数字或下划线</small>
                  </label>
                  <label>
                    邮箱
                    <input
                      name="email"
                      type="email"
                      required
                      maxLength={254}
                      autoComplete="email"
                    />
                  </label>
                </>
              ) : (
                <label>
                  用户名或邮箱
                  <input
                    name="identifier"
                    required
                    maxLength={254}
                    autoComplete="username"
                  />
                </label>
              )}
              <label>
                密码
                <input
                  aria-label="密码"
                  name="password"
                  type="password"
                  required
                  minLength={register ? 10 : 1}
                  maxLength={128}
                  autoComplete={register ? "new-password" : "current-password"}
                />
                {register && <small>10 至 128 位，包含字母和数字</small>}
              </label>
              {register && (
                <>
                  <label>
                    确认密码
                    <input
                      name="confirmPassword"
                      type="password"
                      required
                      maxLength={128}
                      autoComplete="new-password"
                    />
                  </label>
                  <label>
                    所在年级
                    <select name="grade" defaultValue="7">
                      {[7, 8, 9].map((n) => (
                        <option key={n} value={n}>
                          {["七", "八", "九"][n - 7]}年级
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="panel-subtitle">
                    只收集账号、邮箱和年级，学习记录默认仅本人可见。本地版暂不发送验证邮件。
                  </p>
                </>
              )}
              <button type="submit" disabled={busy}>
                {busy ? "正在处理…" : register ? "注册并登录" : "登录"}
              </button>
            </form>
          </>
        )}
        {(message || error) && (
          <p role="status" className="account-message">
            {message || error}
          </p>
        )}
      </section>
    </div>
  );
}
