use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::oneshot;

const EVENT_TASK_UPDATED: &str = "studio://task-updated";
const EVENT_TASK_LOG: &str = "studio://task-log";
const EVENT_RUNTIME_RESOURCE_STATE: &str = "studio://runtime-resource-state";

const MAX_LOCAL_CPU_RUNNING: usize = 2;
const MAX_HAL_RUNNING: usize = 1;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "PascalCase")]
pub enum TaskStatus {
    Queued,
    Running,
    Succeeded,
    Failed,
    Canceled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskCommandDto {
    pub command_id: String,
    pub label: String,
    pub description: String,
    pub resource: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskDto {
    pub task_id: u64,
    pub command_id: String,
    pub label: String,
    pub resource: String,
    pub status: TaskStatus,
    pub exit_code: Option<i32>,
    pub started_at_ms: Option<u64>,
    pub finished_at_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaskLogDto {
    pub task_id: u64,
    pub ts_ms: u64,
    pub stream: String,
    pub line: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeResourceDto {
    pub name: String,
    pub status: String,
    pub detail: String,
    pub queue_depth: usize,
    pub online: bool,
}

#[derive(Debug, Clone)]
struct TaskCommandSpec {
    command_id: &'static str,
    label: &'static str,
    description: &'static str,
    resource: &'static str,
    program: &'static str,
    args: &'static [&'static str],
}

#[derive(Debug, Clone)]
struct TaskRecord {
    task_id: u64,
    command_id: String,
    label: String,
    resource: String,
    status: TaskStatus,
    exit_code: Option<i32>,
    started_at_ms: Option<u64>,
    finished_at_ms: Option<u64>,
    program: String,
    args: Vec<String>,
}

struct TaskManagerInner {
    db_path: PathBuf,
    workspace_dir: PathBuf,
    next_task_id: AtomicU64,
    queue: Mutex<VecDeque<TaskRecord>>,
    cancelers: Mutex<HashMap<u64, oneshot::Sender<()>>>,
    running_local_cpu: Mutex<usize>,
    running_hal: Mutex<usize>,
}

#[derive(Clone)]
pub struct TaskManager {
    inner: Arc<TaskManagerInner>,
}

impl TaskManager {
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let app_data_dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("app data dir: {e}"))?;
        fs::create_dir_all(&app_data_dir).map_err(|e| format!("create app data dir: {e}"))?;
        let workspace_dir = std::env::var("SPTORCH_STUDIO_WORKSPACE")
            .map(PathBuf::from)
            .unwrap_or_else(|_| {
                PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                    .parent()
                    .map(PathBuf::from)
                    .unwrap_or_else(|| PathBuf::from("."))
            });
        let manager = Self {
            inner: Arc::new(TaskManagerInner {
                db_path: app_data_dir.join("tasks.sqlite"),
                workspace_dir,
                next_task_id: AtomicU64::new(1),
                queue: Mutex::new(VecDeque::new()),
                cancelers: Mutex::new(HashMap::new()),
                running_local_cpu: Mutex::new(0),
                running_hal: Mutex::new(0),
            }),
        };
        manager.init_db()?;
        Ok(manager)
    }

    fn init_db(&self) -> Result<(), String> {
        let conn = self.open_conn()?;
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS tasks (
                task_id INTEGER PRIMARY KEY,
                command_id TEXT NOT NULL,
                label TEXT NOT NULL,
                resource TEXT NOT NULL,
                status TEXT NOT NULL,
                exit_code INTEGER,
                started_at_ms INTEGER,
                finished_at_ms INTEGER
            );
            CREATE TABLE IF NOT EXISTS task_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id INTEGER NOT NULL,
                ts_ms INTEGER NOT NULL,
                stream TEXT NOT NULL,
                line TEXT NOT NULL
            );
            "#,
        )
        .map_err(|e| format!("init db: {e}"))?;
        Ok(())
    }

    fn open_conn(&self) -> Result<Connection, String> {
        Connection::open(&self.inner.db_path).map_err(|e| format!("open db: {e}"))
    }

    pub fn available_commands(&self) -> Vec<TaskCommandDto> {
        task_command_specs()
            .into_iter()
            .map(|spec| TaskCommandDto {
                command_id: spec.command_id.to_string(),
                label: spec.label.to_string(),
                description: spec.description.to_string(),
                resource: spec.resource.to_string(),
            })
            .collect()
    }

    pub fn runtime_resources(&self) -> Vec<RuntimeResourceDto> {
        let local_running = *self.inner.running_local_cpu.lock().expect("local lock");
        let hal_running = *self.inner.running_hal.lock().expect("hal lock");
        vec![
            RuntimeResourceDto {
                name: "Local CPU Runtime".to_string(),
                status: if local_running > 0 { "live" } else { "idle" }.to_string(),
                detail: "本地白名单任务运行通道".to_string(),
                queue_depth: local_running,
                online: true,
            },
            RuntimeResourceDto {
                name: "SPTorch HAL Backend".to_string(),
                status: if hal_running > 0 { "live" } else { "idle" }.to_string(),
                detail: "HAL probe / environment inspection".to_string(),
                queue_depth: hal_running,
                online: true,
            },
            RuntimeResourceDto {
                name: "Remote Runtime Agent".to_string(),
                status: "planned".to_string(),
                detail: "远程 agent 仅预留显示".to_string(),
                queue_depth: 0,
                online: false,
            },
            RuntimeResourceDto {
                name: "Cloud GPU Runtime".to_string(),
                status: "planned".to_string(),
                detail: "云 GPU 调度一期不接".to_string(),
                queue_depth: 0,
                online: false,
            },
        ]
    }

    pub fn list_tasks(&self) -> Result<Vec<TaskDto>, String> {
        let conn = self.open_conn()?;
        let mut stmt = conn
            .prepare(
                r#"
                SELECT task_id, command_id, label, resource, status, exit_code, started_at_ms, finished_at_ms
                FROM tasks
                ORDER BY task_id DESC
                "#,
            )
            .map_err(|e| format!("prepare list tasks: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok(TaskDto {
                    task_id: row.get(0)?,
                    command_id: row.get(1)?,
                    label: row.get(2)?,
                    resource: row.get(3)?,
                    status: parse_status(row.get::<_, String>(4)?),
                    exit_code: row.get(5)?,
                    started_at_ms: row.get(6)?,
                    finished_at_ms: row.get(7)?,
                })
            })
            .map_err(|e| format!("query tasks: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("collect tasks: {e}"))
    }

    pub fn list_task_logs(&self, task_id: u64) -> Result<Vec<TaskLogDto>, String> {
        let conn = self.open_conn()?;
        let mut stmt = conn
            .prepare(
                r#"
                SELECT task_id, ts_ms, stream, line
                FROM task_logs
                WHERE task_id = ?
                ORDER BY id ASC
                "#,
            )
            .map_err(|e| format!("prepare list logs: {e}"))?;
        let rows = stmt
            .query_map(params![task_id], |row| {
                Ok(TaskLogDto {
                    task_id: row.get(0)?,
                    ts_ms: row.get(1)?,
                    stream: row.get(2)?,
                    line: row.get(3)?,
                })
            })
            .map_err(|e| format!("query logs: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("collect logs: {e}"))
    }

    pub fn enqueue_task(&self, command_id: &str, app: AppHandle) -> Result<TaskDto, String> {
        let spec = task_command_specs()
            .into_iter()
            .find(|s| s.command_id == command_id)
            .ok_or_else(|| format!("unknown command_id: {command_id}"))?;
        let task_id = self.inner.next_task_id.fetch_add(1, Ordering::SeqCst);
        let record = TaskRecord {
            task_id,
            command_id: spec.command_id.to_string(),
            label: spec.label.to_string(),
            resource: spec.resource.to_string(),
            status: TaskStatus::Queued,
            exit_code: None,
            started_at_ms: None,
            finished_at_ms: None,
            program: spec.program.to_string(),
            args: spec.args.iter().map(|s| s.to_string()).collect(),
        };
        self.insert_task(&record)?;
        self.emit_task_updated(&app, &record)?;
        self.schedule(record.clone(), app)?;
        Ok(self.record_to_dto(&record))
    }

    fn schedule(&self, record: TaskRecord, app: AppHandle) -> Result<(), String> {
        if self.can_start_now(&record.resource)? {
            self.start_record(record, app);
        } else {
            self.inner.queue.lock().expect("queue lock").push_back(record);
        }
        Ok(())
    }

    fn can_start_now(&self, resource: &str) -> Result<bool, String> {
        let allowed = match resource {
            "Local CPU Runtime" => *self.inner.running_local_cpu.lock().expect("local lock") < MAX_LOCAL_CPU_RUNNING,
            "SPTorch HAL Backend" => *self.inner.running_hal.lock().expect("hal lock") < MAX_HAL_RUNNING,
            _ => false,
        };
        Ok(allowed)
    }

    fn reserve_resource(&self, resource: &str) {
        match resource {
            "Local CPU Runtime" => {
                let mut guard = self.inner.running_local_cpu.lock().expect("local lock");
                *guard += 1;
            }
            "SPTorch HAL Backend" => {
                let mut guard = self.inner.running_hal.lock().expect("hal lock");
                *guard += 1;
            }
            _ => {}
        }
    }

    fn release_resource(&self, resource: &str) {
        match resource {
            "Local CPU Runtime" => {
                let mut guard = self.inner.running_local_cpu.lock().expect("local lock");
                *guard = guard.saturating_sub(1);
            }
            "SPTorch HAL Backend" => {
                let mut guard = self.inner.running_hal.lock().expect("hal lock");
                *guard = guard.saturating_sub(1);
            }
            _ => {}
        }
    }

    fn start_record(&self, mut record: TaskRecord, app: AppHandle) {
        let manager = self.clone();
        manager.reserve_resource(&record.resource);
        record.status = TaskStatus::Running;
        record.started_at_ms = Some(now_ms());
        let _ = manager.update_task(&record);
        let _ = manager.emit_task_updated(&app, &record);
        manager.emit_runtime_resource_state(&app);
        let (cancel_tx, cancel_rx) = oneshot::channel();
        manager
            .inner
            .cancelers
            .lock()
            .expect("cancelers lock")
            .insert(record.task_id, cancel_tx);

        tokio::spawn(async move {
            let result = manager.run_command(record.clone(), app.clone(), cancel_rx).await;
            manager
                .inner
                .cancelers
                .lock()
                .expect("cancelers lock")
                .remove(&record.task_id);
            match result {
                Ok(ProcessOutcome::Exit(exit_code)) => {
                    let mut done = record.clone();
                    done.status = if exit_code == 0 {
                        TaskStatus::Succeeded
                    } else {
                        TaskStatus::Failed
                    };
                    done.exit_code = Some(exit_code);
                    done.finished_at_ms = Some(now_ms());
                    let _ = manager.update_task(&done);
                    let _ = manager.emit_task_updated(&app, &done);
                    manager.release_resource(&done.resource);
                    manager.emit_runtime_resource_state(&app);
                    manager.drain_queue(app.clone());
                }
                Ok(ProcessOutcome::Canceled) => {
                    let mut done = record.clone();
                    done.status = TaskStatus::Canceled;
                    done.exit_code = Some(-1);
                    done.finished_at_ms = Some(now_ms());
                    let _ = manager.update_task(&done);
                    let _ = manager.emit_task_updated(&app, &done);
                    manager.release_resource(&done.resource);
                    manager.emit_runtime_resource_state(&app);
                    manager.drain_queue(app.clone());
                }
                Err(err) => {
                    let _ = manager.append_log(record.task_id, "stderr", &err);
                    let mut done = record.clone();
                    done.status = TaskStatus::Failed;
                    done.exit_code = Some(1);
                    done.finished_at_ms = Some(now_ms());
                    let _ = manager.update_task(&done);
                    let _ = manager.emit_task_updated(&app, &done);
                    manager.release_resource(&done.resource);
                    manager.emit_runtime_resource_state(&app);
                    manager.drain_queue(app.clone());
                }
            }
        });
    }

    async fn run_command(
        &self,
        record: TaskRecord,
        app: AppHandle,
        cancel_rx: oneshot::Receiver<()>,
    ) -> Result<ProcessOutcome, String> {
        let mut command = Command::new(&record.program);
        command.args(&record.args);
        command.stdout(Stdio::piped());
        command.stderr(Stdio::piped());
        command.stdin(Stdio::null());
        command.current_dir(&self.inner.workspace_dir);

        let mut child = command.spawn().map_err(|e| format!("spawn command: {e}"))?;
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        if let Some(stdout) = stdout {
            self.pipe_stream(record.task_id, "stdout", stdout, app.clone());
        }
        if let Some(stderr) = stderr {
            self.pipe_stream(record.task_id, "stderr", stderr, app.clone());
        }

        tokio::select! {
            status = child.wait() => {
                let status = status.map_err(|e| format!("wait command: {e}"))?;
                Ok(ProcessOutcome::Exit(status.code().unwrap_or(1)))
            }
            _ = cancel_rx => {
                child.start_kill().map_err(|e| format!("cancel command: {e}"))?;
                let _ = child.wait().await;
                Ok(ProcessOutcome::Canceled)
            }
        }
    }

    fn pipe_stream(&self, task_id: u64, stream: &'static str, reader: impl tokio::io::AsyncRead + Unpin + Send + 'static, app: AppHandle) {
        let manager = self.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(reader).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let log = TaskLogDto {
                    task_id,
                    ts_ms: now_ms(),
                    stream: stream.to_string(),
                    line: line.clone(),
                };
                let _ = manager.append_log_struct(&log);
                let _ = app.emit(EVENT_TASK_LOG, &log);
            }
        });
    }

    fn drain_queue(&self, app: AppHandle) {
        let mut pending = self.inner.queue.lock().expect("queue lock");
        if let Some(idx) = pending
            .iter()
            .position(|record| self.can_start_now(&record.resource).unwrap_or(false))
        {
            if let Some(record) = pending.remove(idx) {
                drop(pending);
                self.start_record(record, app);
            }
        }
    }

    pub fn cancel_task(&self, task_id: u64) -> Result<TaskDto, String> {
        let mut task = self.get_task_record(task_id)?;
        if matches!(task.status, TaskStatus::Succeeded | TaskStatus::Failed | TaskStatus::Canceled) {
            return Ok(self.record_to_dto(&task));
        }
        if let Some(cancel) = self.inner.cancelers.lock().expect("cancelers lock").remove(&task_id) {
            let _ = cancel.send(());
        }
        task.status = TaskStatus::Canceled;
        task.finished_at_ms = Some(now_ms());
        task.exit_code = Some(-1);
        self.update_task(&task)?;
        Ok(self.record_to_dto(&task))
    }

    fn get_task_record(&self, task_id: u64) -> Result<TaskRecord, String> {
        let conn = self.open_conn()?;
        let mut stmt = conn
            .prepare(
                r#"
                SELECT task_id, command_id, label, resource, status, exit_code, started_at_ms, finished_at_ms
                FROM tasks
                WHERE task_id = ?
                "#,
            )
            .map_err(|e| format!("prepare get task: {e}"))?;
        stmt
            .query_row(params![task_id], |row| {
                Ok(TaskRecord {
                    task_id: row.get(0)?,
                    command_id: row.get(1)?,
                    label: row.get(2)?,
                    resource: row.get(3)?,
                    status: parse_status(row.get::<_, String>(4)?),
                    exit_code: row.get(5)?,
                    started_at_ms: row.get(6)?,
                    finished_at_ms: row.get(7)?,
                    program: String::new(),
                    args: Vec::new(),
                })
            })
            .optional()
            .map_err(|e| format!("query task: {e}"))?
            .ok_or_else(|| format!("task not found: {task_id}"))
    }

    fn insert_task(&self, task: &TaskRecord) -> Result<(), String> {
        let conn = self.open_conn()?;
        conn.execute(
            r#"
            INSERT INTO tasks (task_id, command_id, label, resource, status, exit_code, started_at_ms, finished_at_ms)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            "#,
            params![
                task.task_id,
                task.command_id,
                task.label,
                task.resource,
                status_as_str(&task.status),
                task.exit_code,
                task.started_at_ms,
                task.finished_at_ms
            ],
        )
        .map_err(|e| format!("insert task: {e}"))?;
        Ok(())
    }

    fn update_task(&self, task: &TaskRecord) -> Result<(), String> {
        let conn = self.open_conn()?;
        conn.execute(
            r#"
            UPDATE tasks
            SET status = ?, exit_code = ?, started_at_ms = ?, finished_at_ms = ?
            WHERE task_id = ?
            "#,
            params![
                status_as_str(&task.status),
                task.exit_code,
                task.started_at_ms,
                task.finished_at_ms,
                task.task_id
            ],
        )
        .map_err(|e| format!("update task: {e}"))?;
        Ok(())
    }

    fn append_log(&self, task_id: u64, stream: &str, line: &str) -> Result<(), String> {
        let log = TaskLogDto {
            task_id,
            ts_ms: now_ms(),
            stream: stream.to_string(),
            line: line.to_string(),
        };
        self.append_log_struct(&log)
    }

    fn append_log_struct(&self, log: &TaskLogDto) -> Result<(), String> {
        let conn = self.open_conn()?;
        conn.execute(
            r#"
            INSERT INTO task_logs (task_id, ts_ms, stream, line)
            VALUES (?, ?, ?, ?)
            "#,
            params![log.task_id, log.ts_ms, log.stream, log.line],
        )
        .map_err(|e| format!("append log: {e}"))?;
        Ok(())
    }

    fn emit_task_updated(&self, app: &AppHandle, task: &TaskRecord) -> Result<(), String> {
        app.emit(EVENT_TASK_UPDATED, self.record_to_dto(task))
            .map_err(|e| format!("emit task updated: {e}"))
    }

    pub fn emit_runtime_resource_state(&self, app: &AppHandle) {
        let _ = app.emit(EVENT_RUNTIME_RESOURCE_STATE, self.runtime_resources());
    }

    fn record_to_dto(&self, task: &TaskRecord) -> TaskDto {
        TaskDto {
            task_id: task.task_id,
            command_id: task.command_id.clone(),
            label: task.label.clone(),
            resource: task.resource.clone(),
            status: task.status.clone(),
            exit_code: task.exit_code,
            started_at_ms: task.started_at_ms,
            finished_at_ms: task.finished_at_ms,
        }
    }
}

