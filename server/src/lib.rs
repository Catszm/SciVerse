pub mod db;
mod english;
mod platform;
mod installation;
mod worksheets;
pub mod english_content;
mod lab_workspaces;
mod science;
pub mod textbooks;

use argon2::{
    password_hash::{
        rand_core::OsRng as SaltRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString,
    },
    Argon2,
};
use axum::{
    extract::{DefaultBodyLimit, Request, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
    Json, Router,
};
use rand::{rngs::OsRng, RngCore};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::PathBuf;

const SESSION_SECONDS: i64 = 7 * 24 * 60 * 60;
const SUBJECT_IDS: [&str; 4] = ["english", "biology", "physics", "chemistry"];

#[derive(Clone)]
pub struct AppState {
    pub db_path: PathBuf,
}

pub fn app(state: AppState) -> Router {
    Router::new()
        .merge(platform::routes())
        .merge(installation::routes())
        .merge(worksheets::routes())
        .route("/api/health", get(health))
        .route("/api/auth/register", post(register))
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/me", get(me))
        .route(
            "/api/auth/request-email-verification",
            post(mail_unavailable),
        )
        .route("/api/auth/request-password-reset", post(mail_unavailable))
        .route("/api/me/grade", patch(update_grade))
        .route("/api/me/theme", patch(update_theme))
        .route("/api/learning/visits", post(record_visit))
        .route("/api/learning/records", get(learning_records))
        .route("/api/learning/wrong-answers", get(wrong_answers))
        .route("/api/learning/word-progress", get(word_progress))
        .route("/api/english/catalog", get(english::catalog))
        .route("/api/english/textbooks", get(textbooks::catalog))
        .route("/api/english/state", get(english::state))
        .route("/api/english/runs", post(english::start))
        .route("/api/english/runs/{id}", get(english::resume))
        .route("/api/english/runs/{id}/answer", post(english::answer))
        .route("/api/science/catalog", get(science::catalog))
        .route("/api/science/state", get(science::state))
        .route(
            "/api/science/workspaces/{subject}",
            get(lab_workspaces::load).post(lab_workspaces::save),
        )
        .route(
            "/api/science/experiments/{id}/observe",
            post(science::observe),
        )
        .route(
            "/api/science/experiments/{id}/report",
            post(science::report),
        )
        .layer(DefaultBodyLimit::max(16 * 1024))
        .layer(middleware::from_fn(protect_request))
        .with_state(state)
}

async fn protect_request(request: Request, next: Next) -> Response {
    if request.method() != axum::http::Method::GET {
        let headers = request.headers();
        let cross_site =
            headers.get("sec-fetch-site").and_then(|h| h.to_str().ok()) == Some("cross-site");
        let bad_origin = headers
            .get(header::ORIGIN)
            .and_then(|h| h.to_str().ok())
            .map(|origin| {
                let same_host = headers.get(header::HOST).and_then(|h|h.to_str().ok())
                    .is_some_and(|host|origin==format!("http://{host}") || origin==format!("https://{host}"));
                !same_host && !std::env::var("SCIVERSE_ALLOWED_ORIGINS").unwrap_or_default().split(',').any(|allowed| !allowed.trim().is_empty() && allowed.trim()==origin) && !matches!(
                    origin,
                    "http://127.0.0.1:5173"
                        | "http://localhost:5173"
                        | "http://127.0.0.1:4173"
                        | "http://localhost:4173"
                        | "http://127.0.0.1:3001"
                )
            })
            .unwrap_or(false);
        if cross_site || bad_origin {
            return ApiError::new(StatusCode::FORBIDDEN, "请求来源不受信任").into_response();
        }
    }
    let mut response = next.run(request).await;
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    response
}

#[derive(Debug)]
struct ApiError {
    status: StatusCode,
    message: &'static str,
}

impl ApiError {
    fn new(status: StatusCode, message: &'static str) -> Self {
        Self { status, message }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (
            self.status,
            Json(serde_json::json!({ "error": self.message })),
        )
            .into_response()
    }
}

fn internal(error: impl std::fmt::Display) -> ApiError {
    eprintln!("API 数据处理失败：{error}");
    ApiError::new(
        StatusCode::INTERNAL_SERVER_ERROR,
        "服务暂时不可用，请稍后重试",
    )
}

async fn with_db<T, F>(state: &AppState, task: F) -> Result<T, ApiError>
where
    T: Send + 'static,
    F: FnOnce(Connection) -> Result<T, ApiError> + Send + 'static,
{
    let path = installation::active_path(&state.db_path)?;
    tokio::task::spawn_blocking(move || {
        let connection = db::open_db(&path).map_err(internal)?;
        task(connection)
    })
    .await
    .map_err(internal)?
}

fn random_token() -> String {
    let mut bytes = [0_u8; 32];
    OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

fn token_hash(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

fn session_cookie(token: &str, max_age: i64) -> HeaderValue {
    let secure = if std::env::var("SCIVERSE_COOKIE_SECURE").as_deref() == Ok("1") {
        "; Secure"
    } else {
        ""
    };
    HeaderValue::from_str(&format!(
        "sciverse_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={max_age}{secure}"
    ))
    .expect("valid cookie header")
}

fn read_cookie(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(header::COOKIE)?
        .to_str()
        .ok()?
        .split(';')
        .find_map(|part| {
            let (name, value) = part.trim().split_once('=')?;
            (name == "sciverse_session"
                && value.len() == 64
                && value.bytes().all(|b| b.is_ascii_hexdigit()))
            .then_some(value)
        })
}

#[derive(Clone)]
struct Session {
    user_id: i64,
    token_hash: String,
    csrf_token: String,
}

async fn authenticate(state: &AppState, headers: &HeaderMap) -> Result<Session, ApiError> {
    let token = read_cookie(headers)
        .ok_or_else(|| ApiError::new(StatusCode::UNAUTHORIZED, "请先登录"))?
        .to_owned();
    with_db(state, move |connection| {
        connection
            .query_row(
                "SELECT user_id, token_hash, csrf_token FROM sessions WHERE token_hash = ?1 AND expires_at > unixepoch() AND user_id NOT IN (SELECT user_id FROM platform_users WHERE disabled=1)",
                [token_hash(&token)],
                |row| {
                    Ok(Session {
                        user_id: row.get(0)?,
                        token_hash: row.get(1)?,
                        csrf_token: row.get(2)?,
                    })
                },
            )
            .optional()
            .map_err(internal)?
            .ok_or_else(|| ApiError::new(StatusCode::UNAUTHORIZED, "登录已失效，请重新登录"))
    })
    .await
}

fn require_csrf(headers: &HeaderMap, session: &Session) -> Result<(), ApiError> {
    let supplied = headers
        .get("x-csrf-token")
        .and_then(|value| value.to_str().ok());
    if supplied == Some(session.csrf_token.as_str()) {
        Ok(())
    } else {
        Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "操作验证失败，请刷新页面后重试",
        ))
    }
}

fn insert_session(connection: &Connection, user_id: i64) -> Result<(String, String), ApiError> {
    connection
        .execute("DELETE FROM sessions WHERE expires_at <= unixepoch()", [])
        .map_err(internal)?;
    let token = random_token();
    let csrf = random_token();
    connection
        .execute(
            "INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES(?1,?2,?3,unixepoch()+?4)",
            params![token_hash(&token), user_id, csrf, SESSION_SECONDS],
        )
        .map_err(internal)?;
    Ok((token, csrf))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SettingsDto {
    theme_style: String,
    theme_mode: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AchievementDto {
    id: String,
    title: String,
    description: String,
    earned_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RecordDto {
    id: i64,
    subject_id: String,
    subject_name: String,
    activity_kind: String,
    activity_title: String,
    outcome: String,
    created_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AccountDto {
    id: i64,
    username: String,
    email: String,
    grade: i64,
    points: i64,
    explored_subjects: i64,
    total_activities: i64,
    wrong_count: i64,
    word_count: i64,
    english: english::Summary,
    settings: SettingsDto,
    achievements: Vec<AchievementDto>,
    recent_records: Vec<RecordDto>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AuthPayload {
    account: AccountDto,
    csrf_token: String,
}

fn load_records(
    connection: &Connection,
    user_id: i64,
    limit: i64,
) -> Result<Vec<RecordDto>, ApiError> {
    let mut statement = connection
        .prepare(
            "SELECT r.id,r.subject_id,s.name_zh,r.activity_kind,r.outcome,r.created_at,COALESCE(e.title_zh,s.name_zh) \
             FROM learning_records r JOIN subjects s ON s.id=r.subject_id LEFT JOIN experiments e ON r.activity_kind='experiment_practice' AND e.id=r.activity_key \
             WHERE r.user_id=?1 ORDER BY r.created_at DESC,r.id DESC LIMIT ?2",
        )
        .map_err(internal)?;
    let rows = statement
        .query_map(params![user_id, limit], |row| {
            Ok(RecordDto {
                id: row.get(0)?,
                subject_id: row.get(1)?,
                subject_name: row.get(2)?,
                activity_kind: row.get(3)?,
                activity_title: row.get(6)?,
                outcome: row.get(4)?,
                created_at: row.get(5)?,
            })
        })
        .map_err(internal)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(internal)
}

fn load_account(connection: &Connection, user_id: i64) -> Result<AccountDto, ApiError> {
    let (username, email, grade, theme_style, theme_mode) = connection
        .query_row(
            "SELECT u.username,u.email,u.grade,s.theme_style,s.theme_mode \
             FROM users u JOIN user_settings s ON s.user_id=u.id WHERE u.id=?1",
            [user_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .map_err(internal)?;
    let points = connection
        .query_row(
            "SELECT COALESCE(SUM(points),0) FROM point_entries WHERE user_id=?1",
            [user_id],
            |row| row.get(0),
        )
        .map_err(internal)?;
    let explored_subjects = connection
        .query_row(
            "SELECT COUNT(*) FROM point_entries WHERE user_id=?1 AND source_type='first_subject_visit' AND source_key<>'math'",
            [user_id],
            |row| row.get(0),
        )
        .map_err(internal)?;
    let total_activities = connection
        .query_row(
            "SELECT COUNT(*) FROM learning_records WHERE user_id=?1",
            [user_id],
            |row| row.get(0),
        )
        .map_err(internal)?;
    let wrong_count = connection
        .query_row(
            "SELECT COUNT(*) FROM answer_attempts WHERE user_id=?1 AND is_correct=0",
            [user_id],
            |row| row.get(0),
        )
        .map_err(internal)?;
    let word_count = connection
        .query_row(
            "SELECT COUNT(*) FROM word_memory_records WHERE user_id=?1",
            [user_id],
            |row| row.get(0),
        )
        .map_err(internal)?;
    let mut statement = connection
        .prepare(
            "SELECT a.id,a.title_zh,a.description_zh,ua.earned_at FROM user_achievements ua \
             JOIN achievements a ON a.id=ua.achievement_id WHERE ua.user_id=?1 ORDER BY ua.earned_at DESC",
        )
        .map_err(internal)?;
    let achievements = statement
        .query_map([user_id], |row| {
            Ok(AchievementDto {
                id: row.get(0)?,
                title: row.get(1)?,
                description: row.get(2)?,
                earned_at: row.get(3)?,
            })
        })
        .map_err(internal)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(internal)?;
    Ok(AccountDto {
        id: user_id,
        username,
        email,
        grade,
        points,
        explored_subjects,
        total_activities,
        wrong_count,
        word_count,
        english: english::summary(connection, user_id)?,
        settings: SettingsDto {
            theme_style,
            theme_mode,
        },
        achievements,
        recent_records: load_records(connection, user_id, 8)?,
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RegisterRequest {
    username: String,
    email: String,
    password: String,
    confirm_password: String,
    grade: i64,
    theme_style: String,
    theme_mode: String,
}

fn valid_theme(style: &str, mode: &str) -> bool {
    matches!(style, "tech" | "realistic") && matches!(mode, "light" | "dark" | "system")
}

fn validate_register(body: &RegisterRequest) -> Result<(String, String), ApiError> {
    let username = body.username.trim().to_owned();
    let count = username.chars().count();
    if !(3..=24).contains(&count) || !username.chars().all(|c| c.is_alphanumeric() || c == '_') {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "用户名须为 3 至 24 位中文、字母、数字或下划线",
        ));
    }
    let email = body.email.trim().to_lowercase();
    let parts: Vec<&str> = email.split('@').collect();
    if email.len() > 254
        || parts.len() != 2
        || parts[0].is_empty()
        || !parts[1].contains('.')
        || email.chars().any(char::is_whitespace)
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "请输入有效的邮箱地址",
        ));
    }
    if !(10..=128).contains(&body.password.chars().count())
        || !body.password.chars().any(char::is_alphabetic)
        || !body.password.chars().any(|c| c.is_numeric())
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "密码须为 10 至 128 位，且包含字母和数字",
        ));
    }
    if body.password != body.confirm_password {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "两次输入的密码不一致",
        ));
    }
    if !matches!(body.grade, 7..=9) {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "请选择七、八或九年级",
        ));
    }
    if !valid_theme(&body.theme_style, &body.theme_mode) {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "主题设置无效"));
    }
    Ok((username, email))
}

