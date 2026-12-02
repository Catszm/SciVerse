use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

pub const REGIONS: [&str; 5] = ["village", "forest", "ocean", "city", "stars"];
const REGION_NAMES: [&str; 5] = ["新手村", "森林", "海洋", "城市", "星空"];

#[derive(Clone, Deserialize, Serialize, Debug)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Word {
    pub id: String,
    pub spelling: String,
    pub ipa: String,
    pub part_of_speech: String,
    pub meaning_zh: String,
    pub memory_method: String,
    pub image_alt: String,
    pub image_path: String,
    pub association_note_zh: String,
    pub example_en: String,
    pub example_zh: String,
    pub context_prompt: String,
    pub context_zh: String,
    pub grade: i64,
    pub region: String,
    pub level: i64,
    pub version: String,
    pub book: String,
    pub unit_key: String,
    pub unit_title: String,
    pub tags: Vec<String>,
    pub source_url: String,
    pub checked_note: String,
}
impl Word {
    pub fn level_id(&self) -> String {
        format!("g{}-{}-{}", self.grade, self.region, self.level)
    }
}
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WordPack {
    pub schema_version: i64,
    pub words: Vec<Word>,
}

pub fn validate_pack(pack: &WordPack) -> Result<(), String> {
    if pack.schema_version != 1 || pack.words.is_empty() || pack.words.len() > 5000 {
        return Err("词库版本必须为 1，词条数量须在 1 至 5000 之间".into());
    }
    let mut ids = HashSet::new();
    for w in &pack.words {
        let bad = |reason: &str| format!("词条 {}：{}", w.id, reason);
        if w.id.is_empty()
            || w.id.len() > 64
            || !w
                .id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            || !ids.insert(&w.id)
        {
            return Err(bad("ID 必须唯一且仅含英文字母、数字、连字符或下划线"));
        }
        if !(7..=9).contains(&w.grade)
            || !REGIONS.contains(&w.region.as_str())
            || !(1..=2).contains(&w.level)
        {
            return Err(bad("年级、区域或区域内关卡无效"));
        }
        if !["scene", "compound", "story"].contains(&w.memory_method.as_str()) {
            return Err(bad("记忆方法无效"));
        }
        if w.spelling.is_empty()
            || w.spelling.len() > 60
            || w.spelling.trim() != w.spelling
            || !w
                .spelling
                .bytes()
                .all(|b| b.is_ascii_alphabetic() || b" -'".contains(&b))
        {
            return Err(bad("英文词形无效"));
        }
        if !w.ipa.starts_with('/')
            || !w.ipa.ends_with('/')
            || !w.context_prompt.contains("____")
            || w.context_prompt.matches("____").count() != 1
        {
            return Err(bad("音标须以 / 包围，语境题须包含一个 ____ 空格"));
        }
        let fields = [
            &w.meaning_zh,
            &w.part_of_speech,
            &w.image_alt,
            &w.association_note_zh,
            &w.example_en,
            &w.example_zh,
            &w.context_zh,
            &w.version,
            &w.book,
            &w.unit_key,
            &w.unit_title,
            &w.checked_note,
        ];
        if fields
            .iter()
            .any(|s| s.trim().is_empty() || s.chars().count() > 1000)
        {
            return Err(bad("必填教学字段缺失或过长"));
        }
        if w.tags.is_empty()
            || w.tags.len() > 10
            || w.tags
                .iter()
                .any(|s| s.is_empty() || s.chars().count() > 30)
        {
            return Err(bad("主题标签须为 1 至 10 项，每项最多 30 字"));
        }
        if !w.source_url.starts_with("https://") || w.source_url.len() > 500 {
            return Err(bad("核对来源须为 HTTPS 地址"));
        }
        if !w.image_path.starts_with("/images/words/")
            || !w.image_path.ends_with(".svg")
            || w.image_path.contains("..")
            || !w
                .image_path
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"/-_.".contains(&b))
        {
            return Err(bad("插图须为 /images/words/ 下的本地 SVG 路径"));
        }
        // A single blank uses this word, never an inflected form that would make grading ambiguous.
        if w.context_prompt
            .to_lowercase()
            .contains(&w.spelling.to_lowercase())
        {
            return Err(bad("语境题不能直接包含目标答案"));
        }
    }
    Ok(())
}

pub fn ensure_levels(db: &Connection) -> rusqlite::Result<()> {
    for grade in 7..=9 {
        for (i, region) in REGIONS.iter().enumerate() {
            for slot in 1..=2 {
                db.execute("INSERT OR IGNORE INTO english_levels(id,grade,region,position,title_zh) VALUES(?1,?2,?3,?4,?5)",params![format!("g{grade}-{region}-{slot}"),grade,region,i as i64*2+slot,format!("{} · {}",REGION_NAMES[i],if slot==1{"初探"}else{"进阶"})])?;
            }
        }
    }
    Ok(())
}

