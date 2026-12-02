use crate::english_content::{load_words, Word};
use crate::{authenticate, internal, random_token, require_csrf, with_db, ApiError, AppState};
use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub learned: i64,
    pub mastered: i64,
    pub today_review: i64,
    pub streak_days: i64,
    pub xp: i64,
    pub completed_levels: i64,
    pub total_levels: i64,
}

pub fn summary(db: &Connection, user: i64) -> Result<Summary, ApiError> {
    let (learned,mastered,today_review)=db.query_row("SELECT COUNT(*),COALESCE(SUM(mastery_level=4),0),COALESCE(SUM(next_review_at < datetime('now','+8 hours','start of day','+1 day','-8 hours')),0) FROM word_memory_records WHERE user_id=?1 AND study_count>0",[user],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).map_err(internal)?;
    let xp=db.query_row("SELECT COALESCE(SUM(points),0) FROM point_entries WHERE user_id=?1 AND source_type LIKE 'english_%'",[user],|r|r.get(0)).map_err(internal)?;
    let completed_levels = db
        .query_row(
            "SELECT COUNT(*) FROM english_level_progress WHERE user_id=?1 AND best_stars>0",
            [user],
            |r| r.get(0),
        )
        .map_err(internal)?;
    let total_levels = db
        .query_row("SELECT COUNT(*) FROM english_levels", [], |r| r.get(0))
        .map_err(internal)?;
    let today: i64 = db
        .query_row("SELECT (unixepoch()+28800)/86400", [], |r| r.get(0))
        .map_err(internal)?;
    let mut s=db.prepare("SELECT DISTINCT CAST(unixepoch(activity_day)/86400 AS INTEGER) AS day FROM learning_records WHERE user_id=?1 AND activity_kind='word_practice' ORDER BY day DESC").map_err(internal)?;
    let days = s
        .query_map([user], |r| r.get::<_, i64>(0))
        .map_err(internal)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(internal)?;
    let mut streak_days = 0;
    if let Some(&first) = days.first() {
        if first >= today - 1 {
            let mut expected = first;
            for day in days {
                if day != expected {
                    break;
                }
                streak_days += 1;
                expected -= 1;
            }
        }
    }
    Ok(Summary {
        learned,
        mastered,
        today_review,
        streak_days,
        xp,
        completed_levels,
        total_levels,
    })
}