fn auth_response(payload: AuthPayload, token: &str) -> Response {
    let mut response = Json(payload).into_response();
    response
        .headers_mut()
        .insert(header::SET_COOKIE, session_cookie(token, SESSION_SECONDS));
    response
}

async fn register(
    State(state): State<AppState>,
    Json(body): Json<RegisterRequest>,
) -> Result<Response, ApiError> {
    let (username, email) = validate_register(&body)?;
    with_db(&state, move |mut connection| {
        if !platform::registration_open(&connection)? { return Err(ApiError::new(StatusCode::FORBIDDEN,"管理员已关闭公开注册")); }
        let salt = SaltString::generate(&mut SaltRng);
        let password_hash = Argon2::default()
            .hash_password(body.password.as_bytes(), &salt)
            .map_err(internal)?
            .to_string();
        let transaction = connection.transaction().map_err(internal)?;
        let inserted = transaction.execute(
            "INSERT INTO users(username,email,password_hash,grade) VALUES(?1,?2,?3,?4)",
            params![username, email, password_hash, body.grade],
        );
        match inserted {
            Ok(_) => {}
            Err(rusqlite::Error::SqliteFailure(error, _))
                if error.code == rusqlite::ErrorCode::ConstraintViolation =>
            {
                return Err(ApiError::new(StatusCode::CONFLICT, "用户名或邮箱已被使用"));
            }
            Err(error) => return Err(internal(error)),
        }
        let user_id = transaction.last_insert_rowid();
        transaction
            .execute(
                "INSERT INTO user_settings(user_id,theme_style,theme_mode) VALUES(?1,?2,?3)",
                params![user_id, body.theme_style, body.theme_mode],
            )
            .map_err(internal)?;
        transaction
            .execute(
                "INSERT INTO user_achievements(user_id,achievement_id) VALUES(?1,'first_launch')",
                [user_id],
            )
            .map_err(internal)?;
        transaction.commit().map_err(internal)?;
        let (token, csrf_token) = insert_session(&connection, user_id)?;
        let account = load_account(&connection, user_id)?;
        Ok(auth_response(
            AuthPayload {
                account,
                csrf_token,
            },
            &token,
        ))
    })
    .await
}

