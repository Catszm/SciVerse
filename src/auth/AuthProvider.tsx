import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, type Account } from "./api";
import { useTheme } from "../theme/ThemeProvider";
type Payload = { account: Account; csrfToken: string };
type Auth = {
  account: Account | null;
  loading: boolean;
  error: string;
  accept: (p: Payload) => void;
  logout: () => Promise<void>;
  changeGrade: (n: number) => Promise<void>;
  visit: (id: string) => Promise<void>;
  mutate: <T>(path: string, body: unknown) => Promise<T>;
  refreshAccount: () => Promise<void>;
};
const Context = createContext<Auth | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const csrf = useRef("");
  const epoch = useRef(0);
  const pendingTheme = useRef(Promise.resolve());
  const { style, mode, setStyle, setMode } = useTheme();
  const accept = (p: Payload) => {
    epoch.current++;
    csrf.current = p.csrfToken;
    setStyle(p.account.settings.themeStyle);
    setMode(p.account.settings.themeMode);
    setAccount(p.account);
    setError("");
  };
  useEffect(() => {
    let active = true;
    api<Payload>("/auth/me")
      .then((p) => {
        if (active) accept(p);
      })
      .catch((e) => {
        if (active && e.message !== "请先登录") setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (
      !account ||
      (account.settings.themeStyle === style &&
        account.settings.themeMode === mode)
    )
      return;
    const generation = epoch.current;
    const timer = setTimeout(() => {
      pendingTheme.current = pendingTheme.current
        .catch(() => {})
        .then(async () => {
          if (generation !== epoch.current) return;
          const result = await api<Account>(
            "/me/theme",
            "PATCH",
            { themeStyle: style, themeMode: mode },
            csrf.current,
          );
          if (generation === epoch.current) {
            setAccount(result);
            setError("");
          }
        })
        .catch((e) => {
          if (generation === epoch.current)
            setError(`主题未同步：${e.message}`);
        });
    }, 200);
    return () => clearTimeout(timer);
  }, [
    style,
    mode,
    account?.id,
    account?.settings.themeStyle,
    account?.settings.themeMode,
  ]);
  async function logout() {
    await pendingTheme.current;
    if (
      account &&
      (account.settings.themeStyle !== style ||
        account.settings.themeMode !== mode)
    )
      await api(
        "/me/theme",
        "PATCH",
        { themeStyle: style, themeMode: mode },
        csrf.current,
      );
    await api("/auth/logout", "POST", {}, csrf.current);
    epoch.current++;
    csrf.current = "";
    setAccount(null);
    setStyle("tech");
    setMode("light");
    setError("");
  }
  async function changeGrade(grade: number) {
    const generation = epoch.current;
    const result = await api<Account>(
      "/me/grade",
      "PATCH",
      { grade },
      csrf.current,
    );
    if (generation === epoch.current) setAccount(result);
  }
  async function mutate<T>(path: string, body: unknown): Promise<T> {
    if (!account) throw new Error("请先登录后保存学习进度");
    return api<T>(path, "POST", body, csrf.current);
  }
  async function refreshAccount() {
    const generation = epoch.current;
    const payload = await api<Payload>("/auth/me");
    if (generation === epoch.current) setAccount(payload.account);
  }
  async function visit(subjectId: string) {
    if (!account) return;
    const generation = epoch.current;
    try {
      const result = await api<Account>(
        "/learning/visits",
        "POST",
        { subjectId },
        csrf.current,
      );
      if (generation === epoch.current) setAccount(result);
    } catch (e) {
      if (generation === epoch.current)
        setError(`探索记录未保存：${(e as Error).message}`);
    }
  }
  return (
    <Context.Provider
      value={{
        account,
        loading,
        error,
        accept,
        logout,
        changeGrade,
        visit,
        mutate,
        refreshAccount,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("缺少账号上下文");
  return value;
}
