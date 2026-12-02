//! Site-authored teaching models. NOBOOK metadata is kept separate from runnable labs.
use crate::{authenticate, internal, require_csrf, with_db, ApiError, AppState};
use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::BTreeMap, sync::OnceLock};

fn definitions() -> &'static Vec<Value> {
    static LABS: OnceLock<Vec<Value>> = OnceLock::new();
    LABS.get_or_init(|| {
        serde_json::from_str(include_str!("../data/science-labs.json"))
            .expect("validated science catalog")
    })
}
fn definition(id: &str) -> Result<&'static Value, ApiError> {
    definitions()
        .iter()
        .find(|v| v["id"] == id)
        .ok_or_else(|| ApiError::new(StatusCode::NOT_FOUND, "实验不存在"))
}
pub fn seed(db: &Connection) -> Result<(), rusqlite::Error> {
    for lab in definitions() {
        db.execute("INSERT INTO experiments(id,subject_id,title_zh) VALUES(?1,?2,?3) ON CONFLICT(id) DO UPDATE SET title_zh=excluded.title_zh", params![lab["id"].as_str(),lab["subjectId"].as_str(),lab["title"].as_str()])?;
    }
    Ok(())
}
pub async fn catalog(State(s):State<AppState>) -> Result<Json<Value>,ApiError> {
    let mut labs = with_db(&s,|c|crate::platform::apply_lab_overrides(&c,definitions().clone())).await?;
    for lab in &mut labs {
        lab["question"].as_object_mut().unwrap().remove("answer");
        lab["question"]
            .as_object_mut()
            .unwrap()
            .remove("explanation");
    }
    Ok(Json(json!({"experiments":labs,"source":"SciVerse 原创基础教学模型"})))
}
#[derive(Clone, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Observation {
    values: BTreeMap<String, f64>,
}

