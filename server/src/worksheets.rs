//! Imported teacher papers, with explicit separation of scored and self-review items.
use super::*;
use axum::extract::Path;
use serde_json::{json, Value};
use std::collections::HashMap;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/worksheets", get(catalog))
        .route("/api/worksheets/history", get(history))
        .route("/api/worksheets/{id}", get(paper))
        .route("/api/worksheets/submit", post(submit).layer(DefaultBodyLimit::max(128*1024)))
        .route("/api/admin/worksheets", get(admin_list).post(save).layer(DefaultBodyLimit::max(512*1024)))
}
pub fn seed(c:&Connection)->Result<(),rusqlite::Error> {
    c.execute_batch("CREATE TABLE IF NOT EXISTS worksheets(id TEXT PRIMARY KEY,content TEXT NOT NULL,published INTEGER NOT NULL DEFAULT 1); CREATE TABLE IF NOT EXISTS worksheet_attempts(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,paper_id TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); CREATE INDEX IF NOT EXISTS worksheet_attempts_user ON worksheet_attempts(user_id,id);")?;
    let bank:Vec<Value>=serde_json::from_str(include_str!("../data/worksheets.json")).expect("valid worksheet bank");
    for p in bank {c.execute("INSERT OR IGNORE INTO worksheets(id,content) VALUES(?1,?2)",params![p["id"].as_str(),p.to_string()])?;}
    Ok(())
}
fn load(c:&Connection,id:&str)->Result<Value,ApiError> {
    let raw:Option<String>=c.query_row("SELECT content FROM worksheets WHERE id=?1 AND published=1",[id],|r|r.get(0)).optional().map_err(internal)?;
    serde_json::from_str(&raw.ok_or(ApiError::new(StatusCode::NOT_FOUND,"练习不存在或已下架"))?).map_err(internal)
}
async fn catalog(State(s):State<AppState>)->Result<Json<Value>,ApiError> {
    with_db(&s,|c|{
        let mut st=c.prepare("SELECT content FROM worksheets WHERE published=1 ORDER BY id").map_err(internal)?;
        let rows=st.query_map([],|r|r.get::<_,String>(0)).map_err(internal)?;
        let mut out=vec![];
        for row in rows {let mut p:Value=serde_json::from_str(&row.map_err(internal)?).map_err(internal)?;p["questionCount"]=json!(p["questions"].as_array().unwrap().len());for k in ["questions","reviewPages"]{p.as_object_mut().unwrap().remove(k);}out.push(p);}
        Ok(Json(json!(out)))
    }).await
}
async fn paper(State(s):State<AppState>,Path(id):Path<String>)->Result<Json<Value>,ApiError>{
    with_db(&s,move|c|{let mut p=load(&c,&id)?;p.as_object_mut().unwrap().remove("reviewPages");for q in p["questions"].as_array_mut().unwrap(){for k in ["answer","reference","explanation"]{q.as_object_mut().unwrap().remove(k);}}Ok(Json(p))}).await
}
#[derive(Deserialize)]
struct Submission { paper_id:String,answers:HashMap<String,Value>,#[serde(default)] draft:bool }
fn mark(p:&Value,answers:&HashMap<String,Value>)->Result<Value,ApiError>{
    let qs=p["questions"].as_array().ok_or_else(||internal("invalid paper"))?;
    if answers.keys().any(|id|!qs.iter().any(|q|q["id"].as_str()==Some(id.as_str()))){return Err(ApiError::new(StatusCode::BAD_REQUEST,"包含未知题号"));}
    let mut score=0;let mut total=0;let mut filled=0;let mut results=vec![];
    for q in qs {
        let id=q["id"].as_str().unwrap();let response=answers.get(id).cloned().unwrap_or(Value::Null);
        let options=q["options"].as_array().unwrap();
        let answered=if response.is_null(){false}else if !options.is_empty(){
            let n=response.as_u64().ok_or(ApiError::new(StatusCode::BAD_REQUEST,"选项格式无效"))?;
            if n>=options.len() as u64{return Err(ApiError::new(StatusCode::BAD_REQUEST,"选项超出范围"));}true
        }else{let text=response.as_str().ok_or(ApiError::new(StatusCode::BAD_REQUEST,"文字答案格式无效"))?;if text.len()>6000{return Err(ApiError::new(StatusCode::BAD_REQUEST,"单题答案过长"));}!text.trim().is_empty()};
        if answered{filled+=1;}
        let scored=q["answer"].as_u64().is_some();
        let correct=if scored{total+=1;let yes=answered&&response==q["answer"];if yes{score+=1;}json!(yes)}else{Value::Null};
        results.push(json!({"id":id,"response":response,"correct":correct,"answer":q["answer"],"reference":q["reference"],"explanation":q["explanation"],"reviewNote":q["reviewNote"]}));
    }
    Ok(json!({"paperId":p["id"],"title":p["title"],"score":score,"total":total,"questionCount":qs.len(),"answered":filled,"selfReview":qs.len()-total,"results":results,"reviewPages":p["reviewPages"]}))
}
async fn submit(State(s):State<AppState>,h:HeaderMap,Json(b):Json<Submission>)->Result<Json<Value>,ApiError>{
    // Guests may practise; only authenticated submissions enter account history.
    let session=if read_cookie(&h).is_some(){let session=authenticate(&s,&h).await?;require_csrf(&h,&session)?;Some(session)}else{None};
    with_db(&s,move|c|{let p=load(&c,&b.paper_id)?;let mut result=mark(&p,&b.answers)?;
        if b.answers.is_empty(){return Err(ApiError::new(StatusCode::BAD_REQUEST,"请先填写至少一道题"));}
        if b.draft{result=json!({"paperId":b.paper_id,"title":p["title"],"answers":b.answers,"draft":true});}else{result["answers"]=json!(b.answers);result["draft"]=json!(false);}
        result["savedToAccount"]=json!(session.is_some());
        if let Some(session)=session {c.execute("INSERT INTO worksheet_attempts(user_id,paper_id,content) VALUES(?1,?2,?3)",params![session.user_id,b.paper_id,result.to_string()]).map_err(internal)?;}
        Ok(Json(result))
    }).await
}
async fn history(State(s):State<AppState>,h:HeaderMap)->Result<Json<Value>,ApiError>{
    let session=authenticate(&s,&h).await?;
    with_db(&s,move|c|{let mut st=c.prepare("SELECT content,created_at FROM worksheet_attempts WHERE user_id=?1 ORDER BY id DESC LIMIT 50").map_err(internal)?;let rows=st.query_map([session.user_id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).map_err(internal)?;let mut out=vec![];for row in rows{let (raw,date)=row.map_err(internal)?;let mut v:Value=serde_json::from_str(&raw).map_err(internal)?;v["createdAt"]=json!(date);out.push(v);}Ok(Json(json!(out)))}).await
}
async fn admin_list(State(s):State<AppState>,h:HeaderMap)->Result<Json<Value>,ApiError>{
    platform::admin_session(&s,&h).await?;
    with_db(&s,|c|{let mut st=c.prepare("SELECT content,published FROM worksheets ORDER BY id").map_err(internal)?;let rows=st.query_map([],|r|Ok((r.get::<_,String>(0)?,r.get::<_,bool>(1)?))).map_err(internal)?;let mut out=vec![];for row in rows{let (raw,published)=row.map_err(internal)?;let mut p:Value=serde_json::from_str(&raw).map_err(internal)?;p["published"]=json!(published);out.push(p);}Ok(Json(json!(out)))}).await
}
async fn save(State(s):State<AppState>,h:HeaderMap,Json(p):Json<Value>)->Result<Json<Value>,ApiError>{
    let session=platform::admin_session(&s,&h).await?;require_csrf(&h,&session)?;
    let bad=||ApiError::new(StatusCode::BAD_REQUEST,"请检查题组 ID、标题、题目、选项和参考答案格式");
    let id=p["id"].as_str().ok_or_else(bad)?.to_owned();
    if id.is_empty()||id.len()>100||!id.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'||b==b'_')||p["title"].as_str().is_none_or(|t|t.trim().is_empty()||t.len()>500){return Err(bad());}
    if !matches!(p["subject"].as_str(),Some("english"|"math")){return Err(bad());}
    let qs=p["questions"].as_array().ok_or_else(bad)?;
    if qs.is_empty()||qs.len()>200{return Err(bad());}
    let mut seen=std::collections::HashSet::new();
    for q in qs {let qid=q["id"].as_str().ok_or_else(bad)?;if qid.is_empty()||!seen.insert(qid)||q["prompt"].as_str().is_none(){return Err(bad());}let options=q["options"].as_array().ok_or_else(bad)?;if options.len()>6||options.iter().any(|o|!o.is_string())||q.get("answer").is_some_and(|a|a.as_u64().is_none_or(|n|n>=options.len() as u64)){return Err(bad());}}
    for field in ["pages","reviewPages"]{if let Some(v)=p.get(field){let urls=v.as_array().ok_or_else(bad)?;if urls.len()>100||urls.iter().any(|v|v.as_str().is_none_or(|u|!u.starts_with("/worksheets/")||u.contains("..")||u.contains(['\\','\n','\r','?','#']))){return Err(bad());}}}
    with_db(&s,move|mut c|{let tx=c.transaction().map_err(internal)?;tx.execute("INSERT INTO worksheets(id,content,published) VALUES(?1,?2,?3) ON CONFLICT(id) DO UPDATE SET content=excluded.content,published=excluded.published",params![id,p.to_string(),p["published"].as_bool().unwrap_or(true)]).map_err(internal)?;tx.execute("INSERT INTO admin_audit(actor,action,target) VALUES(?1,'编辑导入题组',?2)",params![session.user_id,id]).map_err(internal)?;tx.commit().map_err(internal)?;Ok(Json(json!({"saved":true})))}).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn reference_bank_is_complete_and_scoring_excludes_self_review(){
        let bank:Vec<Value>=serde_json::from_str(include_str!("../data/worksheets.json")).unwrap();
        assert_eq!(bank.iter().map(|p|p["questions"].as_array().unwrap().len()).sum::<usize>(),301);
        for p in bank{let mut answers=HashMap::new();let mut expected=0;for q in p["questions"].as_array().unwrap(){assert!(q["explanation"].is_string());if let Some(a)=q.get("answer"){expected+=1;answers.insert(q["id"].as_str().unwrap().to_owned(),a.clone());}else{assert!(q["reference"].is_string());answers.insert(q["id"].as_str().unwrap().to_owned(),if q["options"].as_array().unwrap().is_empty(){json!("my answer")}else{json!(0)});}}let r=mark(&p,&answers).unwrap();assert_eq!(r["score"],expected);assert_eq!(r["total"],expected);assert_eq!(r["answered"],p["questions"].as_array().unwrap().len());}
    }
    #[test] fn forged_questions_and_options_rejected(){let p=json!({"questions":[{"id":"q","options":["A","B"],"answer":0}]});assert!(mark(&p,&HashMap::from([("unknown".into(),json!(0))])).is_err());assert!(mark(&p,&HashMap::from([("q".into(),json!(3))])).is_err());}
}