fn task_command_specs() -> Vec<TaskCommandSpec> {
    vec![
        TaskCommandSpec {
            command_id: "npm_test",
            label: "npm run test",
            description: "Run frontend Vitest suite",
            resource: "Local CPU Runtime",
            program: "npm",
            args: &["run", "test"],
        },
        TaskCommandSpec {
            command_id: "npm_build",
            label: "npm run build",
            description: "Build frontend bundle",
            resource: "Local CPU Runtime",
            program: "npm",
            args: &["run", "build"],
        },
        TaskCommandSpec {
            command_id: "cargo_check",
            label: "cargo check",
            description: "Check src-tauri crate",
            resource: "Local CPU Runtime",
            program: "cargo",
            args: &["check", "--manifest-path", "src-tauri/Cargo.toml"],
        },
        TaskCommandSpec {
            command_id: "cargo_test",
            label: "cargo test",
            description: "Run Rust unit tests",
            resource: "Local CPU Runtime",
            program: "cargo",
            args: &["test", "--manifest-path", "src-tauri/Cargo.toml"],
        },
        TaskCommandSpec {
            command_id: "gpu_probe",
            label: "nvidia-smi",
            description: "Probe local GPU runtime availability",
            resource: "SPTorch HAL Backend",
            program: "nvidia-smi",
            args: &[],
        },
    ]
}

