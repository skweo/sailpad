use serde_json::{Value, json};
use std::{
    fs,
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    process::Command,
    sync::{Arc, Mutex},
    thread,
};
use tauri::State;

#[derive(Default)]
struct BridgeState {
    mcp_state: Option<Value>,
    commands: Vec<Value>,
}

fn absolute_local_path(value: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(value);
    if !path.is_absolute() || value.contains('\0') || value.contains('"') {
        return Err("请选择本机磁盘上已存在的文件夹。".into());
    }
    Ok(path)
}

fn default_backup_directory() -> PathBuf {
    let preferred = PathBuf::from(r"D:\Sailpad\Backups");
    if Path::new(r"D:\").is_dir() {
        return preferred;
    }
    let home = std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    let legacy = home.join("Note One").join("Backups");
    if legacy.is_dir() {
        return legacy;
    }
    let previous = home.join("页舟").join("Backups");
    if previous.is_dir() {
        return previous;
    }
    let previous = home.join("PageSail").join("Backups");
    if previous.is_dir() {
        return previous;
    }
    home.join("Sailpad").join("Backups")
}

fn open_folder(path: &Path) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg(path)
            .spawn()
            .map_err(|_| "未能确认文件夹已打开。".to_string())?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("当前桌面端只支持 Windows。".into())
    }
}

fn pick_folder() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        return Ok(rfd::FileDialog::new()
            .set_title("选择 Sailpad 项目工作区")
            .pick_folder()
            .map(|path| path.to_string_lossy().into_owned()));
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("当前桌面端只支持 Windows。".into())
    }
}

fn project_directory(payload: &Value) -> Result<PathBuf, String> {
    let path = absolute_local_path(
        payload
            .get("path")
            .and_then(Value::as_str)
            .ok_or("请选择本机磁盘上已存在的文件夹。")?,
    )?;
    let canonical =
        fs::canonicalize(path).map_err(|_| "找不到这个项目文件夹，请检查路径。".to_string())?;
    if !canonical.is_dir() {
        return Err("请选择本机磁盘上已存在的文件夹。".into());
    }
    Ok(canonical)
}

fn project_note_filename(title: &str, id: &str) -> String {
    let mut slug = title
        .chars()
        .map(|ch| {
            if ch.is_control() || "\\/:*?\"<>|".contains(ch) {
                ' '
            } else {
                ch
            }
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    slug = slug.chars().take(80).collect();
    if slug.is_empty() {
        slug = "无标题笔记".into();
    }
    let compact = id.replace('-', "");
    format!("{}--{}.md", slug, &compact[..compact.len().min(32)])
}

fn read_project_notes(path: &Path) -> Result<Value, String> {
    let mut files = Vec::new();
    for entry in fs::read_dir(path).map_err(|_| "无法读取项目文件夹。".to_string())? {
        let entry = entry.map_err(|_| "无法读取项目文件夹。".to_string())?;
        let file_path = entry.path();
        if !file_path.is_file() || file_path.extension().and_then(|ext| ext.to_str()) != Some("md")
        {
            continue;
        }
        let content = match fs::read_to_string(&file_path) {
            Ok(content) if content.starts_with("<!-- sailpad-note:") => content,
            _ => continue,
        };
        files.push(json!({"name":entry.file_name().to_string_lossy(),"content":content}));
    }
    Ok(json!({"files":files}))
}

fn read_project_note(path: &Path, payload: &Value) -> Result<Value, String> {
    let id = payload
        .get("id")
        .and_then(Value::as_str)
        .ok_or("笔记编号无效。")?;
    let parsed_id = uuid::Uuid::parse_str(id).map_err(|_| "笔记编号无效。")?;
    let suffix = format!("--{}.md", parsed_id.to_string().replace('-', ""));
    for entry in fs::read_dir(path).map_err(|_| "无法读取项目文件夹。".to_string())? {
        let entry = entry.map_err(|_| "无法读取项目文件夹。".to_string())?;
        let candidate = entry.path();
        if candidate.is_file()
            && candidate
                .file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.ends_with(&suffix))
        {
            let content =
                fs::read_to_string(candidate).map_err(|_| "项目笔记文件无法读取。".to_string())?;
            return Ok(json!({"content":content}));
        }
    }
    Ok(json!({"content":Value::Null}))
}

fn write_project_note(path: &Path, payload: &Value) -> Result<Value, String> {
    let id = payload
        .get("id")
        .and_then(Value::as_str)
        .ok_or("笔记编号无效。")?;
    let parsed_id = uuid::Uuid::parse_str(id).map_err(|_| "笔记编号无效。")?;
    let title = payload
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("无标题笔记");
    let content = payload
        .get("content")
        .and_then(Value::as_str)
        .ok_or("笔记内容无效。")?;
    if content.len() > 64 * 1024 * 1024 {
        return Err("笔记文件超过 64 MB，未写入项目文件夹。".into());
    }
    let filename = project_note_filename(title, &parsed_id.to_string());
    let target = path.join(&filename);
    let temporary = path.join(format!(".sailpad-{}.tmp", parsed_id));
    fs::write(&temporary, content)
        .map_err(|_| "笔记文件写入失败，请检查项目文件夹权限。".to_string())?;
    fs::rename(&temporary, &target).map_err(|_| {
        let _ = fs::remove_file(&temporary);
        "笔记文件更新失败，请检查项目文件夹权限。".to_string()
    })?;

    let suffix = format!("--{}.md", parsed_id.to_string().replace('-', ""));
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let candidate = entry.path();
            if candidate != target
                && candidate.is_file()
                && candidate
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.ends_with(&suffix))
            {
                let _ = fs::remove_file(candidate);
            }
        }
    }
    Ok(json!({"name":filename}))
}

