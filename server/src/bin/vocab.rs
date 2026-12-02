use sciverse_server::{
    db,
    english_content::{self, WordPack},
    textbooks::{self, TextbookPack},
};
use std::{env, fs, path::PathBuf};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.len() != 2 || !["validate", "import", "export", "validate-textbook", "import-textbook", "export-textbook"].contains(&args[0].as_str()) {
        eprintln!("用法：vocab validate|import|export|validate-textbook|import-textbook|export-textbook <词库.json>；数据库通过 SCIVERSE_DATABASE_PATH 指定");
        std::process::exit(2);
    }
    let operation = &args[0];
    let file = PathBuf::from(&args[1]);
    if operation.ends_with("-textbook") {
        return textbook_operation(operation, &file);
    }
    if operation == "validate" || operation == "import" {
        let text = fs::read_to_string(&file)?;
        let pack: WordPack = serde_json::from_str(text.trim_start_matches('\u{feff}'))?;
        english_content::validate_pack(&pack)?;
        for word in &pack.words {
            let image = PathBuf::from("public").join(word.image_path.trim_start_matches('/'));
            if !image.is_file() {
                return Err(format!("{} 缺少插图：{}", word.id, image.display()).into());
            }
        }
        if operation == "validate" {
            println!(
                "校验通过：{} 个词条；请同时人工复核词义、例句及构词关系",
                pack.words.len()
            );
            return Ok(());
        }
        let path = env::var("SCIVERSE_DATABASE_PATH").unwrap_or_else(|_| "data/sciverse.db".into());
        db::init_db(PathBuf::from(&path).as_path())?;
        let mut connection = db::open_db(PathBuf::from(path).as_path())?;
        let tx = connection.transaction()?;
        let count = english_content::import_pack(&tx, &pack, true)?;
        tx.commit()?;
        println!("导入完成：{count} 个词条；用户学习记录已保留");
    } else {
        let path = env::var("SCIVERSE_DATABASE_PATH").unwrap_or_else(|_| "data/sciverse.db".into());
        db::init_db(PathBuf::from(&path).as_path())?;
        let connection = db::open_db(PathBuf::from(path).as_path())?;
        if file.exists() {
            return Err("导出目标已存在，请选择新文件名，避免覆盖维护文件".into());
        }
        if let Some(parent) = file.parent().filter(|p| !p.as_os_str().is_empty()) {
            fs::create_dir_all(parent)?;
        }
        let pack = WordPack {
            schema_version: 1,
            words: english_content::load_words(&connection)?,
        };
        fs::write(&file, serde_json::to_string_pretty(&pack)?)?;
        println!("导出完成：{} 个词条", pack.words.len());
    }
    Ok(())
}

fn textbook_operation(operation: &str, file: &std::path::Path) -> Result<(), Box<dyn std::error::Error>> {
    if operation != "export-textbook" {
        let text = fs::read_to_string(file)?;
        let pack: TextbookPack = serde_json::from_str(text.trim_start_matches('\u{feff}'))?;
        textbooks::validate(&pack)?;
        let count: usize = pack.books.iter().map(|b| b.entries.len()).sum();
        if operation == "validate-textbook" {
            println!("结构校验通过：{} 册，{count} 个词目；仍需人工校对照片与版权页", pack.books.len());
            return Ok(());
        }
        let path = PathBuf::from(env::var("SCIVERSE_DATABASE_PATH").unwrap_or_else(|_| "data/sciverse.db".into()));
        db::init_db(&path)?;
        let mut connection = db::open_db(&path)?;
        let tx = connection.transaction()?;
        textbooks::import_pack(&tx, &pack, true)?;
        tx.commit()?;
        println!("教材词表导入完成：{count} 个词目；学习记录已保留");
    } else {
        let path = PathBuf::from(env::var("SCIVERSE_DATABASE_PATH").unwrap_or_else(|_| "data/sciverse.db".into()));
        db::init_db(&path)?;
        let connection = db::open_db(&path)?;
        let pack = TextbookPack { schema_version: 1, books: textbooks::load(&connection)? };
        if let Some(parent) = file.parent().filter(|p| !p.as_os_str().is_empty()) { fs::create_dir_all(parent)?; }
        use std::io::Write;
        let mut output = fs::OpenOptions::new().write(true).create_new(true).open(file)?;
        output.write_all(serde_json::to_string_pretty(&pack)?.as_bytes())?;
        println!("教材词表导出完成：{} 册", pack.books.len());
    }
    Ok(())
}