pub fn status_as_str(status: &TaskStatus) -> &'static str {
    match status {
        TaskStatus::Queued => "Queued",
        TaskStatus::Running => "Running",
        TaskStatus::Succeeded => "Succeeded",
        TaskStatus::Failed => "Failed",
        TaskStatus::Canceled => "Canceled",
    }
}

pub fn parse_status(status: String) -> TaskStatus {
    match status.as_str() {
        "Queued" => TaskStatus::Queued,
        "Running" => TaskStatus::Running,
        "Succeeded" => TaskStatus::Succeeded,
        "Failed" => TaskStatus::Failed,
        "Canceled" => TaskStatus::Canceled,
        _ => TaskStatus::Failed,
    }
}

enum ProcessOutcome {
    Exit(i32),
    Canceled,
}

#[tauri::command]
pub async fn list_task_commands(state: tauri::State<'_, crate::engine_bridge::AppState>) -> Result<Vec<TaskCommandDto>, String> {
    Ok(state.tasks.available_commands())
}

#[tauri::command]
pub async fn list_tasks(state: tauri::State<'_, crate::engine_bridge::AppState>) -> Result<Vec<TaskDto>, String> {
    state.tasks.list_tasks()
}

#[tauri::command]
pub async fn get_task_logs(
    task_id: u64,
    state: tauri::State<'_, crate::engine_bridge::AppState>,
) -> Result<Vec<TaskLogDto>, String> {
    state.tasks.list_task_logs(task_id)
}