#[derive(Serialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
struct Memory {
    word_id: String,
    recognizes: bool,
    recalls: bool,
    spells: bool,
    uses_in_context: bool,
    mastery_level: i64,
    study_count: i64,
    correct_count: i64,
    spelling_attempts: i64,
    spelling_correct: i64,
    consecutive_correct: i64,
    last_studied_at: Option<String>,
    next_review_at: Option<String>,
    last_rating: String,
    due_today: bool,
    due_now: bool,
    fragile: bool,
}
fn memories(db: &Connection, user: i64) -> Result<Vec<Memory>, ApiError> {
    let mut s=db.prepare("SELECT word_id,recognizes,recalls,spells,uses_in_context,mastery_level,study_count,correct_count,spelling_attempts,spelling_correct,consecutive_correct,last_studied_at,next_review_at,last_rating,next_review_at < datetime('now','+8 hours','start of day','+1 day','-8 hours'),next_review_at <= datetime('now') FROM word_memory_records WHERE user_id=?1 AND study_count>0").map_err(internal)?;
    let rows = s
        .query_map([user], |r| {
            let mastery_level: i64 = r.get(5)?;
            let last_rating: String = r.get(13)?;
            Ok(Memory {
                word_id: r.get(0)?,
                recognizes: r.get(1)?,
                recalls: r.get(2)?,
                spells: r.get(3)?,
                uses_in_context: r.get(4)?,
                mastery_level,
                study_count: r.get(6)?,
                correct_count: r.get(7)?,
                spelling_attempts: r.get(8)?,
                spelling_correct: r.get(9)?,
                consecutive_correct: r.get(10)?,
                last_studied_at: r.get(11)?,
                next_review_at: r.get(12)?,
                fragile: mastery_level < 3 || last_rating != "remember",
                last_rating,
                due_today: r.get(14)?,
                due_now: r.get(15)?,
            })
        })
        .map_err(internal)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(internal)?;
    Ok(rows)
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Level {
    id: String,
    grade: i64,
    region: String,
    position: i64,
    title: String,
    unlocked: bool,
    best_stars: i64,
    status: String,
    word_ids: Vec<String>,
}
fn levels(db: &Connection, user: i64) -> Result<Vec<Level>, ApiError> {
    let mut s=db.prepare("SELECT l.id,l.grade,l.region,l.position,l.title_zh,COALESCE(p.best_stars,0),COALESCE(p.attempts,0),EXISTS(SELECT 1 FROM english_runs r WHERE r.user_id=?1 AND r.level_id=l.id AND r.current_step<5 AND r.expires_at>unixepoch()) FROM english_levels l LEFT JOIN english_level_progress p ON p.level_id=l.id AND p.user_id=?1 ORDER BY l.grade,l.position").map_err(internal)?;
    let rows = s
        .query_map([user], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, i64>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, bool>(7)?,
            ))
        })
        .map_err(internal)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(internal)?;
    let mut output = vec![];
    let mut previous_stars = 0;
    for (id, grade, region, position, title, best_stars, attempts, active) in rows {
        let mut stmt = db
            .prepare("SELECT word_id FROM english_level_words WHERE level_id=?1 ORDER BY word_id")
            .map_err(internal)?;
        let word_ids = stmt
            .query_map([&id], |r| r.get(0))
            .map_err(internal)?
            .collect::<rusqlite::Result<Vec<String>>>()
            .map_err(internal)?;
        let unlocked = !word_ids.is_empty() && (position == 1 || previous_stars > 0);
        previous_stars = best_stars;
        let status = if !unlocked {
            "locked"
        } else if best_stars == 3 {
            "full_stars"
        } else if best_stars > 0 {
            "completed"
        } else if attempts > 0 || active {
            "in_progress"
        } else {
            "unlocked"
        }
        .to_owned();
        output.push(Level {
            id,
            grade,
            region,
            position,
            title,
            unlocked,
            best_stars,
            status,
            word_ids,
        });
    }
    Ok(output)
}

