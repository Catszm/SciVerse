use axum::{
    body::Body,
    http::{Request, StatusCode},
    Router,
};
use http_body_util::BodyExt;
use sciverse_server::{
    db,
    english_content::{self, WordPack},
    AppState,
};
use serde_json::{json, Value};
use tower::ServiceExt;

struct App {
    router: Router,
    path: std::path::PathBuf,
    _dir: tempfile::TempDir,
}
impl App {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("english.db");
        db::init_db(&path).unwrap();
        Self {
            router: sciverse_server::app(AppState {
                db_path: path.clone(),
            }),
            path,
            _dir: dir,
        }
    }
    async fn call(
        &self,
        method: &str,
        path: &str,
        body: Value,
        cookie: &str,
        csrf: &str,
    ) -> (u16, Value) {
        let request = Request::builder()
            .method(method)
            .uri(path)
            .header("content-type", "application/json")
            .header("cookie", cookie)
            .header("x-csrf-token", csrf)
            .body(if method == "GET" {
                Body::empty()
            } else {
                Body::from(body.to_string())
            })
            .unwrap();
        let response = self.router.clone().oneshot(request).await.unwrap();
        let status = response.status().as_u16();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }
    async fn register(&self, name: &str) -> (String, String) {
        let response=self.router.clone().oneshot(Request::builder().method("POST").uri("/api/auth/register").header("content-type","application/json").body(Body::from(json!({"username":name,"email":format!("{name}@example.com"),"password":"TestPassword123","confirmPassword":"TestPassword123","grade":7,"themeStyle":"tech","themeMode":"light"}).to_string())).unwrap()).await.unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let cookie = response.headers()["set-cookie"]
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .to_owned();
        let body: Value =
            serde_json::from_slice(&response.into_body().collect().await.unwrap().to_bytes())
                .unwrap();
        (cookie, body["csrfToken"].as_str().unwrap().into())
    }
    async fn start(&self, c: &str, s: &str, level: &str) -> Value {
        let (status, result) = self
            .call(
                "POST",
                "/api/english/runs",
                json!({"levelId":level,"points":9999,"userId":9999}),
                c,
                s,
            )
            .await;
        assert_eq!(status, 200, "{result}");
        result
    }
    async fn answer(
        &self,
        c: &str,
        s: &str,
        id: &str,
        step: i64,
        answer: &str,
        rating: &str,
    ) -> Value {
        let (status,result)=self.call("POST",&format!("/api/english/runs/{id}/answer"),json!({"step":step,"answer":answer,"selfRating":rating,"isCorrect":true,"points":9999}),c,s).await;
        assert_eq!(status, 200, "{result}");
        result
    }
    async fn finish(
        &self,
        c: &str,
        s: &str,
        run: &Value,
        correct: [bool; 4],
        rating: &str,
    ) -> Value {
        let id = run["id"].as_str().unwrap();
        self.answer(c, s, id, 0, "", "").await;
        for step in 1..=3 {
            let expected = if step == 1 {
                run["word"]["meaningZh"].as_str().unwrap()
            } else {
                run["word"]["spelling"].as_str().unwrap()
            };
            self.answer(
                c,
                s,
                id,
                step,
                if correct[(step - 1) as usize] {
                    expected
                } else {
                    "incorrect"
                },
                rating,
            )
            .await;
        }
        self.answer(
            c,
            s,
            id,
            4,
            if correct[3] {
                run["word"]["spelling"].as_str().unwrap()
            } else {
                "incorrect"
            },
            rating,
        )
        .await
    }
    async fn state(&self, c: &str) -> Value {
        let (s, v) = self
            .call("GET", "/api/english/state", Value::Null, c, "")
            .await;
        assert_eq!(s, 200);
        v
    }
}

