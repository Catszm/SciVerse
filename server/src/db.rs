use rusqlite::Connection;
use std::{path::Path, time::Duration};

pub fn open_db(path: &Path) -> Result<Connection, rusqlite::Error> {
    let connection = Connection::open(path)?;
    connection.busy_timeout(Duration::from_secs(5))?;
    connection.pragma_update(None, "foreign_keys", "ON")?;
    Ok(connection)
}

pub fn init_db(path: &Path) -> Result<(), Box<dyn std::error::Error>> {
    if let Some(parent) = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        std::fs::create_dir_all(parent)?;
    }
    let mut connection = open_db(path)?;
    connection.execute_batch("CREATE TABLE IF NOT EXISTS installation_config(id INTEGER PRIMARY KEY CHECK(id=1), content TEXT NOT NULL); CREATE TABLE IF NOT EXISTS installation_token(id INTEGER PRIMARY KEY CHECK(id=1), token TEXT NOT NULL)")?;
    connection.execute("INSERT OR IGNORE INTO installation_token(id,token) VALUES(1,?1)", [crate::random_token()])?;
    connection.execute_batch(include_str!("../migrations/001_init.sql"))?;
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY)",
    )?;
    let transaction = connection.transaction()?;
    let applied: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version=2)",
        [],
        |r| r.get(0),
    )?;
    if !applied {
        transaction.execute_batch(include_str!("../migrations/002_english.sql"))?;
        transaction.execute("INSERT INTO schema_migrations(version) VALUES(2)", [])?;
    }
    let textbook_applied: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version=3)",
        [],
        |r| r.get(0),
    )?;
    if !textbook_applied {
        transaction.execute_batch(include_str!("../migrations/003_textbooks.sql"))?;
        transaction.execute("INSERT INTO schema_migrations(version) VALUES(3)", [])?;
    }
    let science_applied: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version=4)",
        [],
        |r| r.get(0),
    )?;
    if !science_applied {
        transaction.execute_batch(include_str!("../migrations/004_science.sql"))?;
        transaction.execute("INSERT INTO schema_migrations(version) VALUES(4)", [])?;
    }
    transaction.execute_batch(include_str!("../migrations/006_platform.sql"))?;
    crate::platform::seed(&transaction)?;
    crate::worksheets::seed(&transaction)?;
    crate::science::seed(&transaction)?;
    let workspaces_applied: bool = transaction.query_row(
        "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version=5)",
        [],
        |r| r.get(0),
    )?;
    if !workspaces_applied {
        transaction.execute_batch(include_str!("../migrations/005_lab_workspaces.sql"))?;
        transaction.execute("INSERT INTO schema_migrations(version) VALUES(5)", [])?;
    }
    let textbooks = serde_json::from_str(include_str!("../data/pep-2024-g8-upper.json"))?;
    crate::textbooks::import_pack(&transaction, &textbooks, false)?;
    let pack = serde_json::from_str(include_str!("../data/english-sample.json"))?;
    crate::english_content::import_pack(&transaction, &pack, false)?;
    transaction.commit()?;
    Ok(())
}
