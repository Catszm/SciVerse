import {useCallback, useEffect, useState, type ReactNode} from 'react';
import {api} from '../auth/api';
import {InfrastructureForm, editableConfig, type Infrastructure} from './InfrastructureForm';
import './setup.css';

type Status = {installed: boolean; setupToken?: string; config?: Infrastructure};
const steps = ['管理员账号', '数据库', '邮箱与短信', '确认安装'];
const installedKey = 'sciverse:installed:v1';
let pendingStatus: Promise<Status> | null = null;

function rememberInstalled(installed: boolean) {
  try {
    if (installed) localStorage.setItem(installedKey, 'true');
    else localStorage.removeItem(installedKey);
  } catch { /* Storage may be disabled; the server remains authoritative. */ }
}

function initialStatus(): Status | null {
  try { return localStorage.getItem(installedKey) === 'true' ? {installed: true} : null; }
  catch { return null; }
}

function readStatus() {
  if (!pendingStatus) {
    pendingStatus = api<Status>('/setup');
    void pendingStatus.then(() => {pendingStatus = null;}, () => {pendingStatus = null;});
  }
  return pendingStatus;
}

export function InstallationGate({children}: {children: ReactNode}) {
  const [status, setStatus] = useState<Status | null>(initialStatus);
  const [config, setConfig] = useState<Infrastructure | null>(null);
  const [admin, setAdmin] = useState({username: '', email: '', password: '', confirmPassword: '', grade: 7, themeStyle: 'tech', themeMode: 'light'});
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const check = useCallback(async () => {
    setError('');
    try {
      const v = await readStatus();
      if (typeof v.installed !== 'boolean' || (!v.installed && !v.config)) throw new Error('服务器返回的初始化信息不完整，请重试。');
      rememberInstalled(v.installed);
      setStatus(v);
      if (v.config) setConfig(editableConfig(v.config));
    }
    catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void check(); }, [check]);
  if (status?.installed) return <>{children}</>;
  if (!status || !config) return <main className="installation-screen"><section className="panel installation-card installation-loading" aria-busy={!error}>
    <header className="installation-brand"><span className="brand-symbol" aria-hidden="true"><span/></span><div><strong>科创宇宙</strong><small>SCIVERSE</small></div></header>
    {error ? <><h1>暂时无法连接网站</h1><p role="alert">{error}</p><button onClick={() => void check()}>重试连接</button></> : <p role="status">正在加载学习空间…</p>}
  </section></main>;
  async function next() {
    setError('');
    if (step === 0 && admin.password !== admin.confirmPassword) {setError('两次输入的管理员密码不一致'); return;}
    if (step < 3) {setStep(step + 1); return;}
    setBusy(true);
    try {
      const response = await fetch('/api/setup', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', 'X-Setup-Token': status?.setupToken ?? ''}, body: JSON.stringify({setupToken: status?.setupToken, admin, config})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '安装失败，请检查配置');
      rememberInstalled(true);
      window.location.assign('/');
    } catch (e) {setError((e as Error).message);} finally {setBusy(false);}
  }
  return <main className="installation-screen"><div className="installation-wrap">
    <header className="installation-brand"><span className="brand-symbol" aria-hidden="true"><span/></span><div><strong>科创宇宙</strong><small>SCIVERSE · FIRST LAUNCH</small></div></header>
    <section className="panel installation-card">
      <span className="section-label">首次使用</span><h1>配置你的学习空间</h1>
      <p>设置管理员与基础服务。完成一次后，网站将直接进入首页。</p>
      <>
        <ol className="installation-steps" aria-label="安装进度">{steps.map((label, i) => <li key={label} aria-current={step === i ? 'step' : undefined}><span>{i < step ? '✓' : i + 1}</span>{label}</li>)}</ol>
        <form onSubmit={e => {e.preventDefault(); void next();}}>
          {step === 0 && <fieldset className="setup-fields"><legend>创建管理员</legend><p>没有默认管理员或默认密码。如沿用已有用户名，请填写该账号原邮箱与原密码。</p>
            <label>管理员用户名<input required minLength={3} maxLength={24} autoComplete="username" value={admin.username} onChange={e => setAdmin({...admin, username: e.target.value})}/></label>
            <label>管理员邮箱<input required type="email" autoComplete="email" value={admin.email} onChange={e => setAdmin({...admin, email: e.target.value})}/></label>
            <label>管理员密码<input required type="password" minLength={10} maxLength={128} autoComplete="new-password" value={admin.password} onChange={e => setAdmin({...admin, password: e.target.value})}/></label>
            <p className="form-help">10—128 位，包含字母和数字。</p>
            <label>确认管理员密码<input required type="password" minLength={10} maxLength={128} autoComplete="new-password" value={admin.confirmPassword} onChange={e => setAdmin({...admin, confirmPassword: e.target.value})}/></label>
          </fieldset>}
          {step === 1 && <InfrastructureForm value={config} onChange={setConfig} section="database"/>}
          {step === 2 && <InfrastructureForm value={config} onChange={setConfig} section="services"/>}
          {step === 3 && <div className="installation-review"><h2>确认安装设置</h2><dl><dt>管理员</dt><dd>{admin.username} · {admin.email}</dd><dt>主数据库（SQLite）</dt><dd>{config.databasePath}</dd><dt>临时数据库（SQLite）</dt><dd>{config.temporaryDatabasePath}</dd><dt>邮箱 SMTP</dt><dd>{config.smtp.enabled ? config.smtp.host : '暂不配置'}</dd><dt>短信网关</dt><dd>{config.sms.enabled ? config.sms.endpoint : '暂不配置'}</dd></dl><p>安装后自动登录并进入首页。管理页面地址为 <code>/admin</code>，请自行收藏；前台不显示后台入口。密码与服务密钥不会显示在确认清单中。</p></div>}
          {error && <p className="english-error" role="alert">{error}</p>}
          <div className="installation-actions">{step > 0 && <button type="button" disabled={busy} onClick={() => {setStep(step - 1); setError('');}}>上一步</button>}<button className="english-primary" disabled={busy} type="submit">{busy ? '正在安装…' : step === 3 ? '完成安装并进入网站' : '下一步'}</button></div>
        </form>
      </>
    </section><p className="installation-foot">安装配置与服务密钥保存在服务器数据库中，请保护数据库文件及备份。</p>
  </div></main>;
}