pub(super) async fn catalog(State(state): State<AppState>) -> Result<Json<Vec<Word>>, ApiError> {
    with_db(&state, |db| load_words(&db).map(Json).map_err(internal)).await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct StateDto {
    summary: Summary,
    memories: Vec<Memory>,
    levels: Vec<Level>,
    active_run: Option<String>,
}
pub(super) async fn state(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<StateDto>, ApiError> {
    let user = authenticate(&state, &headers).await?.user_id;
    with_db(&state,move |db|{
        let active_run=db.query_row("SELECT id FROM english_runs WHERE user_id=?1 AND current_step<5 AND expires_at>unixepoch() ORDER BY created_at DESC,rowid DESC LIMIT 1",[user],|r|r.get(0)).optional().map_err(internal)?;
        Ok(Json(StateDto{summary:summary(&db,user)?,memories:memories(&db,user)?,levels:levels(&db,user)?,active_run}))
    }).await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RunDto {
    id: String,
    word: Word,
    level_id: String,
    purpose: String,
    current_step: i64,
    choices: Vec<String>,
    stars: i64,
    reward: i64,
    memory: Option<Memory>,
}
fn load_run(db: &Connection, user: i64, id: &str) -> Result<RunDto, ApiError> {
    let row=db.query_row("SELECT word_id,level_id,purpose,current_step,stars,reward,expires_at<=unixepoch() FROM english_runs WHERE id=?1 AND user_id=?2",params![id,user],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,i64>(3)?,r.get::<_,i64>(4)?,r.get::<_,i64>(5)?,r.get::<_,bool>(6)?))).optional().map_err(internal)?.ok_or_else(||ApiError::new(StatusCode::NOT_FOUND,"找不到这个学习任务"))?;
    if row.6 && row.3 < 5 {
        return Err(ApiError::new(
            StatusCode::GONE,
            "学习任务已超过 24 小时，请从地图重新开始",
        ));
    }
    let words = load_words(db).map_err(internal)?;
    let word = words
        .iter()
        .find(|w| w.id == row.0)
        .cloned()
        .ok_or_else(|| ApiError::new(StatusCode::NOT_FOUND, "词条暂不可用"))?;
    let mut choices = vec![word.meaning_zh.clone()];
    for other in &words {
        if other.grade == word.grade && !choices.contains(&other.meaning_zh) {
            choices.push(other.meaning_zh.clone());
            if choices.len() == 4 {
                break;
            }
        }
    }
    let shift = id.bytes().take(8).map(|b| b as usize).sum::<usize>() % choices.len();
    choices.rotate_left(shift);
    let memory = memories(db, user)?
        .into_iter()
        .find(|m| m.word_id == word.id);
    Ok(RunDto {
        id: id.into(),
        word,
        level_id: row.1,
        purpose: row.2,
        current_step: row.3,
        choices,
        stars: row.4,
        reward: row.5,
        memory,
    })
}

fn default_purpose() -> String {
    "learn".into()
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct StartRequest {
    level_id: Option<String>,
    word_id: Option<String>,
    #[serde(default = "default_purpose")]
    purpose: String,
}
pub(super) async fn start(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<StartRequest>,
) -> Result<Json<RunDto>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    require_csrf(&headers, &session)?;
    if !["learn", "review"].contains(&body.purpose.as_str()) {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "请选择学习或复习"));
    }
    with_db(&state,move |mut db|{
        let tx=db.transaction_with_behavior(TransactionBehavior::Immediate).map_err(internal)?;
        let all_levels=levels(&tx,session.user_id)?;
        let (level_id,word_id)=if body.purpose=="review" {
            let word=body.word_id.ok_or_else(||ApiError::new(StatusCode::BAD_REQUEST,"请选择要复习的单词"))?;
            let studied:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM word_memory_records WHERE user_id=?1 AND word_id=?2 AND study_count>0)",params![session.user_id,word],|r|r.get(0)).map_err(internal)?;
            if !studied{return Err(ApiError::new(StatusCode::FORBIDDEN,"请先在已解锁的关卡中学习这个单词"));}
            let level=all_levels.iter().find(|l|l.word_ids.contains(&word)).ok_or_else(||ApiError::new(StatusCode::NOT_FOUND,"找不到单词关卡"))?;
            (level.id.clone(),word)
        }else{
            let level=all_levels.iter().find(|l|Some(&l.id)==body.level_id.as_ref()).ok_or_else(||ApiError::new(StatusCode::BAD_REQUEST,"请选择有效关卡"))?;
            if !level.unlocked{return Err(ApiError::new(StatusCode::FORBIDDEN,"前一关至少获得一颗星后才能解锁"));}
            let word=if let Some(word)=body.word_id {if !level.word_ids.contains(&word){return Err(ApiError::new(StatusCode::BAD_REQUEST,"这个单词不属于当前关卡"));}word}else{
                tx.query_row("SELECT l.word_id FROM english_level_words l LEFT JOIN english_word_stars s ON s.level_id=l.level_id AND s.word_id=l.word_id AND s.user_id=?1 WHERE l.level_id=?2 ORDER BY COALESCE(s.best_stars,0),l.word_id LIMIT 1",params![session.user_id,level.id],|r|r.get(0)).map_err(internal)?
            };
            (level.id.clone(),word)
        };
        let existing:Option<String>=tx.query_row("SELECT id FROM english_runs WHERE user_id=?1 AND word_id=?2 AND level_id=?3 AND purpose=?4 AND current_step<5 AND expires_at>unixepoch() ORDER BY rowid DESC LIMIT 1",params![session.user_id,word_id,level_id,body.purpose],|r|r.get(0)).optional().map_err(internal)?;
        let id=existing.unwrap_or_else(random_token);
        tx.execute("INSERT OR IGNORE INTO english_runs(id,user_id,word_id,level_id,purpose) VALUES(?1,?2,?3,?4,?5)",params![id,session.user_id,word_id,level_id,body.purpose]).map_err(internal)?;
        tx.commit().map_err(internal)?;
        load_run(&db,session.user_id,&id).map(Json)
    }).await
}
pub(super) async fn resume(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<RunDto>, ApiError> {
    let user = authenticate(&state, &headers).await?.user_id;
    with_db(&state, move |db| load_run(&db, user, &id).map(Json)).await
}

pub fn normalize_answer(answer: &str) -> String {
    answer
        .trim()
        .replace('’', "'")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_lowercase()
}
// Exact spelling after safe normalization; edit distance is deliberately not treated as correct.
pub fn review_schedule(correct: [bool; 4], rating: &str, previous_streak: i64) -> (i64, i64, i64) {
    let count = correct.iter().filter(|&&b| b).count() as i64;
    if count < 4 || rating == "unknown" {
        return (count.min(2), 0, 600);
    }
    if rating == "fuzzy" {
        return (3, 0, 14400);
    }
    let streak = previous_streak + 1;
    let seconds = match streak {
        1 => 86400,
        2 => 259200,
        3 => 604800,
        4 => 1209600,
        _ => 2592000,
    };
    (if streak >= 2 { 4 } else { 3 }, streak, seconds)
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AnswerRequest {
    step: i64,
    #[serde(default)]
    answer: String,
    self_rating: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Feedback {
    step: i64,
    correct: bool,
    expected: String,
    explanation: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AnswerResponse {
    run: RunDto,
    feedback: Feedback,
    duplicate: bool,
}

pub(super) async fn answer(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<AnswerRequest>,
) -> Result<Json<AnswerResponse>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    require_csrf(&headers, &session)?;
    if !(0..=4).contains(&body.step) || body.answer.chars().count() > 250 {
        return Err(ApiError::new(StatusCode::BAD_REQUEST, "答案格式无效或过长"));
    }
    if body.step == 2
        && !matches!(
            body.self_rating.as_deref(),
            Some("unknown" | "fuzzy" | "remember")
        )
    {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "请先选择不会、模糊或记住了",
        ));
    }
    with_db(&state,move |mut db|{
        let tx=db.transaction_with_behavior(TransactionBehavior::Immediate).map_err(internal)?;
        let run=load_run(&tx,session.user_id,&id)?;
        if body.step>run.current_step{return Err(ApiError::new(StatusCode::CONFLICT,"请按顺序完成学习步骤"));}
        let duplicate=body.step<run.current_step;
        let correct=if duplicate {
            tx.query_row("SELECT is_correct FROM english_attempts WHERE run_id=?1 AND step=?2",params![id,body.step],|r|r.get::<_,bool>(0)).map_err(internal)?
        }else{
            let correct=match body.step {0=>true,1=>body.answer.trim()==run.word.meaning_zh,_=>normalize_answer(&body.answer)==normalize_answer(&run.word.spelling) && (body.step!=2 || body.self_rating.as_deref()!=Some("unknown"))};
            tx.execute("INSERT INTO english_attempts(run_id,step,submitted_answer,is_correct,self_rating) VALUES(?1,?2,?3,?4,?5)",params![id,body.step,body.answer,correct,if body.step==2{body.self_rating.clone()}else{None}]).map_err(internal)?;
            tx.execute("UPDATE english_runs SET current_step=current_step+1 WHERE id=?1",[&id]).map_err(internal)?;
            if body.step==4 {complete(&tx,session.user_id,&run)?;}
            correct
        };
        let expected=if body.step==0{String::new()}else if body.step==1{run.word.meaning_zh.clone()}else{run.word.spelling.clone()};
        let explanation=if body.step==4{format!("{} {}",run.word.context_prompt.replace("____",&run.word.spelling),run.word.context_zh)}else if body.step==0{"准备好了，试着在不看词义时辨认它。".into()}else{run.word.association_note_zh.clone()};
        tx.commit().map_err(internal)?;
        Ok(Json(AnswerResponse{run:load_run(&db,session.user_id,&id)?,feedback:Feedback{step:body.step,correct,expected,explanation},duplicate}))
    }).await
}

fn award(db: &Connection, user: i64, kind: &str, key: &str, amount: i64) -> Result<i64, ApiError> {
    let changed=db.execute("INSERT OR IGNORE INTO point_entries(user_id,source_type,source_key,points) VALUES(?1,?2,?3,?4)",params![user,kind,key,amount]).map_err(internal)?;
    Ok(if changed > 0 { amount } else { 0 })
}
fn complete(db: &Connection, user: i64, run: &RunDto) -> Result<(), ApiError> {
    let mut s=db.prepare("SELECT is_correct FROM english_attempts WHERE run_id=?1 AND step BETWEEN 1 AND 4 ORDER BY step").map_err(internal)?;
    let answers = s
        .query_map([&run.id], |r| r.get::<_, bool>(0))
        .map_err(internal)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(internal)?;
    if answers.len() != 4 {
        return Err(ApiError::new(
            StatusCode::CONFLICT,
            "请完成全部练习后再结算",
        ));
    }
    let correct = [answers[0], answers[1], answers[2], answers[3]];
    let count = correct.iter().filter(|&&b| b).count() as i64;
    let rating: String = db
        .query_row(
            "SELECT self_rating FROM english_attempts WHERE run_id=?1 AND step=2",
            [&run.id],
            |r| r.get(0),
        )
        .map_err(internal)?;
    let old = memories(db, user)?
        .into_iter()
        .find(|m| m.word_id == run.word.id);
    let (mastery, streak, interval) = review_schedule(
        correct,
        &rating,
        old.as_ref().map(|m| m.consecutive_correct).unwrap_or(0),
    );
    let stars = if count == 4 && rating == "remember" {
        3
    } else if count >= 3 {
        2
    } else if count >= 2 {
        1
    } else {
        0
    };
    db.execute("INSERT INTO word_memory_records(user_id,word_id,recognizes,recalls,spells,uses_in_context,mastery_level,next_review_at,study_count,correct_count,spelling_attempts,spelling_correct,consecutive_correct,last_studied_at,last_rating) VALUES(?1,?2,?3,?4,?5,?6,?7,datetime('now',?8),1,?9,1,?5,?10,datetime('now'),?11) ON CONFLICT(user_id,word_id) DO UPDATE SET recognizes=excluded.recognizes,recalls=excluded.recalls,spells=excluded.spells,uses_in_context=excluded.uses_in_context,mastery_level=excluded.mastery_level,next_review_at=excluded.next_review_at,study_count=study_count+1,correct_count=correct_count+excluded.correct_count,spelling_attempts=spelling_attempts+1,spelling_correct=spelling_correct+excluded.spelling_correct,consecutive_correct=excluded.consecutive_correct,last_studied_at=excluded.last_studied_at,last_rating=excluded.last_rating,updated_at=datetime('now')",params![user,run.word.id,correct[0],correct[1],correct[2],correct[3],mastery,format!("+{interval} seconds"),count==4,streak,rating]).map_err(internal)?;
    db.execute("UPDATE review_plans SET completed_at=datetime('now') WHERE user_id=?1 AND word_id=?2 AND completed_at IS NULL",params![user,run.word.id]).map_err(internal)?;
    db.execute("INSERT INTO review_plans(user_id,word_id,due_at) SELECT user_id,word_id,next_review_at FROM word_memory_records WHERE user_id=?1 AND word_id=?2",params![user,run.word.id]).map_err(internal)?;
    db.execute("INSERT INTO english_word_stars(user_id,level_id,word_id,best_stars) VALUES(?1,?2,?3,?4) ON CONFLICT(user_id,level_id,word_id) DO UPDATE SET best_stars=MAX(best_stars,excluded.best_stars)",params![user,run.level_id,run.word.id,stars]).map_err(internal)?;
    let level_stars:i64=db.query_row("SELECT MIN(COALESCE(s.best_stars,0)) FROM english_level_words w LEFT JOIN english_word_stars s ON s.level_id=w.level_id AND s.word_id=w.word_id AND s.user_id=?1 WHERE w.level_id=?2",params![user,run.level_id],|r|r.get(0)).map_err(internal)?;
    db.execute("INSERT INTO english_level_progress(user_id,level_id,best_stars,attempts,completed_at) VALUES(?1,?2,?3,1,CASE WHEN ?3>0 THEN datetime('now') END) ON CONFLICT(user_id,level_id) DO UPDATE SET best_stars=excluded.best_stars,attempts=attempts+1,completed_at=CASE WHEN excluded.best_stars>0 THEN COALESCE(completed_at,excluded.completed_at) ELSE NULL END",params![user,run.level_id,level_stars]).map_err(internal)?;
    db.execute("INSERT INTO learning_records(user_id,subject_id,activity_kind,activity_key,outcome,score_earned,score_possible,activity_day) VALUES(?1,'english','word_practice',?2,?3,?4,4,date('now','+8 hours'))",params![user,run.id,if stars>0{"completed"}else{"needs_review"},count]).map_err(internal)?;
    let mut reward = 0;
    if count >= 2 {
        reward += award(db, user, "english_word", &run.word.id, 10)?;
    }
    if stars == 3 {
        reward += award(db, user, "english_star", &run.word.id, 5)?;
    }
    if run.purpose == "review" && count >= 3 && old.as_ref().is_some_and(|m| m.due_now) {
        let today: String = db
            .query_row("SELECT date('now','+8 hours')", [], |r| r.get(0))
            .map_err(internal)?;
        reward += award(
            db,
            user,
            "english_review",
            &format!("{}:{today}", run.word.id),
            3,
        )?;
    }
    if stars > 0 {
        db.execute("INSERT OR IGNORE INTO user_achievements(user_id,achievement_id) VALUES(?1,'english_first')",[user]).map_err(internal)?;
    }
    let mastered: i64 = db
        .query_row(
            "SELECT COUNT(*) FROM word_memory_records WHERE user_id=?1 AND mastery_level=4",
            [user],
            |r| r.get(0),
        )
        .map_err(internal)?;
    if mastered >= 5 {
        db.execute("INSERT OR IGNORE INTO user_achievements(user_id,achievement_id) VALUES(?1,'english_master_five')",[user]).map_err(internal)?;
    }
    db.execute(
        "UPDATE english_runs SET completed_at=unixepoch(),stars=?1,reward=?2 WHERE id=?3",
        params![stars, reward, run.id],
    )
    .map_err(internal)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn normalized_spelling_is_exact() {
        assert_eq!(normalize_answer("  Apple \n"), "apple");
        assert_ne!(normalize_answer("appel"), "apple");
        assert_ne!(normalize_answer("apple!"), "apple");
    }
    #[test]
    fn deterministic_review_and_self_rating() {
        assert_eq!(review_schedule([true; 4], "remember", 0), (3, 1, 86400));
        assert_eq!(review_schedule([true; 4], "remember", 1), (4, 2, 259200));
        assert_eq!(review_schedule([true; 4], "fuzzy", 5), (3, 0, 14400));
        assert_eq!(
            review_schedule([true, false, true, true], "remember", 9),
            (2, 0, 600)
        );
        assert_eq!(review_schedule([false; 4], "remember", 0), (0, 0, 600));
    }
}
