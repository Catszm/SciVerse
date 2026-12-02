//! Installation state lives in the bootstrap database, separate from public site settings.
use super::*;
use serde_json::{json, Value};
use std::{path::{Path, Component}, sync::Mutex};

static CONFIG_LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
struct Infrastructure {
    database_path: String,
    temporary_database_path: String,
    smtp: Smtp,
    sms: Sms,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
struct Smtp { enabled: bool, host: String, port: u16, security: String, username: String, password: String, from: String }
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
struct Sms { enabled: bool, endpoint: String, api_key: String, sign: String, template_id: String }

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/setup", get(status).post(install))
        .route("/api/admin/infrastructure", get(admin_config).post(save_config))
}
fn bad(message: &'static str) -> ApiError { ApiError::new(StatusCode::BAD_REQUEST,message) }
fn read_config(path: &Path) -> Result<Option<Infrastructure>,ApiError> {
    let c=db::open_db(path).map_err(internal)?;
    let raw:Option<String>=c.query_row("SELECT content FROM installation_config WHERE id=1",[],|r|r.get(0)).optional().map_err(internal)?;
    raw.map(|v|serde_json::from_str(&v).map_err(internal)).transpose()
}
pub(super) fn active_path(path: &Path) -> Result<PathBuf,ApiError> {
    Ok(read_config(path)?.map(|v|PathBuf::from(v.database_path)).unwrap_or_else(||path.to_path_buf()))
}
fn defaults(path: &Path) -> Infrastructure {
    Infrastructure {
        database_path:path.to_string_lossy().into_owned(),
        temporary_database_path:path.with_file_name(format!("{}-temporary.db",path.file_stem().unwrap_or_default().to_string_lossy())).to_string_lossy().into_owned(),
        smtp:Smtp{enabled:false,host:String::new(),port:465,security:"tls".into(),username:String::new(),password:String::new(),from:String::new()},
        sms:Sms{enabled:false,endpoint:String::new(),api_key:String::new(),sign:String::new(),template_id:String::new()},
    }
}
fn redacted(config: &Infrastructure) -> Value {
    let mut v=json!(config);
    v["smtp"]["hasPassword"]=json!(!config.smtp.password.is_empty());
    v["smtp"].as_object_mut().unwrap().remove("password");
    v["sms"]["hasApiKey"]=json!(!config.sms.api_key.is_empty());
    v["sms"].as_object_mut().unwrap().remove("apiKey");
    v
}
async fn status(State(s):State<AppState>) -> Result<Json<Value>,ApiError> {
    tokio::task::spawn_blocking(move || {
        if read_config(&s.db_path)?.is_some() {return Ok(Json(json!({"installed":true})));}
        let c=db::open_db(&s.db_path).map_err(internal)?;
        let token:String=c.query_row("SELECT token FROM installation_token WHERE id=1",[],|r|r.get(0)).map_err(internal)?;
        Ok(Json(json!({"installed":false,"setupToken":token,"config":redacted(&defaults(&s.db_path))})))
    }).await.map_err(internal)?
}
// Resolve existing parents as well as relative paths to detect aliases and Windows case differences.
fn normalize_path(value:&str) -> Result<PathBuf,ApiError> {
    if value.trim().is_empty() || value.len()>1024 || value.contains('\0') || value==":memory:" || value.starts_with("file:") {return Err(bad("请输入持久化 SQLite 文件路径"));}
    let p=PathBuf::from(value.trim());
    if !matches!(p.extension().and_then(|x|x.to_str()),Some("db"|"sqlite"|"sqlite3")){return Err(bad("数据库路径须以 .db、.sqlite 或 .sqlite3 结尾"));}
    let absolute=if p.is_absolute(){p}else{std::env::current_dir().map_err(internal)?.join(p)};
    let mut normalized=PathBuf::new();
    for component in absolute.components(){match component {Component::ParentDir=>{normalized.pop();},Component::CurDir=>{},c=>normalized.push(c.as_os_str())}}
    if normalized.is_dir(){return Err(bad("数据库路径不能是目录"));}
    let mut ancestor=normalized.clone();let mut suffix=vec![];
    while !ancestor.exists(){suffix.push(ancestor.file_name().ok_or(bad("数据库路径无效"))?.to_owned());ancestor.pop();}
    let mut resolved=ancestor.canonicalize().map_err(internal)?;
    for part in suffix.into_iter().rev(){resolved.push(part)}
    Ok(resolved)
}
fn same_path(a:&Path,b:&Path)->bool {
    if cfg!(windows){a.to_string_lossy().to_lowercase()==b.to_string_lossy().to_lowercase()}else{a==b}
}
fn validate(v:&mut Infrastructure,bootstrap:&Path)->Result<(),ApiError> {
    let primary=normalize_path(&v.database_path)?;
    let temporary=normalize_path(&v.temporary_database_path)?;
    let anchor=normalize_path(&bootstrap.to_string_lossy())?;
    if same_path(&primary,&temporary)||same_path(&anchor,&temporary){return Err(bad("临时数据库必须与主数据库和安装数据库使用不同文件"));}
    v.database_path=primary.to_string_lossy().into_owned();v.temporary_database_path=temporary.to_string_lossy().into_owned();
    let smtp=&v.smtp;
    if !matches!(smtp.security.as_str(),"tls"|"starttls") || smtp.port==0 || smtp.password.len()>4096 || smtp.username.len()>254 || smtp.host.len()>254 || smtp.from.len()>254 {return Err(bad("SMTP 配置无效，请检查端口、加密方式和字段长度"));}
    if smtp.enabled&&(smtp.host.trim().is_empty()||smtp.host.contains(['/',':',' ', '\r','\n'])||!smtp.from.contains('@')||smtp.from.contains(['\r','\n'])||smtp.username.trim().is_empty()||smtp.password.is_empty()){return Err(bad("启用 SMTP 时，请填写服务器、账号、密码和发件邮箱"));}
    let sms=&v.sms;
    if sms.api_key.len()>4096||sms.endpoint.len()>2000||sms.sign.len()>100||sms.template_id.len()>200{return Err(bad("短信配置字段过长"));}
    if sms.enabled {
        let url=reqwest::Url::parse(&sms.endpoint).map_err(|_|bad("短信接口地址无效"))?;
        if url.scheme()!="https"||url.host_str().is_none()||!url.username().is_empty()||url.password().is_some()||url.query().is_some()||url.fragment().is_some()||sms.api_key.is_empty()||sms.template_id.is_empty(){return Err(bad("短信需填写 HTTPS 接口、API 密钥和模板编号，地址不能包含凭据或查询参数"));}
    }
    Ok(())
}
fn persist(path:&Path,v:&Infrastructure)->Result<(),ApiError> {
    db::open_db(path).map_err(internal)?.execute("INSERT INTO installation_config(id,content) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET content=excluded.content",[serde_json::to_string(v).map_err(internal)?]).map_err(internal)?;
    Ok(())
}
#[derive(Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct InstallRequest { setup_token:String, admin: RegisterRequest, config:Infrastructure }
async fn install(State(s):State<AppState>,h:HeaderMap,Json(mut b):Json<InstallRequest>)->Result<Response,ApiError> {
    // Custom header plus the same-origin policy prevents form-based first-install requests.
    if h.get("x-setup-token").and_then(|v|v.to_str().ok())!=Some(b.setup_token.as_str()){return Err(ApiError::new(StatusCode::FORBIDDEN,"请从首次安装页面提交"));}
    tokio::task::spawn_blocking(move||{
        let _guard=CONFIG_LOCK.lock().map_err(internal)?;
        if read_config(&s.db_path)?.is_some(){return Err(ApiError::new(StatusCode::CONFLICT,"网站已完成安装，不能重复初始化"));}
        let anchor=db::open_db(&s.db_path).map_err(internal)?;
        let expected:String=anchor.query_row("SELECT token FROM installation_token WHERE id=1",[],|r|r.get(0)).map_err(internal)?;
        if expected!=b.setup_token{return Err(ApiError::new(StatusCode::FORBIDDEN,"安装令牌已失效，请刷新页面"));}
        let (name,email)=validate_register(&b.admin)?;
        validate(&mut b.config,&s.db_path)?;
        db::init_db(Path::new(&b.config.database_path)).map_err(internal)?;
        db::init_db(Path::new(&b.config.temporary_database_path)).map_err(internal)?;
        let mut c=db::open_db(Path::new(&b.config.database_path)).map_err(internal)?;
        let tx=c.transaction().map_err(internal)?;
        let existing:Option<(i64,String,String)>=tx.query_row("SELECT id,password_hash,email FROM users WHERE username=?1",[&name],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional().map_err(internal)?;
        let uid=if let Some((id,hash,old_email))=existing {
            let parsed=PasswordHash::new(&hash).map_err(internal)?;
            if Argon2::default().verify_password(b.admin.password.as_bytes(),&parsed).is_err()||old_email!=email{return Err(ApiError::new(StatusCode::CONFLICT,"此用户名已存在，请使用该账号原密码及原邮箱，或另选管理员用户名"));} id
        }else{
            let hash=Argon2::default().hash_password(b.admin.password.as_bytes(),&SaltString::generate(&mut SaltRng)).map_err(internal)?.to_string();
            tx.execute("INSERT INTO users(username,email,password_hash,grade) VALUES(?1,?2,?3,?4)",params![name,email,hash,b.admin.grade]).map_err(|e|match e{rusqlite::Error::SqliteFailure(ref code,_) if code.code==rusqlite::ErrorCode::ConstraintViolation=>ApiError::new(StatusCode::CONFLICT,"管理员邮箱已被使用"),_=>internal(e)})?;
            let id=tx.last_insert_rowid();
            tx.execute("INSERT INTO user_settings(user_id,theme_style,theme_mode) VALUES(?1,'tech','light')",[id]).map_err(internal)?;id
        };
        tx.execute("INSERT INTO platform_users(user_id,is_admin,disabled) VALUES(?1,1,0) ON CONFLICT(user_id) DO UPDATE SET is_admin=1,disabled=0",[uid]).map_err(internal)?;
        tx.execute("INSERT INTO admin_audit(actor,action,target) VALUES(?1,'首次安装','创建管理员并初始化配置')",[uid]).map_err(internal)?;
        tx.commit().map_err(internal)?;
        persist(&s.db_path,&b.config)?;
        anchor.execute("DELETE FROM installation_token",[]).map_err(internal)?;
        let (token,csrf_token)=insert_session(&c,uid)?;
        let account=load_account(&c,uid)?;
        Ok(auth_response(AuthPayload{account,csrf_token},&token))
    }).await.map_err(internal)?
}
async fn admin_config(State(s):State<AppState>,h:HeaderMap)->Result<Json<Value>,ApiError> {
    platform::admin_session(&s,&h).await?;
    tokio::task::spawn_blocking(move||{
        let v=read_config(&s.db_path)?.ok_or(ApiError::new(StatusCode::CONFLICT,"请先完成首次安装"))?;
        Ok(Json(redacted(&v)))
    }).await.map_err(internal)?
}
#[derive(Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct UpdateConfig { config:Infrastructure, #[serde(default)] clear_smtp_password:bool, #[serde(default)] clear_sms_key:bool }
async fn save_config(State(s):State<AppState>,h:HeaderMap,Json(mut b):Json<UpdateConfig>)->Result<Json<Value>,ApiError> {
    let session=platform::admin_session(&s,&h).await?;require_csrf(&h,&session)?;
    tokio::task::spawn_blocking(move||{
        let _guard=CONFIG_LOCK.lock().map_err(internal)?;
        let old=read_config(&s.db_path)?.ok_or(ApiError::new(StatusCode::CONFLICT,"请先完成首次安装"))?;
        if b.clear_smtp_password{b.config.smtp.password.clear()}else if b.config.smtp.password.is_empty(){b.config.smtp.password=old.smtp.password.clone()}
        if b.clear_sms_key{b.config.sms.api_key.clear()}else if b.config.sms.api_key.is_empty(){b.config.sms.api_key=old.sms.api_key.clone()}
        validate(&mut b.config,&s.db_path)?;
        if !same_path(Path::new(&b.config.database_path),Path::new(&old.database_path)){return Err(bad("主数据库更换需要停服迁移，请按部署说明修改，避免丢失当前用户和学习记录"));}
        db::init_db(Path::new(&b.config.temporary_database_path)).map_err(internal)?;
        let c=db::open_db(Path::new(&old.database_path)).map_err(internal)?;
        c.execute("INSERT INTO admin_audit(actor,action,target) VALUES(?1,'基础服务配置','SMTP / 短信 / 临时数据库')",[session.user_id]).map_err(internal)?;
        persist(&s.db_path,&b.config)?;Ok(Json(json!({"saved":true})))
    }).await.map_err(internal)?
}
