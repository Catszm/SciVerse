use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Entry {
    pub id: String,
    pub unit: i64,
    pub spelling: String,
    pub ipa: Option<String>,
    pub part_of_speech: String,
    pub meaning_zh: String,
    pub text_page: i64,
    pub source_page: i64,
    pub printed_bold: bool,
    pub kind: String,
    pub form_note: String,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Unit {
    pub number: i64,
    pub title: String,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Book {
    pub id: String,
    pub publisher: String,
    pub series: String,
    pub grade: i64,
    pub term: String,
    pub title: String,
    pub identity_status: String,
    pub isbn: Option<String>,
    pub source_description: String,
    pub transcription_note: String,
    pub source_pages: Vec<i64>,
    pub units: Vec<Unit>,
    pub entries: Vec<Entry>,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TextbookPack {
    pub schema_version: i64,
    pub books: Vec<Book>,
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 80
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
}
pub fn validate(pack: &TextbookPack) -> Result<(), String> {
    if pack.schema_version != 1 || pack.books.is_empty() || pack.books.len() > 20 {
        return Err("教材包版本须为 1，册数须在 1 至 20 之间".into());
    }
    let mut book_ids = HashSet::new();
    let mut entry_ids = HashSet::new();
    for book in &pack.books {
        if !valid_id(&book.id)
            || !book_ids.insert(&book.id)
            || !(7..=9).contains(&book.grade)
            || !["upper", "lower"].contains(&book.term.as_str())
            || !["pending_copyright_page", "user_confirmed_book", "confirmed"]
                .contains(&book.identity_status.as_str())
            || (book.identity_status == "confirmed"
                && book.isbn.as_ref().is_none_or(|s| s.trim().is_empty()))
            || [
                &book.title,
                &book.publisher,
                &book.series,
                &book.source_description,
                &book.transcription_note,
            ]
            .iter()
            .any(|s| s.trim().is_empty() || s.chars().count() > 2000)
            || book.entries.is_empty()
            || book.entries.len() > 3000
            || book.units.is_empty()
            || book.units.len() > 30
            || book.source_pages.is_empty()
            || book.source_pages.iter().any(|p| *p <= 0)
        {
            return Err(format!("教材 {} 的身份、来源或数量无效", book.id));
        }
        let mut unit_ids = HashSet::new();
        for unit in &book.units {
            if unit.number <= 0 || !unit_ids.insert(unit.number) || unit.title.trim().is_empty() {
                return Err(format!("教材 {} 的单元无效或重复", book.id));
            }
        }
        let mut headwords = HashSet::new();
        for entry in &book.entries {
            if !valid_id(&entry.id)
                || !entry_ids.insert(&entry.id)
                || !unit_ids.contains(&entry.unit)
                || entry.spelling.trim().is_empty()
                || entry.spelling.chars().count() > 160
                || entry.meaning_zh.trim().is_empty()
                || entry.meaning_zh.chars().count() > 1000
                || entry.form_note.chars().count() > 1000
                || entry.part_of_speech.len() > 100
                || entry
                    .ipa
                    .as_ref()
                    .is_some_and(|s| s.trim().is_empty() || s.chars().count() > 300)
                || entry.text_page <= 0
                || !book.source_pages.contains(&entry.source_page)
                || !["vocabulary", "proper"].contains(&entry.kind.as_str())
                || !headwords.insert((entry.unit, &entry.spelling))
            {
                return Err(format!("词目 {} 缺少字段、重复或页码无效", entry.id));
            }
        }
    }
    Ok(())
}

// Caller owns the transaction. Seeding only inserts a missing book; explicit CLI import updates it.
pub fn import_pack(
    connection: &Connection,
    pack: &TextbookPack,
    overwrite: bool,
) -> Result<(), Box<dyn std::error::Error>> {
    validate(pack)?;
    for book in &pack.books {
        let exists: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM english_textbooks WHERE id=?1)",
            [&book.id],
            |r| r.get(0),
        )?;
        if exists && !overwrite {
            continue;
        }
        let mut metadata = book.clone();
        metadata.entries.clear();
        connection.execute("INSERT INTO english_textbooks(id,metadata_json) VALUES(?1,?2) ON CONFLICT(id) DO UPDATE SET metadata_json=excluded.metadata_json", params![book.id, serde_json::to_string(&metadata)?])?;
        if exists {
            connection.execute(
                "DELETE FROM english_textbook_entries WHERE book_id=?1",
                [&book.id],
            )?;
        }
        for (i, entry) in book.entries.iter().enumerate() {
            connection.execute("INSERT INTO english_textbook_entries(id,book_id,unit_no,sort_order,entry_json) VALUES(?1,?2,?3,?4,?5)", params![entry.id, book.id, entry.unit, i as i64, serde_json::to_string(entry)?])?;
        }
    }
    Ok(())
}
pub fn load(connection: &Connection) -> Result<Vec<Book>, Box<dyn std::error::Error>> {
    let mut query =
        connection.prepare("SELECT id,metadata_json FROM english_textbooks ORDER BY id")?;
    let rows = query.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut books = Vec::new();
    for row in rows {
        let (id, metadata) = row?;
        let mut book: Book = serde_json::from_str(&metadata)?;
        let mut entries = connection.prepare(
            "SELECT entry_json FROM english_textbook_entries WHERE book_id=?1 ORDER BY sort_order",
        )?;
        for entry in entries.query_map([id], |r| r.get::<_, String>(0))? {
            book.entries.push(serde_json::from_str(&entry?)?);
        }
        books.push(book);
    }
    Ok(books)
}
pub(crate) async fn catalog(
    axum::extract::State(state): axum::extract::State<crate::AppState>,
) -> Result<axum::Json<Vec<Book>>, crate::ApiError> {
    crate::with_db(&state, |connection| {
        Ok(axum::Json(load(&connection).map_err(crate::internal)?))
    })
    .await
}
