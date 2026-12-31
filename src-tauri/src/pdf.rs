use super::*;
use sha2::{Digest, Sha256};
use tauri::ipc::{InvokeBody, Request, Response};

const MAX: usize = 128 * 1024 * 1024;

fn pdf_path(root: &Path, hash: &str, create: bool) -> Result<PathBuf, String> {
    if hash.len() != 64 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("PDF 标识无效".into());
    }
    let dir = root.join("Sailpad-PDF");
    if create {
        fs::create_dir_all(&dir).map_err(|_| "无法创建项目资料目录")?;
    }
    let dir = dir.canonicalize().map_err(|_| "找不到项目资料目录")?;
    if dir.parent() != Some(root) {
        return Err("请选择项目内的资料目录".into());
    }
    let file = dir.join(format!("{hash}.pdf"));
    if file.is_symlink() {
        return Err("不支持链接文件".into());
    }
    Ok(file)
}

fn digest(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn store(root: &Path, bytes: &[u8]) -> Result<String, String> {
    if bytes.len() > MAX || !bytes.starts_with(b"%PDF-") {
        return Err("请选择 128 MB 以内的 PDF".into());
    }
    let hash = digest(bytes);
    let file = pdf_path(root, &hash, true)?;
    if !file.exists() {
        let temp = file.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
        let mut output = fs::File::create_new(&temp).map_err(|_| "无法写入 PDF")?;
        let saved = output.write_all(bytes).and_then(|_| output.sync_all());
        drop(output);
        // Publish only complete files, never replace an existing document.
        let result = saved.and_then(|_| fs::rename(&temp, &file));
        if result.is_err() {
            let _ = fs::remove_file(temp);
            if !file.exists() {
                return Err("无法保存 PDF，请检查可用空间和目录权限".into());
            }
        } else {
            return Ok(hash);
        }
    }
    load(root, &hash)?;
    Ok(hash)
}

fn load(root: &Path, hash: &str) -> Result<Vec<u8>, String> {
    let file = pdf_path(root, hash, false)?;
    let mut data = Vec::new();
    fs::File::open(file)
        .and_then(|f| f.take(MAX as u64 + 1).read_to_end(&mut data))
        .map_err(|_| "未找到 PDF，请重新导入原文件")?;
    if data.len() > MAX || !data.starts_with(b"%PDF-") || digest(&data) != hash {
        return Err("PDF 内容已改变，请还原原文件".into());
    }
    Ok(data)
}

#[tauri::command]
pub async fn put_pdf(request: Request<'_>) -> Result<String, String> {
    let encoded = request
        .headers()
        .get("x-project")
        .and_then(|v| v.to_str().ok())
        .ok_or("请选择项目")?;
    let path = percent_encoding::percent_decode_str(encoded)
        .decode_utf8()
        .map_err(|_| "项目路径无效")?;
    let root = project_directory(&json!({"path":path}))?;
    match request.body() {
        InvokeBody::Raw(bytes) => store(&root, bytes),
        _ => Err("PDF 数据无效".into()),
    }
}

#[tauri::command]
pub async fn get_pdf(path: String, hash: String) -> Result<Response, String> {
    load(&project_directory(&json!({"path":path}))?, &hash).map(Response::new)
}

#[tauri::command]
pub async fn remove_pdf(path: String, hash: String) -> Result<bool, String> {
    let root = project_directory(&json!({"path":path}))?;
    let directory = root.join("Sailpad-PDF");
    if !directory.exists() {
        return Ok(false);
    }
    let file = pdf_path(&root, &hash, false)?;
    match fs::remove_file(file) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(_) => Err("PDF 文件未能移除，请检查项目文件夹权限".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pdf_round_trip() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&root).unwrap();
        let root = root.canonicalize().unwrap();
        assert!(store(&root, b"text").is_err());
        assert!(load(&root, "../file").is_err());
        let hash = store(&root, b"%PDF-test").unwrap();
        assert_eq!(hash, store(&root, b"%PDF-test").unwrap());
        assert_eq!(load(&root, &hash).unwrap(), b"%PDF-test");
        fs::write(pdf_path(&root, &hash, false).unwrap(), b"%PDF-new").unwrap();
        assert!(load(&root, &hash).is_err());
        assert!(store(&root, b"%PDF-test").is_err());
        fs::remove_dir_all(root).unwrap();
    }
}
