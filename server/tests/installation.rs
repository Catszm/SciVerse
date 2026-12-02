use axum::{body::Body, http::Request, Router};
use http_body_util::BodyExt;
use serde_json::{json,Value};
use tower::ServiceExt;

struct App { app:Router, path:std::path::PathBuf, _dir:tempfile::TempDir }
impl App {
    fn new()->Self {let dir=tempfile::tempdir().unwrap();let path=dir.path().join("bootstrap.db");sciverse_server::db::init_db(&path).unwrap();Self{app:sciverse_server::app(sciverse_server::AppState{db_path:path.clone()}),path,_dir:dir}}
    async fn call(&self,method:&str,path:&str,b:Value,cookie:&str,token:&str,csrf:&str)->(u16,Value,String){
        let mut req=Request::builder().method(method).uri(path).header("content-type","application/json");
        if !cookie.is_empty(){req=req.header("cookie",cookie)}if !token.is_empty(){req=req.header("x-setup-token",token)}if !csrf.is_empty(){req=req.header("x-csrf-token",csrf)}
        let r=self.app.clone().oneshot(req.body(if method=="GET"{Body::empty()}else{Body::from(b.to_string())}).unwrap()).await.unwrap();
        let status=r.status().as_u16();let cookie=r.headers().get("set-cookie").map(|v|v.to_str().unwrap().split(';').next().unwrap().to_owned()).unwrap_or_default();
        (status,serde_json::from_slice(&r.into_body().collect().await.unwrap().to_bytes()).unwrap(),cookie)
    }
    async fn draft(&self)->Value {
        let (_,s,_)=self.call("GET","/api/setup",Value::Null,"","","").await;
        let mut cfg=s["config"].clone();cfg["smtp"].as_object_mut().unwrap().remove("hasPassword");cfg["sms"].as_object_mut().unwrap().remove("hasApiKey");cfg["smtp"]["password"]=json!("");cfg["sms"]["apiKey"]=json!("");
        json!({"setupToken":s["setupToken"],"admin":admin("owner"),"config":cfg})
    }
}
fn admin(name:&str)->Value {json!({"username":name,"email":format!("{name}@example.com"),"password":"OwnerPassword123!","confirmPassword":"OwnerPassword123!","grade":7,"themeStyle":"tech","themeMode":"light"})}

#[tokio::test]
async fn setup_creates_admin_locks_installation_and_survives_restart(){
    let mut t=App::new();let b=t.draft().await;let token=b["setupToken"].as_str().unwrap();
    assert_eq!(t.call("POST","/api/setup",b.clone(),"","","").await.0,403);
    let (status,a,cookie)=t.call("POST","/api/setup",b.clone(),"",token,"").await;assert_eq!(status,200,"{a}");
    assert_eq!(t.call("POST","/api/setup",b.clone(),"",token,"").await.0,409);
    let (_,s,_)=t.call("GET","/api/setup",Value::Null,"","","").await;assert_eq!(s,json!({"installed":true}));
    assert_eq!(t.call("GET","/api/admin",Value::Null,&cookie,"","").await.0,200);
    assert_eq!(t.call("GET","/api/admin/infrastructure",Value::Null,"","","").await.0,401);
    t.app=sciverse_server::app(sciverse_server::AppState{db_path:t.path.clone()});
    assert_eq!(t.call("GET","/api/auth/me",Value::Null,&cookie,"","").await.1["account"]["username"],"owner");
    let c=sciverse_server::db::open_db(&t.path).unwrap();let hash:String=c.query_row("SELECT password_hash FROM users WHERE username='owner'",[],|r|r.get(0)).unwrap();assert!(hash.starts_with("$argon2"));assert!(!hash.contains("OwnerPassword"));
}

#[tokio::test]
async fn custom_database_is_active_and_original_users_are_preserved(){
    let t=App::new();let (_,_,old_cookie)=t.call("POST","/api/auth/register",admin("existing"),"","","").await;assert!(!old_cookie.is_empty());
    let mut b=t.draft().await;b["config"]["databasePath"]=json!(t._dir.path().join("selected.db").to_string_lossy());let token=b["setupToken"].as_str().unwrap();
    let (status,_,cookie)=t.call("POST","/api/setup",b.clone(),"",token,"").await;assert_eq!(status,200);
    let (_,me,_)=t.call("GET","/api/auth/me",Value::Null,&cookie,"","").await;assert_eq!(me["account"]["username"],"owner");
    assert_eq!(t.call("GET","/api/auth/me",Value::Null,&old_cookie,"","").await.0,401);
    let c=sciverse_server::db::open_db(&t.path).unwrap();let count:i64=c.query_row("SELECT count(*) FROM users WHERE username='existing'",[],|r|r.get(0)).unwrap();assert_eq!(count,1);
    assert!(t._dir.path().join("bootstrap-temporary.db").is_file());
}