fn delete_project_note(path: &Path, payload: &Value) -> Result<Value, String> {
    let id = payload
        .get("id")
        .and_then(Value::as_str)
        .ok_or("笔记编号无效。")?;
    let parsed_id = uuid::Uuid::parse_str(id).map_err(|_| "笔记编号无效。")?;
    let suffix = format!("--{}.md", parsed_id.to_string().replace('-', ""));
    let mut deleted = false;
    for entry in fs::read_dir(path).map_err(|_| "无法读取项目文件夹。".to_string())? {
        let entry = entry.map_err(|_| "无法读取项目文件夹。".to_string())?;
        let candidate = entry.path();
        if candidate.is_file()
            && candidate
                .file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.ends_with(&suffix))
        {
            fs::remove_file(candidate).map_err(|_| "旧项目笔记文件未能移除。".to_string())?;
            deleted = true;
        }
    }
    Ok(json!({"deleted":deleted}))
}

#[tauri::command]
fn local_action(action: String, payload: Value) -> Result<Value, String> {
    match action.as_str() {
        "backup-directory" => Ok(json!({"path":default_backup_directory()})),
        "project-notes-read" => read_project_notes(&project_directory(&payload)?),
        "project-note-read" => read_project_note(&project_directory(&payload)?, &payload),
        "project-note-write" => write_project_note(&project_directory(&payload)?, &payload),
        "project-note-delete" => delete_project_note(&project_directory(&payload)?, &payload),
        "backup" => {
            let notes = payload
                .get("notes")
                .cloned()
                .filter(Value::is_array)
                .ok_or("备份数据格式不正确。")?;
            let directory = payload
                .get("directory")
                .and_then(Value::as_str)
                .map(PathBuf::from)
                .unwrap_or_else(default_backup_directory);
            if !directory.is_absolute() {
                return Err("请选择本机磁盘上已存在的文件夹。".into());
            }
            fs::create_dir_all(&directory)
                .map_err(|_| "没有访问权限，请选择其他文件夹。".to_string())?;
            if !directory.is_dir() {
                return Err("请选择本机磁盘上已存在的文件夹。".into());
            }
            let name = format!(
                "Sailpad-{}-{}.json",
                chrono_like_timestamp(),
                &uuid::Uuid::new_v4().to_string()[..8]
            );
            let target = directory.join(&name);
            let content = serde_json::to_vec(&json!({"format":"note-one/1","notes":notes}))
                .map_err(|_| "备份数据格式不正确。".to_string())?;
            fs::write(target, content).map_err(|_| "备份写入失败，请检查备份目录。".to_string())?;
            Ok(json!({"name":name}))
        }
        "open" => {
            let kind = payload.get("kind").and_then(Value::as_str).unwrap_or("");
            if kind == "pick" {
                return Ok(match pick_folder()? {
                    Some(path) => json!({"ok":true,"path":path}),
                    None => json!({"cancelled":true}),
                });
            }
            let path = if kind == "project" {
                std::env::current_exe()
                    .ok()
                    .and_then(|path| path.parent().map(Path::to_path_buf))
                    .unwrap_or_else(|| PathBuf::from("."))
            } else if kind == "backups" {
                payload
                    .get("directory")
                    .and_then(Value::as_str)
                    .map(PathBuf::from)
                    .unwrap_or_else(default_backup_directory)
            } else {
                absolute_local_path(
                    payload
                        .get("path")
                        .and_then(Value::as_str)
                        .ok_or("请选择本机磁盘上已存在的文件夹。")?,
                )?
            };
            let canonical = fs::canonicalize(&path).map_err(|e| {
                if e.kind() == std::io::ErrorKind::NotFound {
                    "找不到这个文件夹，请检查路径是否正确。".to_string()
                } else {
                    "没有访问权限，请选择其他文件夹。".to_string()
                }
            })?;
            if !canonical.is_dir() {
                return Err("请选择本机磁盘上已存在的文件夹。".into());
            }
            open_folder(&canonical)?;
            Ok(json!({"ok":true,"path":canonical.to_string_lossy()}))
        }
        _ => Err("未知的本地操作。".into()),
    }
}