#[derive(Deserialize)]
struct LoginRequest {
    identifier: String,
    password: String,
}

async fn login(
    State(state): State<AppState>,
    Json(body): Json<LoginRequest>,
) -> Result<Response, ApiError> {
    if body.identifier.len() > 254 || body.password.len() > 512 {
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "用户名、邮箱或密码不正确",
        ));
    }
    with_db(&state, move |connection| {
        let identifier=body.identifier.trim().to_lowercase();
        connection.execute("DELETE FROM login_failures WHERE window_start < unixepoch()-900",[]).map_err(internal)?;
        let attempts:i64=connection.query_row("SELECT COALESCE((SELECT attempts FROM login_failures WHERE identifier=?1),0)",[&identifier],|row|row.get(0)).map_err(internal)?;
        if attempts>=10 {return Err(ApiError::new(StatusCode::TOO_MANY_REQUESTS,"尝试次数过多，请 15 分钟后重试"));}
        let user = connection.query_row(
            "SELECT id,password_hash FROM users WHERE (username=?1 COLLATE NOCASE OR email=?1 COLLATE NOCASE) AND id NOT IN (SELECT user_id FROM platform_users WHERE disabled=1)",
            [body.identifier.trim()],
            |row| Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?)),
        ).optional().map_err(internal)?;
        let Some((user_id, saved_hash)) = user else {
            connection.execute("INSERT INTO login_failures(identifier,attempts,window_start) VALUES(?1,1,unixepoch()) ON CONFLICT(identifier) DO UPDATE SET attempts=attempts+1",[&identifier]).map_err(internal)?;
            return Err(ApiError::new(StatusCode::UNAUTHORIZED,"用户名、邮箱或密码不正确"));
        };
        let parsed_hash = PasswordHash::new(&saved_hash).map_err(internal)?;
        if Argon2::default().verify_password(body.password.as_bytes(), &parsed_hash).is_err() {
            connection.execute("INSERT INTO login_failures(identifier,attempts,window_start) VALUES(?1,1,unixepoch()) ON CONFLICT(identifier) DO UPDATE SET attempts=attempts+1",[&identifier]).map_err(internal)?;
            return Err(ApiError::new(StatusCode::UNAUTHORIZED, "用户名、邮箱或密码不正确"));
        }
        connection.execute("DELETE FROM login_failures WHERE identifier=?1",[identifier]).map_err(internal)?;
        let (token, csrf_token) = insert_session(&connection, user_id)?;
        let account = load_account(&connection, user_id)?;
        Ok(auth_response(AuthPayload { account, csrf_token }, &token))
    }).await
}

