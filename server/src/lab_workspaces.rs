use crate::{authenticate, internal, require_csrf, with_db, ApiError, AppState};
use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use rusqlite::{params, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Part {
    id: String,
    kind: String,
    x: f64,
    y: f64,
    value: f64,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Wire {
    from: String,
    to: String,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Vessel {
    id: String,
    name: String,
    water: f64,
    salt: f64,
    sand: f64,
    acid: f64,
    base: f64,
    temperature: f64,
    indicator: String,
}
#[derive(Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
enum Scene {
    Circuit {
        parts: Vec<Part>,
        wires: Vec<Wire>,
    },
    Chemistry {
        vessels: Vec<Vessel>,
        selected: String,
        log: Vec<String>,
    },
    Microscopy {
        specimen: String,
        eyepiece: u32,
        objective: u32,
        focus: u32,
        light: u32,
        stain: bool,
        salt: u32,
    },
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SaveRequest {
    title: String,
    scene: Scene,
    notes: String,
    revision: u32,
    updated_at: Option<String>,
}
fn bad() -> ApiError {
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "实验方案格式或参数不符合模型范围",
    )
}
fn subject_valid(subject: &str) -> Result<(), ApiError> {
    if matches!(subject, "physics" | "chemistry" | "biology") {
        Ok(())
    } else {
        Err(ApiError::new(StatusCode::NOT_FOUND, "实验馆不存在"))
    }
}
fn id_valid(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 40
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}
fn between(n: f64, min: f64, max: f64) -> bool {
    n.is_finite() && (min..=max).contains(&n)
}
impl Scene {
    fn validate(&self, subject: &str) -> Result<(), ApiError> {
        let valid = match self {
            Self::Circuit { parts, wires } => {
                let ids: HashSet<_> = parts.iter().map(|p| &p.id).collect();
                let terminals: HashSet<_> = parts
                    .iter()
                    .flat_map(|p| [format!("{}:a", p.id), format!("{}:b", p.id)])
                    .collect();
                let edges: HashSet<_> = wires
                    .iter()
                    .map(|w| {
                        if w.from < w.to {
                            (&w.from, &w.to)
                        } else {
                            (&w.to, &w.from)
                        }
                    })
                    .collect();
                subject == "physics"
                    && parts.len() <= 20
                    && wires.len() <= 40
                    && ids.len() == parts.len()
                    && edges.len() == wires.len()
                    && parts.iter().filter(|p| p.kind == "battery").count() <= 1
                    && parts.iter().all(|p| {
                        id_valid(&p.id)
                            && between(p.x, 80., 720.)
                            && between(p.y, 65., 385.)
                            && p.value.fract() == 0.
                            && match p.kind.as_str() {
                                "battery" => between(p.value, 1., 24.),
                                "resistor" | "lamp" => between(p.value, 1., 1000.),
                                "switch" => between(p.value, 0., 1.),
                                _ => false,
                            }
                    })
                    && wires.iter().all(|w| {
                        w.from != w.to && terminals.contains(&w.from) && terminals.contains(&w.to)
                    })
            }
            Self::Chemistry {
                vessels,
                selected,
                log,
            } => {
                let ids: HashSet<_> = vessels.iter().map(|v| &v.id).collect();
                subject == "chemistry"
                    && (1..=6).contains(&vessels.len())
                    && ids.len() == vessels.len()
                    && ids.contains(selected)
                    && vessels.iter().all(|v| {
                        id_valid(&v.id)
                            && !v.name.trim().is_empty()
                            && v.name.chars().count() <= 40
                            && between(v.water, 0., 500.)
                            && between(v.salt, 0., 1400.)
                            && between(v.sand, 0., 50.)
                            && between(v.acid, 0., 1000.)
                            && between(v.base, 0., 1000.)
                            && between(v.temperature, 20., 100.)
                            && matches!(v.indicator.as_str(), "none" | "litmus" | "phenol")
                    })
                    && log.len() <= 30
                    && log.iter().all(|s| s.chars().count() <= 200)
            }
            Self::Microscopy {
                specimen,
                eyepiece,
                objective,
                focus,
                light,
                salt,
                ..
            } => {
                subject == "biology"
                    && matches!(specimen.as_str(), "onion" | "cheek" | "leaf")
                    && [10, 16].contains(eyepiece)
                    && [4, 10, 40].contains(objective)
                    && *focus <= 100
                    && (20..=100).contains(light)
                    && *salt <= 10
            }
        };
        if valid {
            Ok(())
        } else {
            Err(bad())
        }
    }
}
pub async fn load(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(subject): Path<String>,
) -> Result<Json<Value>, ApiError> {
    subject_valid(&subject)?;
    let session = authenticate(&state, &headers).await?;
    with_db(&state, move |db| {
        let value = db.query_row("SELECT title,scene_json,notes,revision,updated_at FROM lab_workspaces WHERE user_id=?1 AND subject_id=?2", params![session.user_id, subject], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, u32>(3)?, r.get::<_, String>(4)?))).optional().map_err(internal)?;
        let workspace = value.map(|(title, scene, notes, revision, updated_at)| Ok(json!({"title":title,"scene":serde_json::from_str::<Value>(&scene).map_err(internal)?,"notes":notes,"revision":revision,"updatedAt":updated_at}))).transpose()?;
        Ok(Json(json!({"workspace":workspace})))
    }).await
}
pub async fn save(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(subject): Path<String>,
    Json(request): Json<SaveRequest>,
) -> Result<Json<Value>, ApiError> {
    subject_valid(&subject)?;
    let session = authenticate(&state, &headers).await?;
    require_csrf(&headers, &session)?;
    request.scene.validate(&subject)?;
    if request.title.trim().is_empty()
        || request.title.chars().count() > 80
        || request.notes.chars().count() > 1500
        || request.revision >= 1_000_000
        || request.updated_at.as_ref().is_some_and(|s| s.len() > 40)
    {
        return Err(bad());
    }
    let scene = serde_json::to_string(&request.scene).map_err(internal)?;
    with_db(&state, move |mut db| {
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate).map_err(internal)?;
        let current: u32 = tx.query_row("SELECT revision FROM lab_workspaces WHERE user_id=?1 AND subject_id=?2", params![session.user_id, subject], |r| r.get(0)).optional().map_err(internal)?.unwrap_or(0);
        if current != request.revision { return Err(ApiError::new(StatusCode::CONFLICT, "另一页面已保存新版方案，请先导出当前方案，再刷新读取新版")); }
        let revision = current + 1;
        let updated_at: String = tx.query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')", [], |r| r.get(0)).map_err(internal)?;
        tx.execute("INSERT INTO lab_workspaces(user_id,subject_id,title,scene_json,notes,revision,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(user_id,subject_id) DO UPDATE SET title=excluded.title,scene_json=excluded.scene_json,notes=excluded.notes,revision=excluded.revision,updated_at=excluded.updated_at", params![session.user_id, subject, request.title.trim(), scene, request.notes, revision, updated_at]).map_err(internal)?;
        tx.commit().map_err(internal)?;
        Ok(Json(json!({"revision":revision,"updatedAt":updated_at})))
    }).await
}
