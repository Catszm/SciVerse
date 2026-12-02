mod management;
use super::*;
use serde_json::{json, Value};
use std::{collections::HashMap, time::Duration};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/assistant/history",get(chat_history))
        .merge(management::routes())
        .route("/api/site", get(site))
        .route("/api/papers", get(papers))
        .route("/api/papers/submit", post(submit))
        .route("/api/papers/history", get(history))
        .route("/api/assistant/status", get(ai_status))
        .route("/api/assistant/chat", post(chat))
        .route("/api/admin", get(admin))
        .route(
            "/api/admin/settings",
            post(save_settings).layer(DefaultBodyLimit::max(256 * 1024)),
        )
        .route("/api/admin/paper", post(save_paper))
        .route("/api/admin/user", post(save_user))
}
pub fn seed(c: &Connection) -> Result<(), rusqlite::Error> {
    let bank: Vec<Value> = serde_json::from_str(include_str!("../data/english-papers.json"))
        .expect("valid question bank");
    for p in bank {
        c.execute(
            "INSERT OR IGNORE INTO english_papers(id,content,published) VALUES(?1,?2,1)",
            params![p["id"].as_str(), p.to_string()],
        )?;
    }
    c.execute("INSERT OR IGNORE INTO platform_settings(id,content) VALUES(1,?1)",[json!({"title":"科创宇宙","heroTitle":"每一次探索，都有新的发现。","heroText":"英语综合练习，物理、化学与生物实验。用一道题、一次观察，开始今天的探索。","announcement":"欢迎来到四学科学习空间。","aiBaseUrl":"https://api.openai.com/v1","aiModel":"","aiKey":"","aiPrompt":"你是初中学习助手。用中文分步骤启发思考，先分析问题再建议练习。本站只有英语、物理、化学、生物，数学等未提供的功能请明确说明还在开发。不要声称完成未提供的功能。成绩建议仅供学习参考。","subjects":{},"experiments":{},"registrationEnabled":true,"aiDailyLimit":50,"homeBackground":"/images/lab-museum.png"}).to_string()])?;
    Ok(())
}
fn settings(c: &Connection) -> Result<Value, ApiError> {
    let s: String = c
        .query_row(
            "SELECT content FROM platform_settings WHERE id=1",
            [],
            |r| r.get(0),
        )
        .map_err(internal)?;
    serde_json::from_str(&s).map_err(internal)
}
async fn site(State(s): State<AppState>) -> Result<Json<Value>, ApiError> {
    with_db(&s,|c|{let v=settings(&c)?;Ok(Json(json!({"title":v["title"],"heroTitle":v["heroTitle"],"heroText":v["heroText"],"announcement":v["announcement"],"subjects":v["subjects"],"registrationEnabled":v["registrationEnabled"],"homeBackground":v["homeBackground"],"tagline":v["tagline"],"footer":v["footer"]})))}).await
}
pub(super) async fn admin_session(s: &AppState, h: &HeaderMap) -> Result<Session, ApiError> {
    let session = authenticate(s, h).await?;
    let uid = session.user_id;
    let bootstrap = std::env::var("SCIVERSE_ADMIN_USER").unwrap_or_default();
    let allowed = with_db(s, move |c| {
        let name: String = c
            .query_row("SELECT username FROM users WHERE id=?1", [uid], |r| {
                r.get(0)
            })
            .map_err(internal)?;
        let flag: i64 = c
            .query_row(
                "SELECT COALESCE((SELECT is_admin FROM platform_users WHERE user_id=?1),0)",
                [uid],
                |r| r.get(0),
            )
            .map_err(internal)?;
        Ok(flag == 1 || (!bootstrap.is_empty() && name == bootstrap))
    })
    .await?;
    if !allowed {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "仅管理员可使用后台，请登录首次安装时创建的管理员账号",
        ));
    }
    Ok(session)
}
fn audit(c: &Connection, actor: i64, action: &str, target: &str) -> Result<(), ApiError> {
    c.execute(
        "INSERT INTO admin_audit(actor,action,target) VALUES(?1,?2,?3)",
        params![actor, action, target],
    )
    .map_err(internal)?;
    Ok(())
}
async fn papers(State(s): State<AppState>) -> Result<Json<Value>, ApiError> {
    with_db(&s, |c| {
        let mut st = c
            .prepare("SELECT content FROM english_papers WHERE published=1 ORDER BY id")
            .map_err(internal)?;
        let rows = st
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(internal)?;
        let mut out = vec![];
        for row in rows {
            let mut p: Value = serde_json::from_str(&row.map_err(internal)?).map_err(internal)?;
            p.as_object_mut().unwrap().remove("sample");
            if let Some(q) = p["questions"].as_array_mut() {
                for v in q {
                    v.as_object_mut().unwrap().remove("answer");
                    v.as_object_mut().unwrap().remove("explanation");
                }
            }
            out.push(p);
        }
        Ok(Json(json!(out)))
    })
    .await
}
#[derive(Deserialize)]
struct Submission {
    paper_id: String,
    answers: HashMap<String, Value>,
    writing: Option<String>,
}
async fn submit(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(b): Json<Submission>,
) -> Result<Json<Value>, ApiError> {
    let session = authenticate(&s, &h).await?;
    require_csrf(&h, &session)?;
    with_db(&s,move|c|{let raw:Option<String>=c.query_row("SELECT content FROM english_papers WHERE id=?1 AND published=1",[&b.paper_id],|r|r.get(0)).optional().map_err(internal)?;let p:Value=serde_json::from_str(&raw.ok_or(ApiError::new(StatusCode::NOT_FOUND,"练习不存在或已下架"))?).map_err(internal)?;let qs=p["questions"].as_array().unwrap();if b.answers.len()!=qs.len()||qs.iter().any(|q|b.answers.get(q["id"].as_str().unwrap()).and_then(Value::as_u64).is_none_or(|n|n>=q["options"].as_array().unwrap().len() as u64)){return Err(ApiError::new(StatusCode::BAD_REQUEST,"请完整填写每道题的有效选项"));}let mut score=0;let mut results=vec![];for q in qs{let response=b.answers.get(q["id"].as_str().unwrap());let correct=response==Some(&q["answer"]);if correct{score+=1;}results.push(json!({"id":q["id"],"correct":correct,"answer":q["answer"],"response":response,"explanation":q["explanation"]}));}let writing=b.writing.unwrap_or_default();if qs.is_empty()&&writing.trim().is_empty(){return Err(ApiError::new(StatusCode::BAD_REQUEST,"请先完成书面表达"));}let result=json!({"paperId":b.paper_id,"title":p["title"],"grade":p["grade"],"score":score,"total":qs.len(),"results":results,"writing":writing,"sample":p["sample"],"rubric":p["rubric"]});c.execute("INSERT INTO paper_attempts(user_id,paper_id,content) VALUES(?1,?2,?3)",params![session.user_id,b.paper_id,result.to_string()]).map_err(internal)?;Ok(Json(result))}).await
}
async fn history(State(s): State<AppState>, h: HeaderMap) -> Result<Json<Value>, ApiError> {
    let session = authenticate(&s, &h).await?;
    with_db(&s,move|c|{let mut st=c.prepare("SELECT content,created_at FROM paper_attempts WHERE user_id=?1 ORDER BY id DESC LIMIT 50").map_err(internal)?;let rows=st.query_map([session.user_id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).map_err(internal)?;let mut out=vec![];for row in rows{let (raw,date)=row.map_err(internal)?;let mut v:Value=serde_json::from_str(&raw).map_err(internal)?;v["createdAt"]=json!(date);out.push(v);}Ok(Json(json!(out)))}).await
}
async fn ai_status(State(s): State<AppState>) -> Result<Json<Value>, ApiError> {
    with_db(&s,|c|{let v=settings(&c)?;Ok(Json(json!({"configured":!v["aiKey"].as_str().unwrap_or("").is_empty()&&!v["aiModel"].as_str().unwrap_or("").is_empty(),"model":v["aiModel"]})))}).await
}
#[derive(Deserialize)]
struct Chat {
    message: String,
}
async fn chat(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(b): Json<Chat>,
) -> Result<Json<Value>, ApiError> {
    let session = authenticate(&s, &h).await?;
    require_csrf(&h, &session)?;
    if b.message.trim().is_empty() || b.message.len() > 10000 {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "请输入问题，最多 10000 字节",
        ));
    }
    let uid = session.user_id;
    let (v,mut messages)=with_db(&s,move|c|{let v=settings(&c)?;let limit=v["aiDailyLimit"].as_i64().unwrap_or(50);let n:i64=c.query_row("SELECT count(*) FROM assistant_messages WHERE user_id=?1 AND role='user' AND created_at>datetime('now','-1 day')",[uid],|r|r.get(0)).map_err(internal)?;if n>=limit{return Err(ApiError::new(StatusCode::TOO_MANY_REQUESTS,"今日提问次数已用完，请明天继续"));}let mut st=c.prepare("SELECT role,content FROM assistant_messages WHERE user_id=?1 ORDER BY id DESC LIMIT 10").map_err(internal)?;let mut rows=st.query_map([uid],|r|Ok(json!({"role":r.get::<_,String>(0)?,"content":r.get::<_,String>(1)?}))).map_err(internal)?.collect::<Result<Vec<_>,_>>().map_err(internal)?;rows.reverse();Ok((v,rows))}).await?;
    let key = v["aiKey"].as_str().unwrap_or("");
    let model = v["aiModel"].as_str().unwrap_or("");
    if key.is_empty() || model.is_empty() {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "管理员尚未配置 AI 模型。成绩分析与站内推荐仍可使用。",
        ));
    }
    messages.insert(0, json!({"role":"system","content":v["aiPrompt"]}));
    messages.push(json!({"role":"user","content":b.message}));
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(45))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(internal)?;
    let response = client
        .post(format!(
            "{}/chat/completions",
            v["aiBaseUrl"].as_str().unwrap_or("").trim_end_matches('/')
        ))
        .bearer_auth(key)
        .json(&json!({"model":model,"messages":messages,"max_tokens":1400}))
        .send()
        .await
        .map_err(|_| {
            ApiError::new(
                StatusCode::BAD_GATEWAY,
                "模型连接失败，请检查后台接口地址或稍后重试",
            )
        })?;
    if !response.status().is_success() {
        return Err(ApiError::new(
            StatusCode::BAD_GATEWAY,
            "模型服务拒绝请求，请检查密钥、模型名和额度",
        ));
    }
    let body: Value = response.json().await.map_err(internal)?;
    let text = body["choices"][0]["message"]["content"]
        .as_str()
        .filter(|t| !t.is_empty() && t.len() < 100000)
        .ok_or(ApiError::new(StatusCode::BAD_GATEWAY, "模型返回格式不兼容"))?
        .to_owned();
    let saved = text.clone();
    with_db(&s, move |mut c| {
        let tx = c.transaction().map_err(internal)?;
        for (role, content) in [("user", b.message), ("assistant", saved)] {
            tx.execute(
                "INSERT INTO assistant_messages(user_id,role,content) VALUES(?1,?2,?3)",
                params![uid, role, content],
            )
            .map_err(internal)?;
        }
        tx.commit().map_err(internal)?;
        Ok(())
    })
    .await?;
    Ok(Json(json!({"message":text})))
}
async fn admin(State(s): State<AppState>, h: HeaderMap) -> Result<Json<Value>, ApiError> {
    let session = admin_session(&s, &h).await?;
    with_db(&s,move|c|{let mut v=settings(&c)?;v["hasKey"]=json!(!v["aiKey"].as_str().unwrap_or("").is_empty());v.as_object_mut().unwrap().remove("aiKey");let mut users=vec![];let mut st=c.prepare("SELECT u.id,u.username,u.email,u.grade,u.created_at,COALESCE(p.is_admin,0),COALESCE(p.disabled,0),(SELECT COALESCE(SUM(points),0) FROM point_entries WHERE user_id=u.id),u.email_verified,COALESCE((SELECT theme_mode FROM user_settings WHERE user_id=u.id),'light') FROM users u LEFT JOIN platform_users p ON u.id=p.user_id ORDER BY u.id DESC").map_err(internal)?;for r in st.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"username":r.get::<_,String>(1)?,"email":r.get::<_,String>(2)?,"grade":r.get::<_,i64>(3)?,"createdAt":r.get::<_,String>(4)?,"isAdmin":r.get::<_,i64>(5)?==1,"disabled":r.get::<_,i64>(6)?==1,"points":r.get::<_,i64>(7)?,"emailVerified":r.get::<_,i64>(8)?==1,"themeMode":r.get::<_,String>(9)?}))).map_err(internal)?{users.push(r.map_err(internal)?);}
 let mut st=c.prepare("SELECT content,published FROM english_papers ORDER BY id").map_err(internal)?;let mut papers=vec![];for r in st.query_map([],|r|Ok((r.get::<_,String>(0)?,r.get::<_,i64>(1)?))).map_err(internal)?{let (raw,publi)=r.map_err(internal)?;let mut p:Value=serde_json::from_str(&raw).map_err(internal)?;p["published"]=json!(publi==1);papers.push(p);}
 let mut st=c.prepare("SELECT actor,action,target,created_at FROM admin_audit ORDER BY id DESC LIMIT 100").map_err(internal)?;let logs=st.query_map([],|r|Ok(json!({"actor":r.get::<_,i64>(0)?,"action":r.get::<_,String>(1)?,"target":r.get::<_,String>(2)?,"date":r.get::<_,String>(3)?}))).map_err(internal)?.collect::<Result<Vec<_>,_>>().map_err(internal)?;
 let attempts:i64=c.query_row("SELECT count(*) FROM paper_attempts",[],|r|r.get(0)).map_err(internal)?;Ok(Json(json!({"settings":v,"users":users,"papers":papers,"audit":logs,"attempts":attempts,"selfId":session.user_id})))}).await
}
async fn save_settings(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(mut v): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    let session = admin_session(&s, &h).await?;
    require_csrf(&h, &session)?;
    if !v.is_object() || v.to_string().len() > 240000 {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "配置格式错误或过长"));
    }
    let url = v["aiBaseUrl"].as_str().unwrap_or("");
    if !url.starts_with("https://")
        && !url.starts_with("http://127.0.0.1:")
        && !url.starts_with("http://localhost:")
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "模型地址须使用 HTTPS，本机服务可用 localhost HTTP",
        ));
    }
    let parsed = reqwest::Url::parse(url)
        .map_err(|_| ApiError::new(StatusCode::BAD_REQUEST, "模型地址无效"))?;
    if !parsed.username().is_empty() || parsed.password().is_some() || parsed.query().is_some() {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "模型地址不要包含凭据或查询参数",
        ));
    }
    validate_settings(&v)?;
    with_db(&s, move |c| {
        if v["aiKey"].as_str().unwrap_or("").is_empty() {
            v["aiKey"] = settings(&c)?["aiKey"].clone();
        }
        if v["clearKey"] == true {
            v["aiKey"] = json!("");
        }
        v.as_object_mut().unwrap().remove("clearKey");
        v.as_object_mut().unwrap().remove("hasKey");
        c.execute(
            "UPDATE platform_settings SET content=?1 WHERE id=1",
            [v.to_string()],
        )
        .map_err(internal)?;
        audit(&c, session.user_id, "保存网站与 AI 配置", "settings")?;
        Ok(Json(json!({"ok":true})))
    })
    .await
}
async fn save_paper(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(v): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    let session = admin_session(&s, &h).await?;
    require_csrf(&h, &session)?;
    let id = v["id"].as_str().unwrap_or("");
    let qs = v["questions"].as_array();
    if id.is_empty()
        || id.len() > 100
        || !matches!(v["grade"].as_i64(), Some(7..=9))
        || v["title"].as_str().unwrap_or("").is_empty()
        || !v["passage"].is_string()
        || qs.is_none()
        || qs.unwrap().len() > 100
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "题目需包含 id、7—9 年级、标题、材料及 questions 数组",
        ));
    }
    let mut ids = std::collections::HashSet::new();
    for q in qs.unwrap() {
        let opts = q["options"].as_array();
        let answer = q["answer"].as_u64();
        if !q["id"].is_string()
            || !ids.insert(q["id"].as_str().unwrap())
            || !q["prompt"].is_string()
            || !q["explanation"].is_string()
            || opts.is_none()
            || opts.unwrap().len() < 2
            || opts.unwrap().iter().any(|v| !v.is_string())
            || answer.is_none()
            || answer.unwrap() >= opts.unwrap().len() as u64
        {
            return Err(ApiError::new(
                StatusCode::BAD_REQUEST,
                "小题 id 必须唯一，选项至少两个，answer 是从 0 开始的正确选项序号，并须有解析",
            ));
        }
    }
    let owned = id.to_owned();
    with_db(&s,move|c|{c.execute("INSERT INTO english_papers(id,content,published) VALUES(?1,?2,?3) ON CONFLICT(id) DO UPDATE SET content=excluded.content,published=excluded.published",params![owned,v.to_string(),i64::from(v["published"]==true)]).map_err(internal)?;audit(&c,session.user_id,"保存题目",&owned)?;Ok(Json(json!({"ok":true})))}).await
}
async fn save_user(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(v): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    let session = admin_session(&s, &h).await?;
    require_csrf(&h, &session)?;
    let id = v["id"].as_i64().unwrap_or(0);
    let username = v["username"].as_str().unwrap_or("").trim().to_owned();
    let email = v["email"].as_str().unwrap_or("").trim().to_owned();
    let grade = v["grade"].as_i64().unwrap_or(0);
    let points = v["points"].as_i64().unwrap_or(-1);
    if !(3..=24).contains(&username.chars().count())
        || !username.chars().all(|c| c.is_alphanumeric() || c == '_')
        || email.len() > 254
        || email.starts_with('@')
        || email.split('@').count() != 2
        || !email.split('@').last().unwrap_or("").contains('.')
        || email.chars().any(char::is_whitespace)
        || !(7..=9).contains(&grade)
        || !(0..=1000000).contains(&points)
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "请检查用户名（3—24 位中文、字母、数字、下划线）、邮箱、年级和积分（0—1000000）",
        ));
    }
    if id == session.user_id && (v["disabled"] == true || v["isAdmin"] == false) {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "不能停用或撤销当前管理员自身权限",
        ));
    }
    let password = v["password"].as_str().unwrap_or("");
    let hash = if password.is_empty() {
        None
    } else {
        if !(10..=128).contains(&password.chars().count())
            || !password.chars().any(char::is_alphabetic)
            || !password.chars().any(|c| c.is_numeric())
        {
            return Err(ApiError::new(
                StatusCode::BAD_REQUEST,
                "新密码须为 10—128 位，包含字母和数字",
            ));
        }
        Some(
            Argon2::default()
                .hash_password(password.as_bytes(), &SaltString::generate(&mut SaltRng))
                .map_err(internal)?
                .to_string(),
        )
    };
    with_db(&s,move|mut c|{let tx=c.transaction().map_err(internal)?;let id=if id==0 {if hash.is_none(){return Err(ApiError::new(StatusCode::BAD_REQUEST,"新建用户必须设置密码"));}tx.execute("INSERT INTO users(username,email,grade,password_hash) VALUES(?1,?2,?3,?4)",params![username,email,grade,hash.as_ref().unwrap()]).map_err(|_|ApiError::new(StatusCode::CONFLICT,"用户名或邮箱已存在"))?;let uid=tx.last_insert_rowid();tx.execute("INSERT INTO user_settings(user_id) VALUES(?1)",[uid]).map_err(internal)?;uid}else{id};let found=tx.execute("UPDATE users SET username=?1,email=?2,grade=?3 WHERE id=?4",params![username,email,grade,id]).map_err(|_|ApiError::new(StatusCode::CONFLICT,"用户名或邮箱已存在"))?;if found==0{return Err(ApiError::new(StatusCode::NOT_FOUND,"用户不存在"));}tx.execute("INSERT INTO platform_users(user_id,is_admin,disabled) VALUES(?1,?2,?3) ON CONFLICT(user_id) DO UPDATE SET is_admin=excluded.is_admin,disabled=excluded.disabled",params![id,i64::from(v["isAdmin"]==true),i64::from(v["disabled"]==true)]).map_err(internal)?;let current:i64=tx.query_row("SELECT COALESCE(SUM(points),0) FROM point_entries WHERE user_id=?1",[id],|r|r.get(0)).map_err(internal)?;tx.execute("INSERT INTO point_entries(user_id,source_type,source_key,points) VALUES(?1,'admin',?2,?3)",params![id,random_token(),points-current]).map_err(internal)?;let mode=v["themeMode"].as_str().unwrap_or("light");if !matches!(mode,"light"|"dark"|"system"){return Err(ApiError::new(StatusCode::BAD_REQUEST,"明暗模式无效"));}tx.execute("UPDATE user_settings SET theme_style='tech',theme_mode=?1 WHERE user_id=?2",params![mode,id]).map_err(internal)?;tx.execute("UPDATE users SET email_verified=?1 WHERE id=?2",params![i64::from(v["emailVerified"]==true),id]).map_err(internal)?;if let Some(items)=v["achievements"].as_array(){tx.execute("DELETE FROM user_achievements WHERE user_id=?1",[id]).map_err(internal)?;for a in items{tx.execute("INSERT INTO user_achievements(user_id,achievement_id) VALUES(?1,?2)",params![id,a.as_str().unwrap_or("")]).map_err(|_|ApiError::new(StatusCode::BAD_REQUEST,"成就编号无效"))?;}}if let Some(hash)=hash{tx.execute("UPDATE users SET password_hash=?1 WHERE id=?2",params![hash,id]).map_err(internal)?;tx.execute("DELETE FROM sessions WHERE user_id=?1",[id]).map_err(internal)?;}if v["disabled"]==true{tx.execute("DELETE FROM sessions WHERE user_id=?1",[id]).map_err(internal)?;}audit(&tx,session.user_id,"修改用户资料／权限／积分",&id.to_string())?;tx.commit().map_err(internal)?;Ok(Json(json!({"ok":true})))}).await
}

