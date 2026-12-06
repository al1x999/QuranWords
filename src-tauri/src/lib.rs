use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::Manager;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct QuranWord {
    pub id: usize,
    pub serial: usize,
    pub word: String,
    pub pronunciation: String,
    pub meaning: String,
    pub root: String,
    pub category_code: String,
    pub frequency: usize,
    pub frequency_bn: String,
    #[serde(rename = "type")]
    pub word_type: String,
    pub theme: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct StorageInfo {
    pub storage_path: String,
    pub words_count: usize,
    pub progress_exists: bool,
}

// 1. Bulletproof Data Persistence:
// Checks C:\AL1_Quranic_Vocubelry_Data first. Fallbacks to ./AL1_Quranic_Vocubelry_Data beside exe if C: is unavailable.
pub fn get_storage_dir() -> PathBuf {
    let c_drive = Path::new("C:\\");
    let target_dir = if c_drive.exists() {
        PathBuf::from("C:\\AL1_Quranic_Vocubelry_Data")
    } else {
        if let Ok(exe_path) = std::env::current_exe() {
            if let Some(parent) = exe_path.parent() {
                parent.join("AL1_Quranic_Vocubelry_Data")
            } else {
                PathBuf::from("./AL1_Quranic_Vocubelry_Data")
            }
        } else {
            PathBuf::from("./AL1_Quranic_Vocubelry_Data")
        }
    };

    if !target_dir.exists() {
        let _ = fs::create_dir_all(&target_dir);
    }
    target_dir
}

fn parse_bengali_number(text: &str) -> usize {
    let mut num_str = String::new();
    for ch in text.chars() {
        match ch {
            '০' => num_str.push('0'),
            '১' => num_str.push('1'),
            '২' => num_str.push('2'),
            '৩' => num_str.push('3'),
            '৪' => num_str.push('4'),
            '৫' => num_str.push('5'),
            '৬' => num_str.push('6'),
            '৭' => num_str.push('7'),
            '৮' => num_str.push('8'),
            '৯' => num_str.push('9'),
            c if c.is_ascii_digit() => num_str.push(c),
            _ => {}
        }
    }
    num_str.parse::<usize>().unwrap_or(0)
}

fn categorize_word(word: &str, meaning: &str, word_type: &str) -> String {
    let m = meaning.to_lowercase();
    let w = word;

    // Faith & worship (বিশ্বাস ও ইবাদত)
    if m.contains("আল্লাহ") || m.contains("রব্ব") || m.contains("ইলাহ") || m.contains("ঈমান")
        || m.contains("বিশ্বাস") || m.contains("নামাজ") || m.contains("সালাত") || m.contains("যাকাত")
        || m.contains("রোজা") || m.contains("সিয়াম") || m.contains("হজ") || m.contains("জান্নাত")
        || m.contains("জাহান্নাম") || m.contains("শাস্তি") || m.contains("রহমত") || m.contains("দয়া")
        || m.contains("ক্ষমা") || m.contains("পাপ") || m.contains("গুণাহ") || m.contains("তাওবা")
        || m.contains("ফেরেশতা") || m.contains("কিতাব") || m.contains("রসূল") || m.contains("নবী")
        || m.contains("হক") || m.contains("সত্") || m.contains("সন্দেহ") || m.contains("আখিরাত")
        || m.contains("কিয়ামত") || m.contains("হিসাব") || m.contains("আযাব") || m.contains("দান")
        || m.contains("ইবাদত") || m.contains("সাজদাহ")
        || w.contains("اللّه") || w.contains("رب") || w.contains("اله") || w.contains("امن")
        || w.contains("صلا") || w.contains("زكو") || w.contains("جنة") || w.contains("نار")
        || w.contains("ملك") || w.contains("رسول") || w.contains("نبى") || w.contains("حق")
        || w.contains("كفر") || w.contains("عذاب") || w.contains("يوم")
    {
        return "বিশ্বাস ও ইবাদত".to_string();
    }

    // Creation & Nature (সৃষ্টি ও প্রকৃতি)
    if m.contains("আসমান") || m.contains("আকাশ") || m.contains("যমীন") || m.contains("পৃথিবী")
        || m.contains("মাটি") || m.contains("পাহাড়") || m.contains("পর্বত") || m.contains("নদী")
        || m.contains("সাগর") || m.contains("সমুদ্র") || m.contains("পানি") || m.contains("সূর্য")
        || m.contains("চাঁদ") || m.contains("চন্দ্র") || m.contains("তারকা") || m.contains("নক্ষত্র")
        || m.contains("গাছ") || m.contains("ফল") || m.contains("বাতাস") || m.contains("বৃষ্টি")
        || m.contains("মেঘ") || m.contains("দিন") || m.contains("রাত") || m.contains("অন্ধকার")
        || m.contains("আলো") || m.contains("নূর") || m.contains("প্রাণী") || m.contains("জীব")
        || w.contains("سما") || w.contains("ارض") || w.contains("شمس") || w.contains("قمر")
        || w.contains("نور") || w.contains("ماء") || w.contains("بحر") || w.contains("جبل")
        || w.contains("ليل") || w.contains("نهار") || w.contains("شجر")
    {
        return "সৃষ্টি ও প্রকৃতি".to_string();
    }

    // People & Relations (মানুষ ও সম্পর্ক)
    if m.contains("মানুষ") || m.contains("মানব") || m.contains("পিতা") || m.contains("বাবা")
        || m.contains("মাতা") || m.contains("মা") || m.contains("সন্তান") || m.contains("ছেলে")
        || m.contains("মেয়ে") || m.contains("পুত্র") || m.contains("কন্যা") || m.contains("ভাই")
        || m.contains("বোন") || m.contains("স্ত্রী") || m.contains("স্বামী") || m.contains("পরিবার")
        || m.contains("গোত্র") || m.contains("জাতি") || m.contains("কাফের") || m.contains("মুমিন")
        || m.contains("মুশরিক") || m.contains("মুনাফিক") || m.contains("বন্ধু") || m.contains("শত্রু")
        || m.contains("নফস") || m.contains("অন্তর") || m.contains("চোখ") || m.contains("হাত")
        || m.contains("মুখ") || m.contains("কান")
        || w.contains("انسان") || w.contains("بشر") || w.contains("اب") || w.contains("ام")
        || w.contains("ابن") || w.contains("اخ") || w.contains("زوج") || w.contains("قوم")
        || w.contains("اهل") || w.contains("مؤمن") || w.contains("كافر") || w.contains("عدو")
        || w.contains("نفس") || w.contains("قلব") || w.contains("يد") || w.contains("عين")
    {
        return "মানুষ ও সম্পর্ক".to_string();
    }

    // Particles & Pronouns (অব্যয় ও সর্বনাম)
    if word_type == "non-verb" && (
        m.contains("থেকে") || m.contains("মধ্যে") || m.contains("উপর") || m.contains("সাথে")
        || m.contains("জন্য") || m.contains("যদি") || m.contains("না") || m.contains("এবং")
        || m.contains("বরং") || m.contains("অথবা") || m.contains("সুতরাং") || m.contains("যে")
        || m.contains("সে") || m.contains("তিনি") || m.contains("তারা") || m.contains("আমরা")
        || m.contains("তুমি") || m.contains("তোমরা") || m.contains("আমি") || m.contains("এটা")
        || m.contains("ওটা") || m.contains("কে") || m.contains("কী") || m.contains("কোথায়")
        || m.contains("কখন") || m.contains("কেন") || m.contains("ইহা") || m.contains("উহা")
        || w.contains("من") || w.contains("فى") || w.contains("الى") || w.contains("على")
        || w.contains("ان") || w.contains("ما") || w.contains("لا") || w.contains("هو")
        || w.contains("هم") || w.contains("انت") || w.contains("انتم") || w.contains("انا")
        || w.contains("نحن") || w.contains("هذا") || w.contains("هذه") || w.contains("ذلك")
        || w.contains("الذى") || w.contains("التى") || w.contains("كل") || w.contains("حتى")
        || w.contains("بل") || w.contains("ثم") || w.contains("او")
    ) {
        return "অব্যয় ও সর্বনাম".to_string();
    }

    // Daily actions / Verbs (দৈনন্দিন কাজ)
    if word_type == "verb"
        || m.contains("বলা") || m.contains("করা") || m.contains("যাওয়া") || m.contains("আসা")
        || m.contains("খাওয়া") || m.contains("পান") || m.contains("দেখা") || m.contains("শোনা")
        || m.contains("জানা") || m.contains("বোঝা") || m.contains("বসা") || m.contains("দাঁড়ানো")
        || m.contains("চলা") || m.contains("নেওয়া") || m.contains("দেওয়া") || m.contains("লিখা")
        || m.contains("পড়া") || m.contains("খোঁজা") || m.contains("ডাকা") || m.contains("বসবাস")
        || m.contains("কাউকে") || m.contains("পাঠানো") || m.contains("ফির")
    {
        return "দৈনন্দিন কাজ".to_string();
    }

    "অন্যান্য".to_string()
}

// Power-outage-safe atomic write with verification and rolling backups
fn atomic_save_file(target_path: &Path, content: &str, is_progress: bool) -> Result<(), String> {
    // 1. Verify JSON validity
    let _: serde_json::Value = serde_json::from_str(content)
        .map_err(|e| format!("JSON validation failed before saving: {}", e))?;

    let tmp_path = target_path.with_extension("tmp");
    fs::write(&tmp_path, content).map_err(|e| format!("Failed to write temporary file: {}", e))?;

    // 2. Rolling backups for user_progress.json
    if is_progress {
        let parent = target_path.parent().unwrap_or_else(|| Path::new("."));
        let b1 = parent.join("backup_1.json");
        let b2 = parent.join("backup_2.json");

        if b1.exists() {
            let _ = fs::copy(&b1, &b2);
        }
        if target_path.exists() {
            let _ = fs::copy(target_path, &b1);
        }
    }

    // 3. Atomic rename
    fs::rename(&tmp_path, target_path)
        .map_err(|e| format!("Failed to atomically replace file: {}", e))?;

    Ok(())
}

mod api {
    use super::*;

    #[tauri::command]
    pub fn init_storage() -> Result<StorageInfo, String> {
        let dir = get_storage_dir();
        let words_path = dir.join("words_db.json");
        let progress_path = dir.join("user_progress.json");

        // 1. Ensure words_db exists
        if !words_path.exists() {
            let starter_json = include_str!("../words_db.json");
            let _ = atomic_save_file(&words_path, starter_json, false);
        }

        // 2. Ensure default progress exists if missing
        let progress_exists = progress_path.exists();
        if !progress_exists {
            let default_progress = serde_json::json!({
                "daily_target": 10,
                "learned_today": [],
                "daily_history": {},
                "memorized_ids": [],
                "review_ids": [],
                "quiz_stats": {
                    "total_quizzes": 0,
                    "total_correct": 0,
                    "total_wrong": 0
                },
                "last_active_date": chrono::Local::now().format("%Y-%m-%d").to_string(),
                "streak_days": 1
            });
            let _ = atomic_save_file(&progress_path, &default_progress.to_string(), true);
        }

        let words_count = if words_path.exists() {
            if let Ok(content) = fs::read_to_string(&words_path) {
                let list: Result<Vec<QuranWord>, _> = serde_json::from_str(&content);
                list.map(|v| v.len()).unwrap_or(0)
            } else {
                0
            }
        } else {
            0
        };

        Ok(StorageInfo {
            storage_path: dir.to_string_lossy().to_string(),
            words_count,
            progress_exists,
        })
    }

    #[tauri::command]
    pub fn load_words_db() -> Result<Vec<QuranWord>, String> {
        let dir = get_storage_dir();
        let words_path = dir.join("words_db.json");

        let content = if words_path.exists() {
            fs::read_to_string(&words_path).map_err(|e| format!("Could not read words_db: {}", e))?
        } else {
            include_str!("../words_db.json").to_string()
        };

        let words: Vec<QuranWord> = serde_json::from_str(&content)
            .map_err(|e| format!("Failed to parse words_db JSON: {}", e))?;

        Ok(words)
    }

    #[tauri::command]
    pub fn save_user_progress(data: String) -> Result<bool, String> {
        let dir = get_storage_dir();
        let progress_path = dir.join("user_progress.json");
        atomic_save_file(&progress_path, &data, true)?;
        Ok(true)
    }

    #[tauri::command]
    pub fn load_user_progress() -> Result<String, String> {
        let dir = get_storage_dir();
        let progress_path = dir.join("user_progress.json");
        let b1 = dir.join("backup_1.json");
        let b2 = dir.join("backup_2.json");

        // Try primary
        if progress_path.exists() {
            if let Ok(content) = fs::read_to_string(&progress_path) {
                if serde_json::from_str::<serde_json::Value>(&content).is_ok() {
                    return Ok(content);
                }
            }
        }

        // Fallback to backup_1
        if b1.exists() {
            if let Ok(content) = fs::read_to_string(&b1) {
                if serde_json::from_str::<serde_json::Value>(&content).is_ok() {
                    let _ = fs::copy(&b1, &progress_path);
                    return Ok(content);
                }
            }
        }

        // Fallback to backup_2
        if b2.exists() {
            if let Ok(content) = fs::read_to_string(&b2) {
                if serde_json::from_str::<serde_json::Value>(&content).is_ok() {
                    let _ = fs::copy(&b2, &progress_path);
                    return Ok(content);
                }
            }
        }

        // Default if completely absent
        let default_val = serde_json::json!({
            "daily_target": 10,
            "learned_today": [],
            "memorized_ids": [],
            "review_ids": [],
            "quiz_stats": {
                "total_quizzes": 0,
                "total_correct": 0,
                "total_wrong": 0
            },
            "last_active_date": chrono::Local::now().format("%Y-%m-%d").to_string(),
            "streak_days": 1
        }).to_string();

        Ok(default_val)
    }

    #[tauri::command]
    pub fn fetch_qarabic_words() -> Result<Vec<QuranWord>, String> {
        let url = "https://qarabic.net/quranic-word/";
        let client = reqwest::blocking::Client::builder()
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
            .timeout(std::time::Duration::from_secs(30))
            .build()
            .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

        let resp = client.get(url)
            .send()
            .map_err(|e| format!("HTTP request to qarabic.net failed: {}", e))?;

        let html_body = resp.text()
            .map_err(|e| format!("Failed to read response body: {}", e))?;

        let document = scraper::Html::parse_document(&html_body);
        let table_selector = scraper::Selector::parse("table.jet-dynamic-table").unwrap();
        let tr_selector = scraper::Selector::parse("tr").unwrap();
        let td_selector = scraper::Selector::parse("td").unwrap();

        let tables: Vec<_> = document.select(&table_selector).collect();
        if tables.is_empty() {
            return Err("No dynamic tables found on qarabic.net page".to_string());
        }

        let mut words: Vec<QuranWord> = Vec::new();
        let mut global_id = 1;

        // Table 0: Verbs (#verbs)
        if let Some(verb_table) = tables.get(0) {
            for row in verb_table.select(&tr_selector).skip(1) {
                let cells: Vec<String> = row.select(&td_selector)
                    .map(|td| td.text().collect::<Vec<_>>().join(" ").trim().to_string())
                    .collect();

                if cells.len() >= 7 {
                    let serial = cells[0].parse::<usize>().unwrap_or(global_id);
                    let word = cells[1].clone();
                    let pronunciation = cells[2].clone();
                    let meaning = cells[3].clone();
                    let root = cells[4].clone();
                    let category_code = cells[5].clone();
                    let frequency_bn = cells[6].clone();
                    let frequency = parse_bengali_number(&frequency_bn);
                    let theme = categorize_word(&word, &meaning, "verb");

                    words.push(QuranWord {
                        id: global_id,
                        serial,
                        word,
                        pronunciation,
                        meaning,
                        root,
                        category_code,
                        frequency,
                        frequency_bn,
                        word_type: "verb".to_string(),
                        theme,
                    });
                    global_id += 1;
                }
            }
        }

        // Table 1: Non-Verbs (#non-verbs)
        if let Some(non_verb_table) = tables.get(1) {
            for row in non_verb_table.select(&tr_selector).skip(1) {
                let cells: Vec<String> = row.select(&td_selector)
                    .map(|td| td.text().collect::<Vec<_>>().join(" ").trim().to_string())
                    .collect();

                if cells.len() >= 5 {
                    let serial = cells[0].parse::<usize>().unwrap_or(global_id);
                    let word = cells[1].clone();
                    let pronunciation = cells[2].clone();
                    let meaning = cells[3].clone();
                    let root = String::new();
                    let category_code = String::new();
                    let frequency_bn = cells[4].clone();
                    let frequency = parse_bengali_number(&frequency_bn);
                    let theme = categorize_word(&word, &meaning, "non-verb");

                    words.push(QuranWord {
                        id: global_id,
                        serial,
                        word,
                        pronunciation,
                        meaning,
                        root,
                        category_code,
                        frequency,
                        frequency_bn,
                        word_type: "non-verb".to_string(),
                        theme,
                    });
                    global_id += 1;
                }
            }
        }

        if words.is_empty() {
            return Err("No words could be extracted from qarabic.net".to_string());
        }

        // Save newly scraped database atomically to storage directory
        let dir = get_storage_dir();
        let words_path = dir.join("words_db.json");
        let json_data = serde_json::to_string_pretty(&words)
            .map_err(|e| format!("Failed to serialize scraped words: {}", e))?;
        atomic_save_file(&words_path, &json_data, false)?;

        Ok(words)
    }

    #[tauri::command]
    pub fn export_user_data() -> Result<String, String> {
        let dir = get_storage_dir();
        let progress = load_user_progress()?;
        let words = load_words_db()?;

        let export_payload = serde_json::json!({
            "app": "AL1 Quranic Vocubelry",
            "exported_at": chrono::Local::now().to_rfc3339(),
            "storage_path": dir.to_string_lossy().to_string(),
            "progress": serde_json::from_str::<serde_json::Value>(&progress).unwrap_or(serde_json::Value::Null),
            "total_words_count": words.len()
        });

        serde_json::to_string_pretty(&export_payload)
            .map_err(|e| format!("Serialization error: {}", e))
    }

    #[tauri::command]
    pub fn import_user_data(payload: String) -> Result<bool, String> {
        let parsed: serde_json::Value = serde_json::from_str(&payload)
            .map_err(|e| format!("Invalid JSON file: {}", e))?;

        if let Some(progress_val) = parsed.get("progress") {
            save_user_progress(progress_val.to_string())?;
            Ok(true)
        } else {
            save_user_progress(payload)?;
            Ok(true)
        }
    }

    #[tauri::command]
    pub fn open_data_folder() -> Result<bool, String> {
        let dir = get_storage_dir();
        let dir_str = dir.to_string_lossy().to_string();

        #[cfg(target_os = "windows")]
        {
            Command::new("explorer")
                .arg(&dir_str)
                .spawn()
                .map_err(|e| format!("Failed to open folder: {}", e))?;
        }

        Ok(true)
    }

    #[tauri::command]
    pub fn save_amal_data(data: String) -> Result<bool, String> {
        let dir = get_storage_dir();
        let amal_path = dir.join("amal_reminders_data.json");
        atomic_save_file(&amal_path, &data, false)?;
        Ok(true)
    }

    #[tauri::command]
    pub fn load_amal_data() -> Result<String, String> {
        let dir = get_storage_dir();
        let amal_path = dir.join("amal_reminders_data.json");
        if amal_path.exists() {
            if let Ok(content) = fs::read_to_string(&amal_path) {
                if serde_json::from_str::<serde_json::Value>(&content).is_ok() {
                    return Ok(content);
                }
            }
        }
        Ok(String::new())
    }

    #[tauri::command]
    pub fn read_audio_base64(path: String) -> Result<String, String> {
        let bytes = fs::read(&path).map_err(|e| format!("Failed to read audio file: {}", e))?;
        let ext = Path::new(&path)
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("mp3")
            .to_lowercase();
        let mime = match ext.as_str() {
            "wav" => "audio/wav",
            "ogg" => "audio/ogg",
            "m4a" => "audio/mp4",
            _ => "audio/mpeg",
        };
        const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
        for chunk in bytes.chunks(3) {
            let b0 = chunk[0] as u32;
            let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
            let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
            let n = (b0 << 16) | (b1 << 8) | b2;
            out.push(TABLE[((n >> 18) & 63) as usize] as char);
            out.push(TABLE[((n >> 12) & 63) as usize] as char);
            out.push(if chunk.len() > 1 { TABLE[((n >> 6) & 63) as usize] as char } else { '=' });
            out.push(if chunk.len() > 2 { TABLE[(n & 63) as usize] as char } else { '=' });
        }
        Ok(format!("data:{};base64,{}", mime, out))
    }

    #[tauri::command]
    pub fn focus_main_window(app: tauri::AppHandle) -> Result<bool, String> {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
        Ok(true)
    }
}

pub fn run() {
    tauri::Builder::default()
        .setup(|_app| {
            let _ = api::init_storage();
            Ok(())
        })
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            api::init_storage,
            api::load_words_db,
            api::save_user_progress,
            api::load_user_progress,
            api::fetch_qarabic_words,
            api::export_user_data,
            api::import_user_data,
            api::open_data_folder,
            api::save_amal_data,
            api::load_amal_data,
            api::read_audio_base64,
            api::focus_main_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