fn chrono_like_timestamp() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_else(|_| "backup".into())
}

#[tauri::command]
fn apply_mcp_payload(payload: Value, state: &Mutex<BridgeState>) -> Result<Value, String> {
    let mut bridge = state.lock().map_err(|_| "MCP 状态锁定失败。".to_string())?;
    match payload.get("kind").and_then(Value::as_str).unwrap_or("") {
        "state" => {
            bridge.mcp_state = Some(payload);
            Ok(json!({"ok":true}))
        }
        "read" => bridge.mcp_state.clone().ok_or_else(|| "no-state".into()),
        "command" => {
            let id = uuid::Uuid::new_v4().to_string();
            bridge
                .commands
                .push(json!({"id":id,"op":payload.get("op"),"args":payload.get("args")}));
            Ok(json!({"id":id,"queued":true}))
        }
        "poll" => Ok(json!({"commands":std::mem::take(&mut bridge.commands)})),
        _ => Err("未知的 MCP 操作。".into()),
    }
}

#[tauri::command]
fn mcp_bridge(payload: Value, state: State<'_, Arc<Mutex<BridgeState>>>) -> Result<Value, String> {
    apply_mcp_payload(payload, state.inner())
}

fn write_http_json(mut stream: TcpStream, status: &str, value: Value) {
    let body = value.to_string();
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    );
    let _ = stream.write_all(response.as_bytes());
}

fn serve_mcp_http(stream: TcpStream, state: Arc<Mutex<BridgeState>>) {
    let mut stream = stream;
    let mut headers = Vec::new();
    let mut byte = [0u8; 1];
    while headers.len() < 16 * 1024 {
        if stream.read_exact(&mut byte).is_err() {
            return;
        }
        headers.push(byte[0]);
        if headers.ends_with(b"\r\n\r\n") {
            break;
        }
    }
    let header_text = String::from_utf8_lossy(&headers);
    let mut lines = header_text.lines();
    let request = lines.next().unwrap_or("");
    if !request.starts_with("POST /local/mcp ") {
        write_http_json(stream, "404 Not Found", json!({}));
        return;
    }
    let content_length = lines
        .find_map(|line| {
            line.strip_prefix("Content-Length:")
                .or_else(|| line.strip_prefix("content-length:"))
        })
        .and_then(|value| value.trim().parse::<usize>().ok())
        .unwrap_or(0);
    if content_length > 128 * 1024 * 1024 {
        write_http_json(stream, "413 Payload Too Large", json!({}));
        return;
    }
    let mut body = vec![0u8; content_length];
    if content_length > 0 && stream.read_exact(&mut body).is_err() {
        return;
    }
    let input: Value = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => {
            write_http_json(stream, "400 Bad Request", json!({}));
            return;
        }
    };
    match apply_mcp_payload(input, &state) {
        Ok(value) => write_http_json(stream, "200 OK", value),
        Err(error) if error == "no-state" => {
            write_http_json(stream, "404 Not Found", json!({"error":"no-state"}))
        }
        Err(error) => write_http_json(stream, "400 Bad Request", json!({"error":error})),
    }
}

fn start_mcp_http_bridge(state: Arc<Mutex<BridgeState>>) {
    let port = if cfg!(debug_assertions) { 5187 } else { 5186 };
    thread::spawn(move || {
        let listener = match TcpListener::bind(("127.0.0.1", port)) {
            Ok(listener) => listener,
            Err(_) => return,
        };
        for stream in listener.incoming().flatten() {
            let state = state.clone();
            thread::spawn(move || serve_mcp_http(stream, state));
        }
    });
}

pub fn run() {
    let bridge_state = Arc::new(Mutex::new(BridgeState::default()));
    start_mcp_http_bridge(bridge_state.clone());
    tauri::Builder::default()
        .manage(bridge_state)
        .invoke_handler(tauri::generate_handler![local_action, mcp_bridge])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
