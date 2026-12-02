use std::path::PathBuf;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = std::env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("data/sciverse.db"));
    sciverse_server::db::init_db(&path)?;
    println!("数据库已初始化：{}", path.display());
    Ok(())
}