#[tauri::command]
pub async fn get_runtime_resources(
    state: tauri::State<'_, crate::engine_bridge::AppState>,
) -> Result<Vec<RuntimeResourceDto>, String> {
    Ok(state.tasks.runtime_resources())
}

#[tauri::command]
pub async fn start_task(
    command_id: String,
    app: AppHandle,
    state: tauri::State<'_, crate::engine_bridge::AppState>,
) -> Result<TaskDto, String> {
    state.tasks.enqueue_task(&command_id, app)
}

#[tauri::command]
pub async fn cancel_task(
    task_id: u64,
    app: AppHandle,
    state: tauri::State<'_, crate::engine_bridge::AppState>,
) -> Result<TaskDto, String> {
    let task = state.tasks.cancel_task(task_id)?;
    let _ = app.emit(EVENT_TASK_UPDATED, &task);
    state.tasks.emit_runtime_resource_state(&app);
    Ok(task)
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering as AtomicOrdering};

    static TEST_DB_COUNTER: AtomicUsize = AtomicUsize::new(0);

    fn test_manager() -> TaskManager {
        let unique = TEST_DB_COUNTER.fetch_add(1, AtomicOrdering::SeqCst);
        let dir = std::env::temp_dir().join(format!("sptorch-task-test-{}-{}", now_ms(), unique));
        fs::create_dir_all(&dir).expect("create temp dir");
        let manager = TaskManager {
            inner: Arc::new(TaskManagerInner {
                db_path: dir.join("tasks.sqlite"),
                workspace_dir: dir,
                next_task_id: AtomicU64::new(1),
                queue: Mutex::new(VecDeque::new()),
                cancelers: Mutex::new(HashMap::new()),
                running_local_cpu: Mutex::new(0),
                running_hal: Mutex::new(0),
            }),
        };
        manager.init_db().expect("init db");
        manager
    }

    #[test]
    fn command_whitelist_contains_expected_ids() {
        let ids = task_command_specs()
            .into_iter()
            .map(|spec| spec.command_id)
            .collect::<Vec<_>>();
        assert!(ids.contains(&"npm_test"));
        assert!(ids.contains(&"cargo_check"));
        assert!(ids.contains(&"gpu_probe"));
        assert!(!ids.contains(&"rm_rf"));
    }

    #[test]
    fn sqlite_persists_task_and_logs() {
        let manager = test_manager();
        let task = TaskRecord {
            task_id: 1,
            command_id: "npm_test".to_string(),
            label: "npm run test".to_string(),
            resource: "Local CPU Runtime".to_string(),
            status: TaskStatus::Queued,
            exit_code: None,
            started_at_ms: None,
            finished_at_ms: None,
            program: "npm".to_string(),
            args: vec!["run".to_string(), "test".to_string()],
        };
        manager.insert_task(&task).expect("insert task");
        manager.append_log(1, "stdout", "hello").expect("append log");

        let tasks = manager.list_tasks().expect("list tasks");
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].status, TaskStatus::Queued);
        let logs = manager.list_task_logs(1).expect("list logs");
        assert_eq!(logs[0].line, "hello");
    }

    #[test]
    fn cancel_updates_task_state() {
        let manager = test_manager();
        let task = TaskRecord {
            task_id: 2,
            command_id: "npm_build".to_string(),
            label: "npm run build".to_string(),
            resource: "Local CPU Runtime".to_string(),
            status: TaskStatus::Running,
            exit_code: None,
            started_at_ms: Some(now_ms()),
            finished_at_ms: None,
            program: "npm".to_string(),
            args: vec!["run".to_string(), "build".to_string()],
        };
        manager.insert_task(&task).expect("insert task");
        let canceled = manager.cancel_task(2).expect("cancel task");
        assert_eq!(canceled.status, TaskStatus::Canceled);
        assert_eq!(canceled.exit_code, Some(-1));
    }
}
