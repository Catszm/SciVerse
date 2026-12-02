use axum::{
    body::Body,
    http::{Request, StatusCode},
    Router,
};
use http_body_util::BodyExt;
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
        let path = dir.path().join("science.db");
        sciverse_server::db::init_db(&path).unwrap();
        Self {
            router: sciverse_server::app(sciverse_server::AppState {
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
        let r = self
            .router
            .clone()
            .oneshot(
                Request::builder()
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
                    .unwrap(),
            )
            .await
            .unwrap();
        let status = r.status().as_u16();
        let data = r.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&data).unwrap_or(Value::Null))
    }
    async fn register(&self, name: &str) -> (String, String) {
        let r=self.router.clone().oneshot(Request::builder().method("POST").uri("/api/auth/register").header("content-type","application/json").body(Body::from(json!({"username":name,"email":format!("{name}@example.com"),"password":"TestPassword123","confirmPassword":"TestPassword123","grade":8,"themeStyle":"realistic","themeMode":"dark"}).to_string())).unwrap()).await.unwrap();
        assert_eq!(r.status(), StatusCode::OK);
        let cookie = r.headers()["set-cookie"]
            .to_str()
            .unwrap()
            .split(';')
            .next()
            .unwrap()
            .to_owned();
        let b: Value =
            serde_json::from_slice(&r.into_body().collect().await.unwrap().to_bytes()).unwrap();
        (cookie, b["csrfToken"].as_str().unwrap().into())
    }
}
fn report(id: &str, answer: usize) -> Value {
    json!({"submissionId":id,"observations":[{"values":{"angle":30}},{"values":{"angle":60}}],"answer":answer})
}

fn workspace(scene: Value) -> Value {
    json!({"title":"我的搭建方案","scene":scene,"notes":"比较两种实验条件","revision":0})
}