fn validate_settings(v: &Value) -> Result<(), ApiError> {
    let bad = || {
        ApiError::new(
            StatusCode::BAD_REQUEST,
            "配置字段或长度无效，请检查标题、学科及实验配置",
        )
    };
    for key in [
        "title",
        "heroTitle",
        "heroText",
        "announcement",
        "aiBaseUrl",
        "aiModel",
        "aiPrompt",
    ] {
        if !v[key].is_string() || v[key].as_str().unwrap().len() > 6000 {
            return Err(bad());
        }
    }
    if let Some(n) = v.get("aiDailyLimit") {
        if !matches!(n.as_i64(), Some(1..=10000)) {
            return Err(bad());
        }
    }
    if let Some(n) = v.get("registrationEnabled") {
        if !n.is_boolean() {
            return Err(bad());
        }
    }
    if let Some(path) = v.get("homeBackground") {
        let p = path.as_str().ok_or_else(bad)?;
        if !p.starts_with("/images/")
            || p.contains("..")
            || p.chars().any(|c| matches!(c, '\'' | '"' | '(' | ')'))
        {
            return Err(bad());
        }
    }
    for key in ["tagline","footer"] {if let Some(t)=v.get(key){if !t.is_string()||t.as_str().unwrap().len()>3000{return Err(bad());}}}
    let subjects = v["subjects"].as_object().ok_or_else(bad)?;
    for (key, item) in subjects {
        if !SUBJECT_IDS.contains(&key.as_str()) || !item.is_object() {
            return Err(bad());
        }
        for field in ["name", "description"] {
            if let Some(t) = item.get(field) {
                if !t.is_string() {
                    return Err(bad());
                }
            }
        }
        if let Some(a) = item.get("topics") {
            if a.as_array()
                .is_none_or(|a| a.len() > 20 || a.iter().any(|x| !x.is_string()))
            {
                return Err(bad());
            }
        }
        if let Some(b) = item.get("enabled") {
            if !b.is_boolean() {
                return Err(bad());
            }
        }
    }
    if let Some(entries) = v.get("experiments") {
        for (key, item) in entries.as_object().ok_or_else(bad)? {
            if !key.starts_with("basic:")
                && !key.starts_with("physics:")
                && !key.starts_with("chemistry:")
            {
                return Err(bad());
            }
            if !item.is_object() {
                return Err(bad());
            }
            for field in [
                "title",
                "topic",
                "guide",
                "description",
                "goal",
                "modelNote",
            ] {
                if let Some(t) = item.get(field) {
                    if !t.is_string() {
                        return Err(bad());
                    }
                }
            }
            if let Some(b) = item.get("enabled") {
                if !b.is_boolean() {
                    return Err(bad());
                }
            }
        }
    }
    Ok(())
}
pub fn apply_lab_overrides(c: &Connection, labs: Vec<Value>) -> Result<Vec<Value>, ApiError> {
    let cfg = settings(c)?;
    let mut out = vec![];
    for mut lab in labs {
        let key = format!("basic:{}", lab["id"].as_str().unwrap_or(""));
        let edit = &cfg["experiments"][&key];
        if edit["enabled"] == false {
            continue;
        }
        for field in ["title", "topic", "description", "goal", "modelNote"] {
            if edit[field].is_string() {
                lab[field] = edit[field].clone();
            }
        }
        out.push(lab);
    }
    Ok(out)
}
pub fn registration_open(c: &Connection) -> Result<bool, ApiError> {
    Ok(settings(c)?["registrationEnabled"] != false)
}

async fn chat_history(State(s):State<AppState>,h:HeaderMap)->Result<Json<Value>,ApiError>{
 let session=authenticate(&s,&h).await?;with_db(&s,move|c|{let mut st=c.prepare("SELECT role,content FROM assistant_messages WHERE user_id=?1 ORDER BY id DESC LIMIT 50").map_err(internal)?;let mut rows=st.query_map([session.user_id],|r|Ok(json!({"role":if r.get::<_,String>(0)?=="user" {"你"}else{"学习助手"},"text":r.get::<_,String>(1)?}))).map_err(internal)?.collect::<Result<Vec<_>,_>>().map_err(internal)?;rows.reverse();Ok(Json(json!(rows)))}).await
}