#[test]
fn pack_quality_images_and_all_grades() {
    let pack: WordPack = serde_json::from_str(include_str!("../data/english-sample.json")).unwrap();
    english_content::validate_pack(&pack).unwrap();
    assert_eq!(pack.words.len(), 30);
    for grade in 7..=9 {
        assert_eq!(pack.words.iter().filter(|w| w.grade == grade).count(), 10);
        for region in english_content::REGIONS {
            assert_eq!(
                pack.words
                    .iter()
                    .filter(|w| w.grade == grade && w.region == region)
                    .count(),
                2
            );
        }
    }
    for method in ["scene", "compound", "story"] {
        assert!(pack.words.iter().any(|w| w.memory_method == method));
    }
    for word in &pack.words {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap();
        let svg = std::fs::read_to_string(
            root.join("public")
                .join(word.image_path.trim_start_matches('/')),
        )
        .unwrap();
        assert!(svg.contains("viewBox=\"0 0 400 240\""));
        assert!(!svg.contains("<text"));
        assert!(word.source_url.contains("collinsdictionary.com"));
    }
}

#[test]
fn phase_two_database_migrates_without_losing_users_or_edits() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("old.db");
    let old = db::open_db(&path).unwrap();
    old.execute_batch(include_str!("../migrations/001_init.sql"))
        .unwrap();
    old.execute("INSERT INTO users(username,email,password_hash,grade) VALUES('existing','existing@example.com','old-hash',8)",[]).unwrap();
    drop(old);
    db::init_db(&path).unwrap();
    let connection = db::open_db(&path).unwrap();
    connection
        .execute(
            "UPDATE words SET meaning_zh='维护后的示例释义' WHERE id='sample-apple'",
            [],
        )
        .unwrap();
    drop(connection);
    db::init_db(&path).unwrap();
    let connection = db::open_db(&path).unwrap();
    assert_eq!(
        connection
            .query_row("SELECT COUNT(*) FROM users", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
    assert_eq!(
        connection
            .query_row("SELECT grade FROM users", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        8
    );
    assert_eq!(
        connection
            .query_row(
                "SELECT meaning_zh FROM words WHERE id='sample-apple'",
                [],
                |r| r.get::<_, String>(0)
            )
            .unwrap(),
        "维护后的示例释义"
    );
    assert_eq!(english_content::load_words(&connection).unwrap().len(), 30);
}

#[tokio::test]
async fn wrong_answers_schedule_review_and_self_rating_is_not_mastery() {
    let t = App::new();
    let (c, s) = t.register("word_learner").await;
    let run = t.start(&c, &s, "g7-village-1").await;
    let id = run["id"].as_str().unwrap();
    assert_eq!(
        t.call(
            "POST",
            &format!("/api/english/runs/{id}/answer"),
            json!({"step":2,"answer":"apple","selfRating":"remember"}),
            &c,
            &s
        )
        .await
        .0,
        409
    );
    let result = t.finish(&c, &s, &run, [false; 4], "remember").await;
    assert_eq!(result["run"]["stars"], 0);
    assert_eq!(result["run"]["reward"], 0);
    assert_eq!(result["run"]["memory"]["masteryLevel"], 0);
    assert_eq!(result["run"]["memory"]["spellingCorrect"], 0);
    let state = t.state(&c).await;
    assert_eq!(state["summary"]["todayReview"], 1);
    assert_eq!(state["summary"]["mastered"], 0);
    assert_eq!(state["summary"]["streakDays"], 1);
    assert_eq!(state["levels"][0]["status"], "in_progress");
    assert_eq!(state["levels"][1]["unlocked"], false);
    let connection = db::open_db(&t.path).unwrap();
    let seconds: i64 = connection
        .query_row(
            "SELECT unixepoch(next_review_at)-unixepoch(last_studied_at) FROM word_memory_records",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(seconds, 600);
    assert_eq!(
        connection
            .query_row(
                "SELECT COUNT(*) FROM review_plans WHERE completed_at IS NULL",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
        1
    );
}

#[tokio::test]
async fn perfect_progress_unlocks_persists_and_rewards_once() {
    let t = App::new();
    let (c, s) = t.register("word_learner").await;
    let run = t.start(&c, &s, "g7-village-1").await;
    let result = t.finish(&c, &s, &run, [true; 4], "remember").await;
    assert_eq!(result["run"]["stars"], 3);
    assert_eq!(result["run"]["reward"], 15);
    assert_eq!(result["run"]["memory"]["masteryLevel"], 3);
    let repeated = t
        .answer(
            &c,
            &s,
            run["id"].as_str().unwrap(),
            4,
            "different",
            "remember",
        )
        .await;
    assert_eq!(repeated["duplicate"], true);
    assert_eq!(repeated["feedback"]["correct"], true);
    let state = t.state(&c).await;
    assert_eq!(state["summary"]["xp"], 15);
    assert_eq!(state["summary"]["learned"], 1);
    assert_eq!(state["summary"]["completedLevels"], 1);
    assert_eq!(state["levels"][1]["unlocked"], true);
    db::init_db(&t.path).unwrap();
    let router = sciverse_server::app(AppState {
        db_path: t.path.clone(),
    });
    let response = router
        .oneshot(
            Request::builder()
                .uri("/api/english/state")
                .header("cookie", &c)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), 200);
    let second = t.start(&c, &s, "g7-village-1").await;
    assert_ne!(second["id"], run["id"]);
    let result = t.finish(&c, &s, &second, [true; 4], "remember").await;
    assert_eq!(result["run"]["reward"], 0);
    assert_eq!(result["run"]["memory"]["masteryLevel"], 4);
    assert_eq!(result["run"]["memory"]["studyCount"], 2);
    assert_eq!(t.state(&c).await["summary"]["mastered"], 1);
    let connection = db::open_db(&t.path).unwrap();
    assert_eq!(
        connection
            .query_row(
                "SELECT COUNT(*) FROM learning_records WHERE activity_kind='word_practice'",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
        2
    );
}

#[tokio::test]
async fn private_runs_reviews_and_locks_cannot_be_bypassed() {
    let t = App::new();
    let (a, sa) = t.register("learner_a").await;
    let (b, sb) = t.register("learner_b").await;
    assert_eq!(
        t.call("GET", "/api/english/catalog", Value::Null, "", "")
            .await
            .1
            .as_array()
            .unwrap()
            .len(),
        30
    );
    assert_eq!(
        t.call("GET", "/api/english/state", Value::Null, "", "")
            .await
            .0,
        401
    );
    assert_eq!(
        t.call(
            "POST",
            "/api/english/runs",
            json!({"levelId":"g7-village-1"}),
            &a,
            ""
        )
        .await
        .0,
        403
    );
    assert_eq!(
        t.call(
            "POST",
            "/api/english/runs",
            json!({"levelId":"g7-village-2"}),
            &a,
            &sa
        )
        .await
        .0,
        403
    );
    let run = t.start(&a, &sa, "g7-village-1").await;
    let id = run["id"].as_str().unwrap();
    assert_eq!(
        t.call(
            "GET",
            &format!("/api/english/runs/{id}"),
            Value::Null,
            &b,
            ""
        )
        .await
        .0,
        404
    );
    assert_eq!(
        t.call(
            "POST",
            &format!("/api/english/runs/{id}/answer"),
            json!({"step":0,"answer":""}),
            &b,
            &sb
        )
        .await
        .0,
        404
    );
    t.finish(&a, &sa, &run, [true; 4], "remember").await;
    assert_eq!(t.state(&b).await["summary"]["learned"], 0);
    assert_eq!(
        t.call(
            "POST",
            "/api/english/runs",
            json!({"purpose":"review","wordId":"sample-apple","userId":1}),
            &b,
            &sb
        )
        .await
        .0,
        403
    );
    let open = t.start(&a, &sa, "g7-village-2").await;
    let connection = db::open_db(&t.path).unwrap();
    connection
        .execute(
            "UPDATE english_runs SET expires_at=0 WHERE id=?1",
            [open["id"].as_str().unwrap()],
        )
        .unwrap();
    assert_eq!(
        t.call(
            "GET",
            &format!("/api/english/runs/{}", open["id"].as_str().unwrap()),
            Value::Null,
            &a,
            ""
        )
        .await
        .0,
        410
    );
}

#[tokio::test]
async fn due_review_shortens_on_failure_and_daily_reward_is_unique() {
    let t = App::new();
    let (c, s) = t.register("word_learner").await;
    let run = t.start(&c, &s, "g7-village-1").await;
    t.finish(&c, &s, &run, [false; 4], "unknown").await;
    for index in 0..2 {
        let connection = db::open_db(&t.path).unwrap();
        connection
            .execute(
                "UPDATE word_memory_records SET next_review_at=datetime('now','-1 minute')",
                [],
            )
            .unwrap();
        drop(connection);
        let (status, review) = t
            .call(
                "POST",
                "/api/english/runs",
                json!({"purpose":"review","wordId":"sample-apple"}),
                &c,
                &s,
            )
            .await;
        assert_eq!(status, 200);
        let result = t.finish(&c, &s, &review, [true; 4], "remember").await;
        assert_eq!(result["run"]["reward"], if index == 0 { 18 } else { 0 });
    }
    let connection = db::open_db(&t.path).unwrap();
    assert_eq!(
        connection
            .query_row(
                "SELECT COUNT(*) FROM point_entries WHERE source_type='english_review'",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
        1
    );
    assert_eq!(
        connection
            .query_row(
                "SELECT COUNT(*) FROM review_plans WHERE completed_at IS NULL",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
        1
    );
}

#[tokio::test]
async fn star_thresholds_and_real_spelling_normalization() {
    let t = App::new();
    let (c, s) = t.register("word_learner").await;
    let run = t.start(&c, &s, "g7-village-1").await;
    let id = run["id"].as_str().unwrap();
    t.answer(&c, &s, id, 0, "", "").await;
    t.answer(&c, &s, id, 1, "苹果", "").await;
    t.answer(&c, &s, id, 2, " APPLE \n", "fuzzy").await;
    let result = t.answer(&c, &s, id, 3, "appel", "").await;
    assert_eq!(result["feedback"]["correct"], false);
    let result = t.answer(&c, &s, id, 4, "apple", "").await;
    assert_eq!(result["run"]["stars"], 2);
    assert_eq!(result["run"]["memory"]["masteryLevel"], 2);
    let run = t.start(&c, &s, "g7-village-2").await;
    let result = t
        .finish(&c, &s, &run, [true, true, false, false], "remember")
        .await;
    assert_eq!(result["run"]["stars"], 1);
    assert_eq!(t.state(&c).await["levels"][2]["unlocked"], true);
}

#[tokio::test]
async fn simultaneous_final_submission_is_idempotent() {
    let t = App::new();
    let (c, s) = t.register("word_learner").await;
    let run = t.start(&c, &s, "g7-village-1").await;
    let id = run["id"].as_str().unwrap();
    for step in 0..4 {
        t.answer(
            &c,
            &s,
            id,
            step,
            if step == 1 {
                "苹果"
            } else if step == 0 {
                ""
            } else {
                "apple"
            },
            "remember",
        )
        .await;
    }
    let (a, b) = tokio::join!(
        t.answer(&c, &s, id, 4, "apple", "remember"),
        t.answer(&c, &s, id, 4, "apple", "remember")
    );
    assert_ne!(a["duplicate"], b["duplicate"]);
    assert_eq!(t.state(&c).await["summary"]["xp"], 15);
    assert_eq!(t.state(&c).await["memories"][0]["studyCount"], 1);
}

#[test]
fn admin_import_is_validated_transactional_and_preserves_progress() {
    let t = App::new();
    let mut pack: WordPack =
        serde_json::from_str(include_str!("../data/english-sample.json")).unwrap();
    pack.words[0].image_path = "/images/words/../secret.svg".into();
    assert!(english_content::validate_pack(&pack).is_err());
    pack.words[0].image_path = "/images/words/apple.svg".into();
    let mut connection = db::open_db(&t.path).unwrap();
    let before = english_content::load_words(&connection).unwrap()[0]
        .meaning_zh
        .clone();
    pack.words[0].meaning_zh = "临时修改".into();
    pack.words[1].level = 1;
    {
        let tx = connection.transaction().unwrap();
        assert!(english_content::import_pack(&tx, &pack, true).is_err());
    }
    assert_eq!(
        english_content::load_words(&connection).unwrap()[0].meaning_zh,
        before
    );
    pack.words[1].level = 2;
    let tx = connection.transaction().unwrap();
    english_content::import_pack(&tx, &pack, true).unwrap();
    tx.commit().unwrap();
    assert_eq!(
        english_content::load_words(&connection).unwrap()[0].meaning_zh,
        "临时修改"
    );
}