#[tokio::test]
async fn existing_username_cannot_be_claimed_with_another_password(){
    let t=App::new();assert_eq!(t.call("POST","/api/auth/register",admin("existing"),"","","").await.0,200);
    let mut b=t.draft().await;b["admin"]=admin("existing");b["admin"]["password"]=json!("WrongPassword123!");b["admin"]["confirmPassword"]=json!("WrongPassword123!");let token=b["setupToken"].as_str().unwrap().to_owned();
    assert_eq!(t.call("POST","/api/setup",b.clone(),"",&token,"").await.0,409);
    assert_eq!(t.call("GET","/api/setup",Value::Null,"","","").await.1["installed"],false);
    b["admin"]=admin("existing");assert_eq!(t.call("POST","/api/setup",b,"",&token,"").await.0,200);
}

#[tokio::test]
async fn service_secrets_are_redacted_preserved_and_cleared_with_csrf(){
    let t=App::new();let mut b=t.draft().await;
    b["config"]["smtp"]=json!({"enabled":true,"host":"smtp.example.com","port":465,"security":"tls","username":"teacher","password":"private-smtp-value","from":"teacher@example.com"});
    b["config"]["sms"]=json!({"enabled":true,"endpoint":"https://sms.example.com/send","apiKey":"private-sms-value","sign":"科创宇宙","templateId":"test-template"});
    let token=b["setupToken"].as_str().unwrap().to_owned();let (s,a,cookie)=t.call("POST","/api/setup",b.clone(),"",&token,"").await;assert_eq!(s,200,"{a}");let csrf=a["csrfToken"].as_str().unwrap();
    let (_,v,_)=t.call("GET","/api/admin/infrastructure",Value::Null,&cookie,"","").await;
    assert!(v["smtp"]["password"].is_null());assert!(v["sms"]["apiKey"].is_null());assert_eq!(v["smtp"]["hasPassword"],true);assert_eq!(v["sms"]["hasApiKey"],true);
    for endpoint in ["/api/site","/api/setup","/api/admin"]{let (_,v,_)=t.call("GET",endpoint,Value::Null,&cookie,"","").await;assert!(!v.to_string().contains("private-smtp"));assert!(!v.to_string().contains("private-sms"));}
    let mut cfg=b["config"].clone();cfg["smtp"]["password"]=json!("");cfg["sms"]["apiKey"]=json!("");let update=json!({"config":cfg});
    assert_eq!(t.call("POST","/api/admin/infrastructure",update.clone(),&cookie,"","").await.0,403);
    assert_eq!(t.call("POST","/api/admin/infrastructure",update,&cookie,"",csrf).await.0,200);
    let (_,v,_)=t.call("GET","/api/admin/infrastructure",Value::Null,&cookie,"","").await;assert_eq!(v["smtp"]["hasPassword"],true);
    cfg["smtp"]["enabled"]=json!(false);cfg["sms"]["enabled"]=json!(false);
    assert_eq!(t.call("POST","/api/admin/infrastructure",json!({"config":cfg,"clearSmtpPassword":true,"clearSmsKey":true}),&cookie,"",csrf).await.0,200);
    let (_,v,_)=t.call("GET","/api/admin/infrastructure",Value::Null,&cookie,"","").await;assert_eq!(v["smtp"]["hasPassword"],false);assert_eq!(v["sms"]["hasApiKey"],false);
}

#[tokio::test]
async fn invalid_storage_and_insecure_services_do_not_install(){
    let t=App::new();let original=t.draft().await;let token=original["setupToken"].as_str().unwrap();let mut b=original.clone();b["config"]["temporaryDatabasePath"]=b["config"]["databasePath"].clone();
    assert_eq!(t.call("POST","/api/setup",b,"",token,"").await.0,400);
    let mut b=original.clone();b["config"]["smtp"]["enabled"]=json!(true);assert_eq!(t.call("POST","/api/setup",b,"",token,"").await.0,400);
    let mut b=original.clone();b["config"]["sms"]=json!({"enabled":true,"endpoint":"http://sms.example.com/send","apiKey":"test","sign":"test","templateId":"test"});assert_eq!(t.call("POST","/api/setup",b,"",token,"").await.0,400);
    assert_eq!(t.call("GET","/api/setup",Value::Null,"","","").await.1["installed"],false);
}