async fn me(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<AuthPayload>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    let user_id = session.user_id;
    let account = with_db(&state, move |connection| load_account(&connection, user_id)).await?;
    Ok(Json(AuthPayload {
        account,
        csrf_token: session.csrf_token,
    }))
}

async fn logout(State(state): State<AppState>, headers: HeaderMap) -> Result<Response, ApiError> {
    let session = authenticate(&state, &headers).await?;
    require_csrf(&headers, &session)?;
    with_db(&state, move |connection| {
        connection
            .execute(
                "DELETE FROM sessions WHERE token_hash=?1",
                [session.token_hash],
            )
            .map_err(internal)?;
        Ok(())
    })
    .await?;
    let mut response = StatusCode::NO_CONTENT.into_response();
    response
        .headers_mut()
        .insert(header::SET_COOKIE, session_cookie("", 0));
    Ok(response)
}

#[derive(Deserialize)]
struct GradeRequest {
    grade: i64,
}

async fn update_grade(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<GradeRequest>,
) -> Result<Json<AccountDto>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    require_csrf(&headers, &session)?;
    if !matches!(body.grade, 7..=9) {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "请选择七、八或九年级",
        ));
    }
    with_db(&state, move |connection| {
        connection
            .execute(
                "UPDATE users SET grade=?1 WHERE id=?2",
                params![body.grade, session.user_id],
            )
            .map_err(internal)?;
        load_account(&connection, session.user_id).map(Json)
    })
    .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ThemeRequest {
    theme_style: String,
    theme_mode: String,
}