// Caller owns the transaction. Startup only fills missing rows; explicit admin import updates content.
pub fn import_pack(
    db: &Connection,
    pack: &WordPack,
    overwrite: bool,
) -> Result<usize, Box<dyn std::error::Error>> {
    validate_pack(pack)?;
    ensure_levels(db)?;
    for w in &pack.words {
        let existing:Option<(i64,String)>=db.query_row("SELECT w.grade,l.level_id FROM words w JOIN english_level_words l ON l.word_id=w.id WHERE w.id=?1",[&w.id],|r|Ok((r.get(0)?,r.get(1)?))).optional()?;
        if let Some((grade, level)) = &existing {
            if *grade != w.grade || level != &w.level_id() {
                return Err(format!(
                    "词条 {} 已有学习记录关联，不可移动年级或关卡；请使用新 ID",
                    w.id
                )
                .into());
            }
            if !overwrite {
                continue;
            }
        }
        db.execute("INSERT INTO words(id,spelling,ipa,meaning_zh,part_of_speech,example_en,example_zh,image_path,association_note_zh,grade,unit_key,checked) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,1) ON CONFLICT(id) DO UPDATE SET spelling=excluded.spelling,ipa=excluded.ipa,meaning_zh=excluded.meaning_zh,part_of_speech=excluded.part_of_speech,example_en=excluded.example_en,example_zh=excluded.example_zh,image_path=excluded.image_path,association_note_zh=excluded.association_note_zh,unit_key=excluded.unit_key,checked=1",params![w.id,w.spelling,w.ipa,w.meaning_zh,w.part_of_speech,w.example_en,w.example_zh,w.image_path,w.association_note_zh,w.grade,w.unit_key])?;
        db.execute("INSERT INTO english_word_details(word_id,memory_method,image_alt,version_label,book_label,unit_title,context_prompt,context_zh,source_url,checked_note) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT(word_id) DO UPDATE SET memory_method=excluded.memory_method,image_alt=excluded.image_alt,version_label=excluded.version_label,book_label=excluded.book_label,unit_title=excluded.unit_title,context_prompt=excluded.context_prompt,context_zh=excluded.context_zh,source_url=excluded.source_url,checked_note=excluded.checked_note",params![w.id,w.memory_method,w.image_alt,w.version,w.book,w.unit_title,w.context_prompt,w.context_zh,w.source_url,w.checked_note])?;
        db.execute("DELETE FROM english_word_tags WHERE word_id=?1", [&w.id])?;
        for tag in &w.tags {
            db.execute(
                "INSERT OR IGNORE INTO english_word_tags(word_id,tag) VALUES(?1,?2)",
                params![w.id, tag],
            )?;
        }
        db.execute(
            "INSERT OR IGNORE INTO english_level_words(level_id,word_id) VALUES(?1,?2)",
            params![w.level_id(), w.id],
        )?;
    }
    // An added word makes the level incomplete until its own challenge is passed.
    db.execute("UPDATE english_level_progress AS p SET best_stars=COALESCE((SELECT MIN(COALESCE(s.best_stars,0)) FROM english_level_words l LEFT JOIN english_word_stars s ON s.level_id=l.level_id AND s.word_id=l.word_id AND s.user_id=p.user_id WHERE l.level_id=p.level_id),0)",[])?;
    Ok(pack.words.len())
}

pub fn load_words(db: &Connection) -> rusqlite::Result<Vec<Word>> {
    let mut stmt=db.prepare("SELECT w.id,w.spelling,w.ipa,w.part_of_speech,w.meaning_zh,d.memory_method,d.image_alt,w.image_path,w.association_note_zh,w.example_en,w.example_zh,d.context_prompt,d.context_zh,w.grade,l.region,((l.position-1)%2)+1,d.version_label,d.book_label,w.unit_key,d.unit_title,d.source_url,d.checked_note FROM words w JOIN english_word_details d ON d.word_id=w.id JOIN english_level_words lw ON lw.word_id=w.id JOIN english_levels l ON l.id=lw.level_id ORDER BY w.grade,l.position,w.id")?;
    let mut words = stmt
        .query_map([], |r| {
            Ok(Word {
                id: r.get(0)?,
                spelling: r.get(1)?,
                ipa: r.get(2)?,
                part_of_speech: r.get(3)?,
                meaning_zh: r.get(4)?,
                memory_method: r.get(5)?,
                image_alt: r.get(6)?,
                image_path: r.get(7)?,
                association_note_zh: r.get(8)?,
                example_en: r.get(9)?,
                example_zh: r.get(10)?,
                context_prompt: r.get(11)?,
                context_zh: r.get(12)?,
                grade: r.get(13)?,
                region: r.get(14)?,
                level: r.get(15)?,
                version: r.get(16)?,
                book: r.get(17)?,
                unit_key: r.get(18)?,
                unit_title: r.get(19)?,
                source_url: r.get(20)?,
                checked_note: r.get(21)?,
                tags: vec![],
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for w in &mut words {
        let mut s =
            db.prepare("SELECT tag FROM english_word_tags WHERE word_id=?1 ORDER BY tag")?;
        w.tags = s
            .query_map([&w.id], |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
    }
    Ok(words)
}
