export type Infrastructure = {
  databasePath: string;
  temporaryDatabasePath: string;
  smtp: {enabled: boolean; host: string; port: number; security: string; username: string; password: string; from: string; hasPassword?: boolean};
  sms: {enabled: boolean; endpoint: string; apiKey: string; sign: string; templateId: string; hasApiKey?: boolean};
};

export function editableConfig(v: Infrastructure): Infrastructure {
  const {hasPassword, ...smtp} = v.smtp;
  const {hasApiKey, ...sms} = v.sms;
  void hasPassword; void hasApiKey;
  return {...v, smtp: {...smtp, password: ''}, sms: {...sms, apiKey: ''}};
}
export function InfrastructureForm({value: v, onChange, section = 'all', installed = false}: {
  value: Infrastructure; onChange: (value: Infrastructure) => void; section?: 'database' | 'services' | 'all'; installed?: boolean;
}) {
  const smtp = (key: keyof Infrastructure['smtp'], value: string | number | boolean) => onChange({...v, smtp: {...v.smtp, [key]: value}});
  const sms = (key: keyof Infrastructure['sms'], value: string | boolean) => onChange({...v, sms: {...v.sms, [key]: value}});
  return <>
    {section !== 'services' && <fieldset className="setup-fields"><legend>数据库</legend>
      <p>当前支持 SQLite，本机即可使用，无需额外安装数据库服务。</p>
      <label>主数据库文件<input required readOnly={installed} value={v.databasePath} onChange={e => onChange({...v, databasePath: e.target.value})}/></label>
      <p className="form-help">{installed ? '主数据库已投入使用，更换时需停服迁移；不会在这里直接切换到空库。' : '默认沿用现有数据库，保留已有用户与学习记录。选择新文件会建立独立的空库，原文件保留。'}</p>
      <label>临时数据库文件<input required value={v.temporaryDatabasePath} onChange={e => onChange({...v, temporaryDatabasePath: e.target.value})}/></label>
      <p className="form-help">独立的 SQLite 测试库，创建时检查可写性；与主库隔离，用于测试数据。</p>
    </fieldset>}
    {section !== 'database' && <>
      <fieldset className="setup-fields"><legend>邮箱 SMTP</legend>
        <label className="check-row"><input type="checkbox" checked={v.smtp.enabled} onChange={e => smtp('enabled', e.target.checked)}/>保存并启用邮箱服务配置</label>
        <p className="form-help">可先保持关闭，安装后再配置。此处保存发送通道参数；账号邮件验证与找回密码流程待接入。</p>
        <label>SMTP 服务器<input required={v.smtp.enabled} placeholder="smtp.example.com" value={v.smtp.host} onChange={e => smtp('host', e.target.value)}/></label>
        <div className="setup-columns"><label>SMTP 端口<input required type="number" min="1" max="65535" value={v.smtp.port} onChange={e => smtp('port', Number(e.target.value))}/></label>
        <label>连接加密<select value={v.smtp.security} onChange={e => smtp('security', e.target.value)}><option value="tls">TLS（通常 465）</option><option value="starttls">STARTTLS（通常 587）</option></select></label></div>
        <label>SMTP 账号<input required={v.smtp.enabled} autoComplete="off" value={v.smtp.username} onChange={e => smtp('username', e.target.value)}/></label>
        <label>{installed ? 'SMTP 新密码（留空保留已保存值）' : 'SMTP 密码或授权码'}<input type="password" required={v.smtp.enabled && !installed} autoComplete="new-password" value={v.smtp.password} onChange={e => smtp('password', e.target.value)}/></label>
        <label>发件邮箱<input type="email" required={v.smtp.enabled} value={v.smtp.from} onChange={e => smtp('from', e.target.value)}/></label>
      </fieldset>
      <fieldset className="setup-fields"><legend>短信服务</legend>
        <label className="check-row"><input type="checkbox" checked={v.sms.enabled} onChange={e => sms('enabled', e.target.checked)}/>保存并启用短信服务配置</label>
        <p className="form-help">配置通用 HTTPS 网关和模板信息。手机验证码登录尚未接通；阿里云、腾讯云等签名协议需另行适配。</p>
        <label>短信网关地址<input type="url" required={v.sms.enabled} placeholder="https://sms.example.com/send" value={v.sms.endpoint} onChange={e => sms('endpoint', e.target.value)}/></label>
        <label>{installed ? '短信新密钥（留空保留已保存值）' : '短信 API 密钥'}<input type="password" required={v.sms.enabled && !installed} autoComplete="new-password" value={v.sms.apiKey} onChange={e => sms('apiKey', e.target.value)}/></label>
        <label>短信签名<input value={v.sms.sign} onChange={e => sms('sign', e.target.value)}/></label>
        <label>短信模板编号<input required={v.sms.enabled} value={v.sms.templateId} onChange={e => sms('templateId', e.target.value)}/></label>
      </fieldset>
    </>}
  </>;
}