async fn update_theme(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<ThemeRequest>,
) -> Result<Json<AccountDto>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    require_csrf(&headers, &session)?;
    if !valid_theme(&body.theme_style, &body.theme_mode) {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "主题设置无效"));
    }
    with_db(&state, move |connection| {
        connection
            .execute(
                "UPDATE user_settings SET theme_style=?1,theme_mode=?2 WHERE user_id=?3",
                params![body.theme_style, body.theme_mode, session.user_id],
            )
            .map_err(internal)?;
        load_account(&connection, session.user_id).map(Json)
    })
    .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VisitRequest {
    subject_id: String,
}

async fn record_visit(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<VisitRequest>,
) -> Result<Json<AccountDto>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    require_csrf(&headers, &session)?;
    if !SUBJECT_IDS.contains(&body.subject_id.as_str()) {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "学科不存在"));
    }
    with_db(&state, move |mut connection| {
        let transaction = connection.transaction().map_err(internal)?;
        transaction.execute(
            "INSERT OR IGNORE INTO learning_records(user_id,subject_id,activity_kind,activity_key,outcome) \
             VALUES(?1,?2,'subject_visit',?2,'visited')",
            params![session.user_id, body.subject_id],
        ).map_err(internal)?;
        transaction.execute(
            "INSERT OR IGNORE INTO point_entries(user_id,source_type,source_key,points) \
             VALUES(?1,'first_subject_visit',?2,5)",
            params![session.user_id, body.subject_id],
        ).map_err(internal)?;
        let explored: i64 = transaction.query_row(
            "SELECT COUNT(*) FROM point_entries WHERE user_id=?1 AND source_type='first_subject_visit' AND source_key<>'math'",
            [session.user_id], |row| row.get(0),
        ).map_err(internal)?;
        if explored == 4 {
            transaction.execute(
                "INSERT OR IGNORE INTO user_achievements(user_id,achievement_id) VALUES(?1,'five_subjects')",
                [session.user_id],
            ).map_err(internal)?;
            transaction.execute(
                "INSERT OR IGNORE INTO point_entries(user_id,source_type,source_key,points) VALUES(?1,'achievement','five_subjects',20)",
                [session.user_id],
            ).map_err(internal)?;
        }
        transaction.commit().map_err(internal)?;
        load_account(&connection, session.user_id).map(Json)
    }).await
}

