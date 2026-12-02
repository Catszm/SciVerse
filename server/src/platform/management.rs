use super::*;
use axum::extract::Path;
use rusqlite::types::ValueRef;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/admin/users/{id}", get(user_details))
        .route("/api/admin/user-record", post(remove_record))
        .route("/api/admin/catalog", get(catalog))
        .route("/api/labs/{subject}/catalog", get(engine_catalog))
}

// Only these fixed queries and tables may be used for account records.
fn record_queries() -> Vec<(&'static str, &'static str)> {
    vec![
        ("worksheet_attempts", "SELECT id,paper_id,content,created_at FROM worksheet_attempts WHERE user_id=?1 ORDER BY id DESC LIMIT 100"),
        ("paper_attempts", "SELECT id,paper_id,content,created_at FROM paper_attempts WHERE user_id=?1 ORDER BY id DESC LIMIT 100"),
        ("science_reports", "SELECT id,experiment_id,request_json,response_json,created_at FROM science_reports WHERE user_id=?1 ORDER BY id DESC LIMIT 100"),
        ("lab_workspaces", "SELECT rowid AS id,subject_id,title,scene_json,notes,revision,updated_at FROM lab_workspaces WHERE user_id=?1 ORDER BY updated_at DESC LIMIT 100"),
        ("learning_records", "SELECT id,subject_id,activity_kind,activity_key,outcome,score_earned,score_possible,created_at FROM learning_records WHERE user_id=?1 ORDER BY id DESC LIMIT 100"),
        ("assistant_messages", "SELECT id,role,content,created_at FROM assistant_messages WHERE user_id=?1 ORDER BY id DESC LIMIT 100"),
        ("point_entries", "SELECT id,source_type,points,created_at FROM point_entries WHERE user_id=?1 ORDER BY id DESC LIMIT 100"),
        ("user_achievements", "SELECT rowid AS id,achievement_id,earned_at FROM user_achievements WHERE user_id=?1 ORDER BY earned_at DESC LIMIT 100"),
        ("sessions", "SELECT rowid AS id,created_at,expires_at FROM sessions WHERE user_id=?1 ORDER BY created_at DESC LIMIT 100"),
        ("experiment_completions", "SELECT id,experiment_id,completed_at FROM experiment_completions WHERE user_id=?1 ORDER BY id DESC LIMIT 100"),
    ]
}

async fn user_details(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<i64>,
) -> Result<Json<Value>, ApiError> {
    admin_session(&s, &h).await?;
    with_db(&s, move |c| {
        let exists: bool = c
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM users WHERE id=?1)",
                [id],
                |r| r.get(0),
            )
            .map_err(internal)?;
        if !exists {
            return Err(ApiError::new(StatusCode::NOT_FOUND, "用户不存在"));
        }
        let mut records = serde_json::Map::new();
        for (name, query) in record_queries() {
            let mut st = c.prepare(query).map_err(internal)?;
            let names: Vec<String> = st.column_names().iter().map(|n| n.to_string()).collect();
            let rows = st
                .query_map([id], |r| {
                    let mut values = serde_json::Map::new();
                    for (i, key) in names.iter().enumerate() {
                        let value = match r.get_ref(i)? {
                            ValueRef::Null => Value::Null,
                            ValueRef::Integer(n) => json!(n),
                            ValueRef::Real(n) => json!(n),
                            ValueRef::Text(t) => json!(String::from_utf8_lossy(t)),
                            ValueRef::Blob(_) => Value::Null,
                        };
                        values.insert(key.clone(), value);
                    }
                    Ok(Value::Object(values))
                })
                .map_err(internal)?
                .collect::<Result<Vec<_>, _>>()
                .map_err(internal)?;
            records.insert(name.to_owned(), json!(rows));
        }
        let mut st = c
            .prepare("SELECT id,title_zh FROM achievements ORDER BY id")
            .map_err(internal)?;
        let achievements = st
            .query_map([], |r| {
                Ok(json!({"id":r.get::<_,String>(0)?,"title":r.get::<_,String>(1)?}))
            })
            .map_err(internal)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(internal)?;
        Ok(Json(
            json!({"userId":id,"records":records,"achievements":achievements}),
        ))
    })
    .await
}

async fn remove_record(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(v): Json<Value>,
) -> Result<Json<Value>, ApiError> {
    let session = admin_session(&s, &h).await?;
    require_csrf(&h, &session)?;
    let uid = v["userId"].as_i64().unwrap_or(0);
    let id = v["id"].as_i64().unwrap_or(0);
    let table = v["category"].as_str().unwrap_or("").to_owned();
    if !record_queries().iter().any(|(name, _)| *name == table) {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "记录类型无效"));
    }
    with_db(&s, move |mut c| {
        let tx = c.transaction().map_err(internal)?;
        // `table` was matched against the fixed allowlist above.
        let n = tx
            .execute(
                &format!("DELETE FROM {table} WHERE rowid=?1 AND user_id=?2"),
                params![id, uid],
            )
            .map_err(internal)?;
        if n == 0 {
            return Err(ApiError::new(
                StatusCode::NOT_FOUND,
                "记录不存在或不属于该用户",
            ));
        }
        audit(
            &tx,
            session.user_id,
            "删除用户记录／撤销会话",
            &format!("{uid}/{table}/{id}"),
        )?;
        tx.commit().map_err(internal)?;
        Ok(Json(json!({"ok":true})))
    })
    .await
}

pub fn engine_scenes(subject: &str) -> Result<Vec<Value>, ApiError> {
    let raw = match subject {
        "physics" => include_str!("../../../public/lab-engines/physics/catalog.json"),
        "chemistry" => include_str!("../../../public/lab-engines/chemistry/catalog.json"),
        _ => return Err(ApiError::new(StatusCode::NOT_FOUND, "该学科没有器材引擎")),
    };
    serde_json::from_str(raw).map_err(internal)
}
async fn engine_catalog(
    State(s): State<AppState>,
    Path(subject): Path<String>,
) -> Result<Json<Value>, ApiError> {
    let scenes = engine_scenes(&subject)?;
    with_db(&s, move |c| {
        let cfg = settings(&c)?;
        let mut out = vec![];
        for mut scene in scenes {
            let key = format!("{subject}:{}", scene["id"].as_str().unwrap_or(""));
            let change = &cfg["experiments"][&key];
            if change["enabled"] == false {
                continue;
            }
            for field in ["title", "topic", "guide"] {
                if change[field].is_string() {
                    scene[field] = change[field].clone();
                }
            }
            out.push(scene);
        }
        Ok(Json(json!(out)))
    })
    .await
}
async fn catalog(State(s): State<AppState>, h: HeaderMap) -> Result<Json<Value>, ApiError> {
    admin_session(&s, &h).await?;
    let mut entries = vec![];
    let labs: Vec<Value> =
        serde_json::from_str(include_str!("../../data/science-labs.json")).map_err(internal)?;
    for p in labs {
        entries.push(json!({"key":format!("basic:{}",p["id"].as_str().unwrap()),"subject":p["subjectId"],"title":p["title"],"topic":p["topic"],"description":p["description"],"goal":p["goal"],"modelNote":p["modelNote"]}));
    }
    for subject in ["physics", "chemistry"] {
        for p in engine_scenes(subject)? {
            entries.push(json!({"key":format!("{subject}:{}",p["id"].as_str().unwrap()),"subject":subject,"title":p["title"],"topic":p["topic"],"guide":""}));
        }
    }
    Ok(Json(json!(entries)))
}
