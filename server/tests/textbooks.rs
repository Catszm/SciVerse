use axum::{body::Body, http::Request};
use http_body_util::BodyExt;
use sciverse_server::{db, textbooks::{self, TextbookPack}, AppState};
use tower::ServiceExt;

fn seed() -> TextbookPack { serde_json::from_str(include_str!("../data/pep-2024-g8-upper.json")).unwrap() }

#[test]
fn photographed_roster_preserves_units_forms_pages_and_homographs() {
    let pack = seed();
    textbooks::validate(&pack).unwrap();
    let b = &pack.books[0];
    assert_eq!(b.identity_status, "user_confirmed_book");
    assert!(b.isbn.is_none());
    assert_eq!(b.entries.len(), 555);
    assert_eq!(b.entries.iter().filter(|e| e.kind == "vocabulary").count(), 521);
    assert_eq!(b.entries.iter().filter(|e| e.kind == "proper").count(), 34);
    assert_eq!(b.units.iter().map(|u| b.entries.iter().filter(|e| e.unit == u.number).count()).collect::<Vec<_>>(), [77,62,75,70,68,60,73,70]);
    assert_eq!(b.source_pages, (111..=122).collect::<Vec<_>>());
    assert_eq!(b.entries.first().unwrap().spelling, "ancient");
    assert_eq!(b.entries.last().unwrap().spelling, "Jones");
    let mm: Vec<_> = b.entries.iter().filter(|e| e.spelling == "mm").collect();
    assert_eq!(mm.len(), 2);
    assert_eq!(mm[0].unit, 2); assert!(mm[0].meaning_zh.contains("同意"));
    assert_eq!(mm[1].unit, 3); assert_eq!(mm[1].meaning_zh, "毫米");
    let wife = b.entries.iter().find(|e| e.spelling == "wife").unwrap();
    assert_eq!(wife.source_page, 118); assert_eq!(wife.text_page, 49); assert!(wife.form_note.contains("wives"));
    assert!(b.entries.iter().find(|e| e.spelling == "transport").unwrap().form_note.contains("动词"));
    assert_eq!(b.entries.iter().find(|e| e.spelling == "take place").unwrap().ipa, None);
    assert!(!b.entries.iter().any(|e| e.spelling == "boiling water" || e.spelling == "stress" || e.spelling == "drawer"));
}

#[test]
fn textbook_migration_and_transactional_import_preserve_existing_data_and_edits() {
    let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("book.db");
    db::init_db(&path).unwrap();
    let mut c = db::open_db(&path).unwrap();
    // Existing private data and original practice cards survive a book-only update.
    c.execute("INSERT INTO users(username,email,password_hash,grade) VALUES('existing','existing@example.com','fixture',8)", []).unwrap();
    let original_cards: i64 = c.query_row("SELECT count(*) FROM words", [], |r| r.get(0)).unwrap();
    let mut pack = seed(); pack.books[0].entries[0].meaning_zh = "人工校对后的释义".into();
    let tx = c.transaction().unwrap(); textbooks::import_pack(&tx, &pack, true).unwrap(); tx.commit().unwrap();
    db::init_db(&path).unwrap();
    assert_eq!(textbooks::load(&c).unwrap()[0].entries[0].meaning_zh, "人工校对后的释义");
    assert_eq!(c.query_row("SELECT count(*) FROM users WHERE username='existing'", [], |r| r.get::<_, i64>(0)).unwrap(), 1);
    assert_eq!(c.query_row("SELECT count(*) FROM words", [], |r| r.get::<_, i64>(0)).unwrap(), original_cards);
    assert_eq!(c.query_row("SELECT count(*) FROM english_textbook_entries", [], |r| r.get::<_, i64>(0)).unwrap(), 555);
    let mut invalid = seed(); invalid.books[0].entries[0].source_page = 999;
    { let tx = c.transaction().unwrap(); assert!(textbooks::import_pack(&tx, &invalid, true).is_err()); }
    assert_eq!(textbooks::load(&c).unwrap()[0].entries[0].meaning_zh, "人工校对后的释义");
    let mut invalid = seed(); invalid.books[0].identity_status = "confirmed".into(); assert!(textbooks::validate(&invalid).is_err());
    // Valid metadata with an entry ID owned by another book fails in SQL and rolls back the entire import.
    let mut second = seed(); second.books[0].id = "second-book".into();
    { let tx = c.transaction().unwrap(); assert!(textbooks::import_pack(&tx, &second, true).is_err()); }
    assert_eq!(textbooks::load(&c).unwrap().len(), 1);
}

#[tokio::test]
async fn textbook_api_is_public_and_never_exposes_private_data() {
    let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("api.db"); db::init_db(&path).unwrap();
    let app = sciverse_server::app(AppState { db_path: path });
    let response = app.oneshot(Request::builder().uri("/api/english/textbooks").body(Body::empty()).unwrap()).await.unwrap();
    assert_eq!(response.status(), 200);
    let body = response.into_body().collect().await.unwrap().to_bytes();
    let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(json[0]["entries"].as_array().unwrap().len(), 555);
    assert!(json[0].get("email").is_none());
    assert!(json[0].get("userId").is_none());
}