async fn learning_records(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<RecordDto>>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    with_db(&state, move |connection| {
        load_records(&connection, session.user_id, 50).map(Json)
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WrongAnswerDto {
    question_id: String,
    prompt: String,
    submitted_answer: String,
    explanation: String,
    created_at: String,
}

async fn wrong_answers(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<WrongAnswerDto>>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    with_db(&state, move |connection| {
        let mut statement = connection
            .prepare(
                "SELECT q.id,q.prompt_zh,a.submitted_answer,q.explanation_zh,a.created_at \
             FROM answer_attempts a JOIN questions q ON q.id=a.question_id \
             WHERE a.user_id=?1 AND a.is_correct=0 ORDER BY a.created_at DESC,a.id DESC LIMIT 50",
            )
            .map_err(internal)?;
        let result = statement
            .query_map([session.user_id], |row| {
                Ok(WrongAnswerDto {
                    question_id: row.get(0)?,
                    prompt: row.get(1)?,
                    submitted_answer: row.get(2)?,
                    explanation: row.get(3)?,
                    created_at: row.get(4)?,
                })
            })
            .map_err(internal)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(internal)?;
        Ok(Json(result))
    })
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WordProgressDto {
    word_id: String,
    spelling: String,
    recognizes: bool,
    recalls: bool,
    spells: bool,
    uses_in_context: bool,
    mastery_level: i64,
    next_review_at: Option<String>,
}

async fn word_progress(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<WordProgressDto>>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    with_db(&state, move |connection| {
        let mut statement = connection.prepare(
            "SELECT w.id,w.spelling,m.recognizes,m.recalls,m.spells,m.uses_in_context,m.mastery_level,m.next_review_at \
             FROM word_memory_records m JOIN words w ON w.id=m.word_id \
             WHERE m.user_id=?1 ORDER BY m.updated_at DESC LIMIT 100",
        ).map_err(internal)?;
        let result = statement.query_map([session.user_id], |row| {
            Ok(WordProgressDto {
                word_id: row.get(0)?, spelling: row.get(1)?, recognizes: row.get::<_, i64>(2)? != 0,
                recalls: row.get::<_, i64>(3)? != 0, spells: row.get::<_, i64>(4)? != 0,
                uses_in_context: row.get::<_, i64>(5)? != 0, mastery_level: row.get(6)?, next_review_at: row.get(7)?,
            })
        }).map_err(internal)?.collect::<Result<Vec<_>, _>>().map_err(internal)?;
        Ok(Json(result))
    }).await
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ok" }))
}

async fn mail_unavailable() -> ApiError {
    ApiError::new(StatusCode::NOT_IMPLEMENTED, "本地版本尚未接入邮件服务")
}
