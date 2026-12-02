import {useEffect, useState} from 'react';
import {api} from '../auth/api';
import {useAuth} from '../auth/AuthProvider';
import {InfrastructureForm, editableConfig, type Infrastructure} from './InfrastructureForm';
import './setup.css';

export function InfrastructureAdmin() {
  const {mutate} = useAuth();
  const [config, setConfig] = useState<Infrastructure | null>(null), [status, setStatus] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [clearSmtpPassword, setClearSmtpPassword] = useState(false), [clearSmsKey, setClearSmsKey] = useState(false);
  async function load() {
    const value = await api<Infrastructure>('/admin/infrastructure');
    setStatus(`SMTP 密码：${value.smtp.hasPassword ? '已保存' : '未配置'}；短信密钥：${value.sms.hasApiKey ? '已保存' : '未配置'}。`);
    setConfig(editableConfig(value));
  }
  useEffect(() => {void load().catch(e => setError(e.message));}, []);
  return <section className="panel tool-panel admin-form"><h2>数据库与通知服务</h2><p>密钥仅在服务器保存，读取配置时不会返回密钥原文。留空保留，勾选清除会删除已保存值。</p>
    {error && <p className="english-error" role="alert">{error}</p>}
    {status && <p className="infrastructure-status" role="status">{status}</p>}
    {config && <form onSubmit={async e => {e.preventDefault(); setBusy(true); setError(''); try {await mutate('/admin/infrastructure', {config, clearSmtpPassword, clearSmsKey}); await load(); setStatus(v => `保存成功。${v}`); setClearSmtpPassword(false); setClearSmsKey(false);} catch (e) {setError((e as Error).message);} finally {setBusy(false);}}}>
      <InfrastructureForm value={config} onChange={setConfig} installed/>
      <label className="check-row"><input type="checkbox" checked={clearSmtpPassword} onChange={e => setClearSmtpPassword(e.target.checked)}/>清除 SMTP 密码（先关闭邮箱配置）</label>
      <label className="check-row"><input type="checkbox" checked={clearSmsKey} onChange={e => setClearSmsKey(e.target.checked)}/>清除短信密钥（先关闭短信配置）</label>
      <button type="submit" disabled={busy}>{busy ? '正在保存…' : '保存基础服务配置'}</button>
    </form>}
  </section>;
}