fn validate(lab: &Value, observation: &Observation) -> Result<(), ApiError> {
    let controls = lab["controls"].as_array().unwrap();
    if observation.values.len() != controls.len() {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "实验参数不完整"));
    }
    for c in controls {
        let value = *observation
            .values
            .get(c["key"].as_str().unwrap())
            .ok_or_else(|| ApiError::new(StatusCode::BAD_REQUEST, "实验参数不完整"))?;
        let valid = if let Some(options) = c["options"].as_array() {
            options.iter().any(|o| o["value"].as_f64() == Some(value))
        } else {
            let min = c["min"].as_f64().unwrap();
            let max = c["max"].as_f64().unwrap();
            let step = c["step"].as_f64().unwrap();
            value >= min
                && value <= max
                && ((value - min) / step - ((value - min) / step).round()).abs() < 1e-7
        };
        if !value.is_finite() || !valid {
            return Err(ApiError::new(StatusCode::BAD_REQUEST, "实验参数超出范围"));
        }
    }
    Ok(())
}
fn measure(id: &str, o: &Observation) -> Value {
    let v = |key: &str| o.values[key];
    let metric = |label: &str, n: f64, unit: &str| json!({"label":label,"number":n,"value":format!("{:.2}",n).trim_end_matches('0').trim_end_matches('.'),"unit":unit});
    let (metrics, summary) = match id {
        "reflection" => (
            vec![
                metric("入射角", v("angle"), "°"),
                metric("反射角", v("angle"), "°"),
                metric("光线与镜面夹角", 90. - v("angle"), "°"),
            ],
            "反射角等于入射角；两个角都相对法线测量。".to_owned(),
        ),
        "motion" => (
            vec![
                metric("路程", v("speed") * v("time"), "m"),
                metric("运动时间", v("time"), "s"),
                metric("速度", v("speed"), "m/s"),
            ],
            "匀速直线运动：路程 = 速度 × 时间。".to_owned(),
        ),
        "ohm" => (
            vec![
                metric("电流", v("voltage") / v("resistance"), "A"),
                metric("电压", v("voltage"), "V"),
                metric("电阻", v("resistance"), "Ω"),
            ],
            "理想定值电阻电路：I = U / R。".to_owned(),
        ),
        "dissolving" => {
            let cap = v("water") * 0.36;
            let dissolved = v("salt").min(cap);
            let residue = v("salt") - dissolved;
            (
                vec![
                    metric("已溶解", dissolved, "g"),
                    metric("剩余固体", residue, "g"),
                    metric("最多可溶解", cap, "g"),
                ],
                if v("salt") >= cap {
                    "达到饱和；过量食盐以固体形式留下。"
                } else {
                    "尚未饱和；加入的食盐全部溶解。"
                }
                .to_owned(),
            )
        }
        "filtration" => {
            let mix = v("mixture") as i32;
            (
                vec![],
                format!(
                    "滤渣：{}；滤液：{}。",
                    if mix == 1 { "无" } else { "砂" },
                    if mix == 0 { "水" } else { "食盐水" }
                ),
            )
        }
        "indicator" => {
            let text = if v("indicator") == 0. {
                "尚未加入石蕊：不能根据无色外观判断酸碱性。"
            } else {
                match v("sample") as i32 {
                    0 => "石蕊呈红色：样品为酸性。",
                    1 => "石蕊呈紫色：样品为中性。",
                    _ => "石蕊呈蓝色：样品为碱性。",
                }
            };
            (vec![], text.to_owned())
        }
        "cells" => {
            let animal = v("cell") == 1.;
            let part = v("part") as i32;
            let text = match part {
                1 => "细胞核：与遗传信息的储存和细胞生命活动的调控有关。",
                2 => "细胞膜：分隔细胞内外，控制物质进出。",
                3 if animal => "动物细胞没有细胞壁。",
                3 => "细胞壁：具有支持和保护作用。",
                4 if animal => "动物细胞没有叶绿体。",
                4 => "叶绿体：绿色叶肉细胞进行光合作用的场所。",
                _ if animal => "动物细胞：观察细胞膜、细胞质与细胞核。",
                _ => "绿色叶肉细胞：还可见细胞壁、叶绿体和大液泡等结构。",
            };
            (vec![], text.to_owned())
        }
        "microscope" => (
            vec![
                metric("总放大倍数", v("eyepiece") * v("objective"), "×"),
                metric("目镜", v("eyepiece"), "×"),
                metric("物镜", v("objective"), "×"),
            ],
            "放大倍数越大，示意视野内可见的细胞通常越少。".to_owned(),
        ),
        "energy" => {
            let e = v("energy");
            let rate = v("efficiency") / 100.;
            (
                vec![
                    metric("草", e, "kJ"),
                    metric("兔", e * rate, "kJ"),
                    metric("狐", e * rate * rate, "kJ"),
                ],
                "箭头表示能量由被取食者流向取食者；各级能量不代表个体数量。".to_owned(),
            )
        }
        _ => unreachable!(),
    };
    json!({"values":o.values,"metrics":metrics,"summary":summary})
}
pub async fn observe(
    Path(id): Path<String>,
    Json(o): Json<Observation>,
) -> Result<Json<Value>, ApiError> {
    let lab = definition(&id)?;
    validate(lab, &o)?;
    Ok(Json(measure(&id, &o)))
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReportRequest {
    submission_id: String,
    observations: Vec<Observation>,
    answer: usize,
}

pub async fn report(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<ReportRequest>,
) -> Result<Json<Value>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    require_csrf(&headers, &session)?;
    let lab = definition(&id)?;
    if !(8..=80).contains(&body.submission_id.len())
        || !body
            .submission_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
    {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "提交编号无效"));
    }
    if !(2..=12).contains(&body.observations.len())
        || body.answer >= lab["question"]["options"].as_array().unwrap().len()
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "请记录至少两组不同条件的观察，并选择结论",
        ));
    }
    for o in &body.observations {
        validate(lab, o)?;
    }
    if body.observations.iter().all(|o| o == &body.observations[0]) {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "请改变实验条件后再记录一组观察",
        ));
    }
    // Motion / Ohm / microscope tasks explicitly call for changing one variable.
    let (fixed, changed) = match id.as_str() {
        "motion" => ("speed", "time"),
        "ohm" => ("resistance", "voltage"),
        "dissolving" => ("water", "salt"),
        "microscope" => ("eyepiece", "objective"),
        _ => ("", ""),
    };
    if !fixed.is_empty() {
        let first = &body.observations[0].values;
        if body
            .observations
            .iter()
            .any(|o| o.values[fixed] != first[fixed])
            || body
                .observations
                .iter()
                .all(|o| o.values[changed] == first[changed])
        {
            return Err(ApiError::new(
                StatusCode::BAD_REQUEST,
                "请按探究目标保持控制变量不变，再比较两组数据",
            ));
        }
    }
    let request = serde_json::to_string(&body).map_err(internal)?;
    let correct = body.answer == lab["question"]["answer"].as_u64().unwrap() as usize;
    let results: Vec<Value> = body.observations.iter().map(|o| measure(&id, o)).collect();
    with_db(&state,move |mut db| {
        let tx=db.transaction_with_behavior(TransactionBehavior::Immediate).map_err(internal)?;
        let prior:Option<(String,String,String)>=tx.query_row("SELECT experiment_id,request_json,response_json FROM science_reports WHERE user_id=?1 AND submission_id=?2",params![session.user_id,body.submission_id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional().map_err(internal)?;
        if let Some((old_id,old_request,response))=prior {
            if old_id!=id || old_request!=request { return Err(ApiError::new(StatusCode::CONFLICT,"该提交编号已用于另一份实验记录")); }
            return Ok(Json(serde_json::from_str(&response).map_err(internal)?));
        }
        let mut points=0;
        if correct {
            points=10*tx.execute("INSERT OR IGNORE INTO point_entries(user_id,source_type,source_key,points) VALUES(?1,'science_experiment',?2,10)",params![session.user_id,id]).map_err(internal)?;
            tx.execute("INSERT INTO experiment_completions(user_id,experiment_id) SELECT ?1,?2 WHERE NOT EXISTS(SELECT 1 FROM experiment_completions WHERE user_id=?1 AND experiment_id=?2)",params![session.user_id,id]).map_err(internal)?;
        }
        let result=json!({"experimentId":id,"correct":correct,"answer":lab["question"]["answer"],"explanation":lab["question"]["explanation"],"pointsEarned":points,"observations":results,"saved":true});
        tx.execute("INSERT INTO science_reports(user_id,experiment_id,submission_id,request_json,response_json) VALUES(?1,?2,?3,?4,?5)",params![session.user_id,id,body.submission_id,request,result.to_string()]).map_err(internal)?;
        tx.execute("INSERT INTO learning_records(user_id,subject_id,activity_kind,activity_key,outcome,score_earned,score_possible,activity_day) VALUES(?1,?2,'experiment_practice',?3,?4,?5,1,date('now','+8 hours'))",params![session.user_id,lab["subjectId"].as_str(),id,if correct {"passed"}else{"needs_review"},if correct {1}else{0}]).map_err(internal)?;
        tx.commit().map_err(internal)?; Ok(Json(result))
    }).await
}
pub async fn state(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    with_db(&state,move |db| {
        let mut s=db.prepare("SELECT experiment_id,response_json,created_at,request_json FROM science_reports WHERE user_id=?1 ORDER BY id DESC LIMIT 100").map_err(internal)?;
        let reports=s.query_map([session.user_id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,String>(3)?))).map_err(internal)?.collect::<rusqlite::Result<Vec<_>>>().map_err(internal)?;
        let reports=reports.into_iter().map(|(id,result,time,request)|Ok(json!({"experimentId":id,"result":serde_json::from_str::<Value>(&result).map_err(internal)?,"createdAt":time,"request":serde_json::from_str::<Value>(&request).map_err(internal)?}))).collect::<Result<Vec<_>,ApiError>>()?;
        let mut s=db.prepare("SELECT DISTINCT experiment_id FROM experiment_completions WHERE user_id=?1 ORDER BY experiment_id").map_err(internal)?;
        let completed=s.query_map([session.user_id],|r|r.get::<_,String>(0)).map_err(internal)?.collect::<rusqlite::Result<Vec<_>>>().map_err(internal)?;
        Ok(Json(json!({"reports":reports,"completed":completed})))
    }).await
}
