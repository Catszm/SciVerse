use axum::{
    body::Body,
    http::{Request, StatusCode},
    Router,
};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

struct TestApp {
    app: Router,
    path: std::path::PathBuf,
    _dir: tempfile::TempDir,
}
impl TestApp {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("test.db");
        sciverse_server::db::init_db(&path).unwrap();
        Self {
            app: sciverse_server::app(sciverse_server::AppState {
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
    ) -> (StatusCode, Value, String) {
        let mut request = Request::builder()
            .method(method)
            .uri(path)
            .header("content-type", "application/json");
        if !cookie.is_empty() {
            request = request.header("cookie", cookie);
        }
        if !csrf.is_empty() {
            request = request.header("x-csrf-token", csrf);
        }
        let response = self
            .app
            .clone()
            .oneshot(
                request
                    .body(if method == "GET" {
                        Body::empty()
                    } else {
                        Body::from(body.to_string())
                    })
                    .unwrap(),
            )
            .await
            .unwrap();
        let status = response.status();
        let cookie = response
            .headers()
            .get("set-cookie")
            .map(|v| v.to_str().unwrap().to_owned())
            .unwrap_or_default();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
            cookie,
        )
    }
    async fn register(&self, name: &str) -> (Value, String) {
        let (s, b, c) = self
            .call("POST", "/api/auth/register", registration(name), "", "")
            .await;
        assert_eq!(s, 200, "{b}");
        assert!(c.contains("HttpOnly") && c.contains("SameSite=Strict"));
        (b, c.split(';').next().unwrap().to_owned())
    }
}
fn registration(name: &str) -> Value {
    json!({"username":name,"email":format!("{name}@example.com"),"password":"TestPassword123","confirmPassword":"TestPassword123","grade":7,"themeStyle":"tech","themeMode":"light"})
}

#[tokio::test]
async fn registration_hash_validation_and_duplicates() {
    let t = TestApp::new();
    let (a, _) = t.register("learner_a").await;
    assert_eq!(a["account"]["grade"], 7);
    assert_eq!(a["account"]["points"], 0);
    let db = sciverse_server::db::open_db(&t.path).unwrap();
    let hash: String = db
        .query_row("SELECT password_hash FROM users", [], |r| r.get(0))
        .unwrap();
    assert!(hash.starts_with("$argon2id$"));
    assert!(!hash.contains("TestPassword123"));
    assert_eq!(
        t.call(
            "POST",
            "/api/auth/register",
            registration("learner_a"),
            "",
            ""
        )
        .await
        .0,
        409
    );
    for field in ["confirmPassword", "email", "username", "grade"] {
        let mut b = registration("other_user");
        b[field] = if field == "grade" {
            json!(6)
        } else {
            json!("!")
        };
        assert_eq!(t.call("POST", "/api/auth/register", b, "", "").await.0, 400);
    }
}

#[tokio::test]
async fn login_refresh_logout_expiry_and_csrf() {
    let t = TestApp::new();
    t.register("learner_a").await;
    assert_eq!(
        t.call(
            "POST",
            "/api/auth/login",
            json!({"identifier":"learner_a","password":"wrong"}),
            "",
            ""
        )
        .await
        .0,
        401
    );
    let (s, b, c) = t
        .call(
            "POST",
            "/api/auth/login",
            json!({"identifier":"learner_a@example.com","password":"TestPassword123"}),
            "",
            "",
        )
        .await;
    assert_eq!(s, 200);
    let cookie = c.split(';').next().unwrap();
    let csrf = b["csrfToken"].as_str().unwrap();
    assert_eq!(
        t.call("GET", "/api/auth/me", Value::Null, cookie, "")
            .await
            .1["account"]["username"],
        "learner_a"
    );
    assert_eq!(
        t.call("PATCH", "/api/me/grade", json!({"grade":9}), cookie, "")
            .await
            .0,
        403
    );
    assert_eq!(
        t.call("POST", "/api/auth/logout", json!({}), cookie, csrf)
            .await
            .0,
        204
    );
    assert_eq!(
        t.call("GET", "/api/auth/me", Value::Null, cookie, "")
            .await
            .0,
        401
    );
    let (b, c) = t.register("learner_b").await;
    let db = sciverse_server::db::open_db(&t.path).unwrap();
    db.execute("UPDATE sessions SET expires_at=0", []).unwrap();
    assert_eq!(
        t.call(
            "GET",
            "/api/auth/me",
            Value::Null,
            &c,
            b["csrfToken"].as_str().unwrap()
        )
        .await
        .0,
        401
    );
}

#[tokio::test]
async fn isolation_persistence_points_and_achievements() {
    let t = TestApp::new();
    let (a, ca) = t.register("learner_a").await;
    let (b, cb) = t.register("learner_b").await;
    let sa = a["csrfToken"].as_str().unwrap();
    let sb = b["csrfToken"].as_str().unwrap();
    assert_eq!(
        t.call(
            "PATCH",
            "/api/me/theme",
            json!({"themeStyle":"realistic","themeMode":"dark","userId":b["account"]["id"]}),
            &ca,
            sa
        )
        .await
        .0,
        200
    );
    t.call("PATCH", "/api/me/grade", json!({"grade":9}), &ca, sa)
        .await;
    for id in ["english", "biology", "physics", "chemistry", "physics"] {
        assert_eq!(
            t.call(
                "POST",
                "/api/learning/visits",
                json!({"subjectId":id,"points":9999,"userId":b["account"]["id"]}),
                &ca,
                sa
            )
            .await
            .0,
            200
        );
    }
    let a = t.call("GET", "/api/auth/me", Value::Null, &ca, "").await.1;
    assert_eq!(a["account"]["points"], 40);
    assert_eq!(a["account"]["totalActivities"], 4);
    assert_eq!(a["account"]["achievements"].as_array().unwrap().len(), 2);
    let b = t.call("GET", "/api/auth/me", Value::Null, &cb, "").await.1;
    assert_eq!(b["account"]["points"], 0);
    assert_eq!(b["account"]["settings"]["themeStyle"], "tech");
    assert_eq!(b["account"]["grade"], 7);
    let rebuilt = sciverse_server::app(sciverse_server::AppState {
        db_path: t.path.clone(),
    });
    let t2 = TestApp {
        app: rebuilt,
        path: t.path.clone(),
        _dir: tempfile::tempdir().unwrap(),
    };
    let persisted = t2.call("GET", "/api/auth/me", Value::Null, &ca, "").await.1;
    assert_eq!(persisted["account"]["grade"], 9);
    assert_eq!(persisted["account"]["settings"]["themeMode"], "dark");
    assert_eq!(
        t.call("GET", "/api/learning/records", Value::Null, &cb, sb)
            .await
            .1,
        json!([])
    );
    for path in [
        "/api/learning/records",
        "/api/learning/wrong-answers",
        "/api/learning/word-progress",
    ] {
        assert_eq!(t.call("GET", path, Value::Null, "", "").await.0, 401);
    }
}

#[tokio::test]
async fn wrong_answers_and_memory_are_user_scoped() {
    let t = TestApp::new();
    let (a, ca) = t.register("learner_a").await;
    let (_, cb) = t.register("learner_b").await;
    let id = a["account"]["id"].as_i64().unwrap();
    let db = sciverse_server::db::open_db(&t.path).unwrap();
    db.execute("INSERT INTO questions(id,subject_id,prompt_zh,question_type,answer_key) VALUES('q','math','1+1','number','2')",[]).unwrap();
    db.execute("INSERT INTO answer_attempts(user_id,question_id,submitted_answer,is_correct) VALUES(?1,'q','3',0)",[id]).unwrap();
    db.execute("INSERT INTO words(id,spelling,ipa,meaning_zh,part_of_speech,example_en,example_zh,association_note_zh,grade,unit_key) VALUES('w','book','/bʊk/','书','n.','A book.','一本书。','图像联想',7,'sample')",[]).unwrap();
    db.execute(
        "INSERT INTO word_memory_records(user_id,word_id,recognizes) VALUES(?1,'w',1)",
        [id],
    )
    .unwrap();
    for path in ["/api/learning/wrong-answers", "/api/learning/word-progress"] {
        assert_eq!(
            t.call("GET", path, Value::Null, &ca, "")
                .await
                .1
                .as_array()
                .unwrap()
                .len(),
            1
        );
        assert_eq!(t.call("GET", path, Value::Null, &cb, "").await.1, json!([]));
    }
}

#[tokio::test]
async fn hostile_origin_and_mail_stub() {
    let t = TestApp::new();
    let req = Request::builder()
        .method("POST")
        .uri("/api/auth/login")
        .header("origin", "https://evil.example")
        .header("content-type", "application/json")
        .body(Body::from("{}"))
        .unwrap();
    assert_eq!(t.app.clone().oneshot(req).await.unwrap().status(), 403);
    assert_eq!(
        t.call(
            "POST",
            "/api/auth/request-email-verification",
            json!({}),
            "",
            ""
        )
        .await
        .0,
        501
    );
}

#[tokio::test]
async fn throttling_and_invalid_parameters() {
    let t = TestApp::new();
    let (a, c) = t.register("learner_a").await;
    let csrf = a["csrfToken"].as_str().unwrap();
    assert_eq!(
        t.call("PATCH", "/api/me/grade", json!({"grade":6}), &c, csrf)
            .await
            .0,
        400
    );
    assert_eq!(
        t.call(
            "PATCH",
            "/api/me/theme",
            json!({"themeStyle":"other","themeMode":"dark"}),
            &c,
            csrf
        )
        .await
        .0,
        400
    );
    assert_eq!(
        t.call(
            "POST",
            "/api/learning/visits",
            json!({"subjectId":"other"}),
            &c,
            csrf
        )
        .await
        .0,
        400
    );
    for _ in 0..10 {
        assert_eq!(
            t.call(
                "POST",
                "/api/auth/login",
                json!({"identifier":"absent","password":"wrong"}),
                "",
                ""
            )
            .await
            .0,
            401
        );
    }
    assert_eq!(
        t.call(
            "POST",
            "/api/auth/login",
            json!({"identifier":"absent","password":"wrong"}),
            "",
            ""
        )
        .await
        .0,
        429
    );
}