#[tokio::test]
async fn free_workspaces_persist_are_private_and_prevent_stale_overwrites() {
    let t = App::new();
    let (cookie, csrf) = t.register("free_owner").await;
    let (other, other_csrf) = t.register("free_other").await;
    for (subject, scene) in [
        ("physics", json!({"kind":"circuit","parts":[{"id":"p1","kind":"battery","x":180,"y":100,"value":6},{"id":"p2","kind":"lamp","x":500,"y":300,"value":20}],"wires":[{"from":"p1:a","to":"p2:a"},{"from":"p1:b","to":"p2:b"}]})),
        ("chemistry", json!({"kind":"chemistry","vessels":[{"id":"b1","name":"烧杯 1","water":50,"salt":5,"sand":0,"acid":1,"base":0,"temperature":20,"indicator":"litmus"}],"selected":"b1","log":["加酸液 10 mL"]})),
        ("biology", json!({"kind":"microscopy","specimen":"onion","eyepiece":16,"objective":40,"focus":55,"light":80,"stain":true,"salt":5})),
    ] {
        let path = format!("/api/science/workspaces/{subject}");
        let body = workspace(scene.clone());
        assert_eq!(t.call("GET", &path, Value::Null, "", "").await.0, 401);
        assert_eq!(t.call("POST", &path, body.clone(), &cookie, "").await.0, 403);
        assert_eq!(t.call("POST", &path, body.clone(), &cookie, &csrf).await, (200, {
            let (_, stored) = t.call("GET", &path, Value::Null, &cookie, "").await;
            json!({"revision":1,"updatedAt":stored["workspace"]["updatedAt"]})
        }));
        let (_, saved) = t.call("GET", &path, Value::Null, &cookie, "").await;
        let mut expected_scene = scene.clone();
        let mut stored_scene = saved["workspace"]["scene"].clone();
        fn normalize_numbers(value: &mut Value) {
            match value {
                Value::Number(n) => *value = json!(n.as_f64().unwrap()),
                Value::Array(items) => items.iter_mut().for_each(normalize_numbers),
                Value::Object(items) => items.values_mut().for_each(normalize_numbers),
                _ => (),
            }
        }
        normalize_numbers(&mut expected_scene); normalize_numbers(&mut stored_scene);
        assert_eq!(stored_scene, expected_scene);
        assert_eq!(saved["workspace"]["notes"], body["notes"]);
        assert_eq!(t.call("GET", &path, Value::Null, &other, "").await.1["workspace"], Value::Null);
        let mut updated = saved["workspace"].clone(); updated["notes"] = json!("第二次比较");
        assert_eq!(t.call("POST", &path, updated.clone(), &cookie, &csrf).await.0, 200);
        assert_eq!(t.call("POST", &path, updated.clone(), &cookie, &csrf).await.0, 409);
        assert_eq!(t.call("POST", &path, updated, &other, &other_csrf).await.0, 409);
    }
    sciverse_server::db::init_db(&t.path).unwrap();
    let db = sciverse_server::db::open_db(&t.path).unwrap();
    assert_eq!(db.query_row("SELECT count(*) FROM lab_workspaces", [], |r| r.get::<_, i64>(0)).unwrap(), 3);
    assert_eq!(db.query_row("SELECT count(*) FROM point_entries WHERE source_type='science_experiment'", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
}

#[tokio::test]
async fn free_workspace_validation_rejects_cross_subject_and_dangling_wires() {
    let t = App::new(); let (cookie, csrf) = t.register("free_validate").await;
    for scene in [
        json!({"kind":"circuit","parts":[],"wires":[{"from":"missing:a","to":"missing:b"}]}),
        json!({"kind":"circuit","parts":[{"id":"p1","kind":"battery","x":0,"y":0,"value":6}],"wires":[]}),
        json!({"kind":"circuit","parts":[{"id":"p1","kind":"resistor","x":100,"y":100,"value":0}],"wires":[]}),
        json!({"kind":"microscopy","specimen":"onion","eyepiece":16,"objective":40,"focus":55,"light":80,"stain":true,"salt":5}),
    ] { assert_eq!(t.call("POST", "/api/science/workspaces/physics", workspace(scene), &cookie, &csrf).await.0, 422); }
    let mut body = workspace(json!({"kind":"circuit","parts":[],"wires":[]})); body["userId"] = json!(999);
    assert_eq!(t.call("POST", "/api/science/workspaces/physics", body, &cookie, &csrf).await.0, 422);
    let invalid = workspace(json!({"kind":"microscopy","specimen":"onion","eyepiece":16,"objective":40,"focus":55,"light":80,"stain":true,"salt":11}));
    assert_eq!(t.call("POST", "/api/science/workspaces/biology", invalid, &cookie, &csrf).await.0, 422);
    assert_eq!(t.call("GET", "/api/science/workspaces/math", Value::Null, &cookie, "").await.0, 404);
}

#[tokio::test]
async fn all_models_calculate_and_catalog_separates_vendor_metadata() {
    let t = App::new();
    let (s, c) = t
        .call("GET", "/api/science/catalog", Value::Null, "", "")
        .await;
    assert_eq!(s, 200);
    assert_eq!(c["experiments"].as_array().unwrap().len(), 9);
    for lab in c["experiments"].as_array().unwrap() {
        assert!(lab["question"].get("answer").is_none());
        assert!(lab["question"].get("explanation").is_none());
    }
    for (id, values, index, expected) in [
        ("reflection", json!({"angle":30}), 0, 30.),
        ("motion", json!({"speed":3,"time":4}), 0, 12.),
        ("ohm", json!({"voltage":6,"resistance":20}), 0, 0.3),
        ("dissolving", json!({"water":100,"salt":50}), 1, 14.),
        ("microscope", json!({"eyepiece":10,"objective":40}), 0, 400.),
        ("energy", json!({"energy":1000,"efficiency":10}), 2, 10.),
    ] {
        let (s, o) = t
            .call(
                "POST",
                &format!("/api/science/experiments/{id}/observe"),
                json!({"values":values}),
                "",
                "",
            )
            .await;
        assert_eq!(s, 200, "{o}");
        assert!((o["metrics"][index]["number"].as_f64().unwrap() - expected).abs() < 1e-8);
    }
    for (id, values, text) in [
        ("filtration", json!({"mixture":1}), "滤液：食盐水"),
        ("indicator", json!({"sample":2,"indicator":1}), "蓝色"),
        ("cells", json!({"cell":1,"part":3}), "没有细胞壁"),
    ] {
        let (s, o) = t
            .call(
                "POST",
                &format!("/api/science/experiments/{id}/observe"),
                json!({"values":values}),
                "",
                "",
            )
            .await;
        assert_eq!(s, 200);
        assert!(o["summary"].as_str().unwrap().contains(text));
    }
    assert_eq!(t.call("GET", "/api/science/nobook-catalog", Value::Null, "", "").await.0, 404);

}

#[tokio::test]
async fn invalid_parameters_observations_and_control_variables_are_rejected() {
    let t = App::new();
    let (c, s) = t.register("science_validation").await;
    for values in [
        json!({"angle":81}),
        json!({"angle":32}),
        json!({}),
        json!({"angle":30,"userId":1}),
    ] {
        assert_eq!(
            t.call(
                "POST",
                "/api/science/experiments/reflection/observe",
                json!({"values":values}),
                "",
                ""
            )
            .await
            .0,
            400
        );
    }
    assert_eq!(
        t.call(
            "POST",
            "/api/science/experiments/cells/observe",
            json!({"values":{"cell":2,"part":0}}),
            "",
            ""
        )
        .await
        .0,
        400
    );
    assert_eq!(
        t.call(
            "POST",
            "/api/science/experiments/absent/observe",
            json!({"values":{}}),
            "",
            ""
        )
        .await
        .0,
        404
    );
    let mut r = report("validation-001", 1);
    r["observations"][1] = r["observations"][0].clone();
    assert_eq!(
        t.call(
            "POST",
            "/api/science/experiments/reflection/report",
            r,
            &c,
            &s
        )
        .await
        .0,
        400
    );
    let r = json!({"submissionId":"control-001","observations":[{"values":{"speed":3,"time":2}},{"values":{"speed":4,"time":3}}],"answer":2});
    assert_eq!(
        t.call("POST", "/api/science/experiments/motion/report", r, &c, &s)
            .await
            .0,
        400
    );
    assert_eq!(
        t.call("GET", "/api/science/state", Value::Null, &c, "")
            .await
            .1["reports"],
        json!([])
    );
}

#[tokio::test]
async fn reports_are_private_persistent_and_rewarded_once() {
    let t = App::new();
    let (c, s) = t.register("science_owner").await;
    let (other, other_s) = t.register("science_other").await;
    assert_eq!(
        t.call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("report-001", 1),
            "",
            ""
        )
        .await
        .0,
        401
    );
    assert_eq!(
        t.call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("report-001", 1),
            &c,
            "bad"
        )
        .await
        .0,
        403
    );
    let (status, wrong) = t
        .call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("report-wrong", 0),
            &c,
            &s,
        )
        .await;
    assert_eq!(status, 200);
    assert_eq!(wrong["correct"], false);
    assert_eq!(wrong["pointsEarned"], 0);
    let (status, passed) = t
        .call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("report-001", 1),
            &c,
            &s,
        )
        .await;
    assert_eq!(status, 200);
    assert_eq!(passed["pointsEarned"], 10);
    assert_eq!(passed["observations"][1]["metrics"][1]["number"], 60.);
    assert_eq!(
        t.call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("report-001", 1),
            &c,
            &s
        )
        .await
        .1,
        passed
    );
    assert_eq!(
        t.call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("report-002", 1),
            &c,
            &s
        )
        .await
        .1["pointsEarned"],
        0
    );
    assert_eq!(
        t.call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("report-001", 0),
            &c,
            &s
        )
        .await
        .0,
        409
    );
    assert_eq!(
        t.call("GET", "/api/science/state", Value::Null, &other, "")
            .await
            .1,
        json!({"completed":[],"reports":[]})
    );
    assert_eq!(
        t.call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("report-001", 1),
            &other,
            &other_s
        )
        .await
        .1["pointsEarned"],
        10
    );
    sciverse_server::db::init_db(&t.path).unwrap();
    let router = sciverse_server::app(sciverse_server::AppState {
        db_path: t.path.clone(),
    });
    let r = router
        .oneshot(
            Request::builder()
                .uri("/api/science/state")
                .header("cookie", &c)
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    let result: Value =
        serde_json::from_slice(&r.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(result["completed"], json!(["reflection"]));
    assert_eq!(result["reports"].as_array().unwrap().len(), 3);
    let (_, a) = t.call("GET", "/api/auth/me", Value::Null, &c, "").await;
    assert_eq!(a["account"]["points"], 10);
    assert_eq!(a["account"]["settings"]["themeMode"], "dark");
    assert_eq!(
        a["account"]["recentRecords"][0]["activityKind"],
        "experiment_practice"
    );
}

#[tokio::test]
async fn simultaneous_report_retries_do_not_duplicate_records() {
    let t = App::new();
    let (c, s) = t.register("science_parallel").await;
    let (a, b) = tokio::join!(
        t.call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("parallel-001", 1),
            &c,
            &s
        ),
        t.call(
            "POST",
            "/api/science/experiments/reflection/report",
            report("parallel-001", 1),
            &c,
            &s
        )
    );
    assert_eq!(a.0, 200);
    assert_eq!(a, b);
    let db = sciverse_server::db::open_db(&t.path).unwrap();
    for table in [
        "science_reports",
        "experiment_completions",
        "point_entries",
        "learning_records",
    ] {
        let count: i64 = db
            .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 1, "{table}");
    }
}
