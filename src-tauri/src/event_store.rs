use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sptorch_versioning::{EvolutionMetrics, FenceState, HardwareState, VersionNode};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum EventKind {
    Metrics,
    VersionCommit,
    Fence,
    Hardware,
}

impl EventKind {
    fn as_str(&self) -> &'static str {
        match self {
            EventKind::Metrics => "metrics",
            EventKind::VersionCommit => "version_commit",
            EventKind::Fence => "fence",
            EventKind::Hardware => "hardware",
        }
    }

    fn parse(raw: &str) -> Option<Self> {
        match raw {
            "metrics" => Some(EventKind::Metrics),
            "version_commit" => Some(EventKind::VersionCommit),
            "fence" => Some(EventKind::Fence),
            "hardware" => Some(EventKind::Hardware),
            _ => None,
        }
    }
}

/// One persisted live event. `payload_json` is the same shape that
/// `start_evolution_stream` emits over the studio:// channels — clients
/// can decode by `kind` without us re-typing every variant.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecordedEvent {
    pub session_id: i64,
    pub seq: i64,
    pub ts_ms: u64,
    pub kind: EventKind,
    pub payload_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionSummaryDto {
    pub session_id: i64,
    pub started_at_ms: u64,
    pub ended_at_ms: Option<u64>,
    pub event_count: i64,
    pub metrics_count: i64,
    pub commit_count: i64,
    pub fence_count: i64,
    pub min_version: Option<u64>,
    pub max_version: Option<u64>,
    pub last_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionPayloadDto {
    pub summary: SessionSummaryDto,
    pub events: Vec<RecordedEvent>,
}

struct EventStoreInner {
    db_path: PathBuf,
    write_lock: Mutex<()>,
}

#[derive(Clone)]
pub struct EventStore {
    inner: Arc<EventStoreInner>,
}

impl EventStore {
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let app_data_dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("app data dir: {e}"))?;
        fs::create_dir_all(&app_data_dir).map_err(|e| format!("create app data dir: {e}"))?;
        Self::open(app_data_dir.join("events.sqlite"))
    }

    pub fn open(db_path: PathBuf) -> Result<Self, String> {
        let store = Self {
            inner: Arc::new(EventStoreInner {
                db_path,
                write_lock: Mutex::new(()),
            }),
        };
        store.init_db()?;
        Ok(store)
    }

    fn init_db(&self) -> Result<(), String> {
        let conn = self.open_conn()?;
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS sessions (
                session_id INTEGER PRIMARY KEY AUTOINCREMENT,
                started_at_ms INTEGER NOT NULL,
                ended_at_ms INTEGER
            );
            CREATE TABLE IF NOT EXISTS session_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id INTEGER NOT NULL,
                seq INTEGER NOT NULL,
                ts_ms INTEGER NOT NULL,
                kind TEXT NOT NULL,
                payload_json TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_session_events_session_seq
                ON session_events (session_id, seq);
            "#,
        )
        .map_err(|e| format!("init db: {e}"))?;
        Ok(())
    }

    fn open_conn(&self) -> Result<Connection, String> {
        Connection::open(&self.inner.db_path).map_err(|e| format!("open db: {e}"))
    }

    pub fn db_path(&self) -> &Path {
        &self.inner.db_path
    }

    pub fn start_session(&self) -> Result<i64, String> {
        let _guard = self.inner.write_lock.lock().map_err(|_| "write lock poisoned".to_string())?;
        let conn = self.open_conn()?;
        let started = now_ms();
        conn.execute(
            "INSERT INTO sessions (started_at_ms, ended_at_ms) VALUES (?, NULL)",
            params![started as i64],
        )
        .map_err(|e| format!("insert session: {e}"))?;
        Ok(conn.last_insert_rowid())
    }

    pub fn end_session(&self, session_id: i64) -> Result<(), String> {
        let _guard = self.inner.write_lock.lock().map_err(|_| "write lock poisoned".to_string())?;
        let conn = self.open_conn()?;
        conn.execute(
            "UPDATE sessions SET ended_at_ms = ? WHERE session_id = ? AND ended_at_ms IS NULL",
            params![now_ms() as i64, session_id],
        )
        .map_err(|e| format!("end session: {e}"))?;
        Ok(())
    }

    pub fn record_metrics(&self, session_id: i64, m: &EvolutionMetrics) -> Result<(), String> {
        self.record_json(session_id, m.ts_ms, EventKind::Metrics, m)
    }

    pub fn record_version_commit(&self, session_id: i64, v: &VersionNode) -> Result<(), String> {
        self.record_json(session_id, v.committed_at_ms, EventKind::VersionCommit, v)
    }

    pub fn record_fence(&self, session_id: i64, f: &FenceState) -> Result<(), String> {
        self.record_json(session_id, now_ms(), EventKind::Fence, f)
    }

    pub fn record_hardware(&self, session_id: i64, h: &HardwareState) -> Result<(), String> {
        self.record_json(session_id, now_ms(), EventKind::Hardware, h)
    }

    fn record_json<T: Serialize>(
        &self,
        session_id: i64,
        ts_ms: u64,
        kind: EventKind,
        payload: &T,
    ) -> Result<(), String> {
        let payload_json =
            serde_json::to_string(payload).map_err(|e| format!("serialize event: {e}"))?;
        let _guard = self.inner.write_lock.lock().map_err(|_| "write lock poisoned".to_string())?;
        let conn = self.open_conn()?;
        let next_seq: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(seq), -1) + 1 FROM session_events WHERE session_id = ?",
                params![session_id],
                |row| row.get(0),
            )
            .map_err(|e| format!("next seq: {e}"))?;
        conn.execute(
            "INSERT INTO session_events (session_id, seq, ts_ms, kind, payload_json) VALUES (?, ?, ?, ?, ?)",
            params![
                session_id,
                next_seq,
                ts_ms as i64,
                kind.as_str(),
                payload_json
            ],
        )
        .map_err(|e| format!("insert event: {e}"))?;
        Ok(())
    }

    pub fn list_session_summaries(&self) -> Result<Vec<SessionSummaryDto>, String> {
        let conn = self.open_conn()?;
        let mut stmt = conn
            .prepare(
                r#"
                SELECT s.session_id, s.started_at_ms, s.ended_at_ms,
                       COALESCE(agg.total, 0),
                       COALESCE(agg.metrics, 0),
                       COALESCE(agg.commits, 0),
                       COALESCE(agg.fences, 0)
                FROM sessions s
                LEFT JOIN (
                    SELECT session_id,
                           COUNT(*) AS total,
                           SUM(CASE WHEN kind = 'metrics' THEN 1 ELSE 0 END) AS metrics,
                           SUM(CASE WHEN kind = 'version_commit' THEN 1 ELSE 0 END) AS commits,
                           SUM(CASE WHEN kind = 'fence' THEN 1 ELSE 0 END) AS fences
                    FROM session_events
                    GROUP BY session_id
                ) agg ON agg.session_id = s.session_id
                ORDER BY s.session_id DESC
                "#,
            )
            .map_err(|e| format!("prepare summaries: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                let session_id: i64 = row.get(0)?;
                let started_at_ms: i64 = row.get(1)?;
                let ended_at_ms: Option<i64> = row.get(2)?;
                let event_count: i64 = row.get(3)?;
                let metrics_count: i64 = row.get(4)?;
                let commit_count: i64 = row.get(5)?;
                let fence_count: i64 = row.get(6)?;
                Ok(SessionSummaryDto {
                    session_id,
                    started_at_ms: started_at_ms as u64,
                    ended_at_ms: ended_at_ms.map(|v| v as u64),
                    event_count,
                    metrics_count,
                    commit_count,
                    fence_count,
                    min_version: None,
                    max_version: None,
                    last_reason: None,
                })
            })
            .map_err(|e| format!("query summaries: {e}"))?;

        let mut out: Vec<SessionSummaryDto> = rows
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("collect summaries: {e}"))?;

        for summary in &mut out {
            self.fill_version_aggregates(summary)?;
        }
        Ok(out)
    }

    fn fill_version_aggregates(&self, summary: &mut SessionSummaryDto) -> Result<(), String> {
        let conn = self.open_conn()?;
        let mut stmt = conn
            .prepare(
                r#"
                SELECT payload_json
                FROM session_events
                WHERE session_id = ? AND kind = 'version_commit'
                ORDER BY seq ASC
                "#,
            )
            .map_err(|e| format!("prepare version aggregate: {e}"))?;
        let rows = stmt
            .query_map(params![summary.session_id], |row| row.get::<_, String>(0))
            .map_err(|e| format!("query version aggregate: {e}"))?;

        let mut min_v: Option<u64> = None;
        let mut max_v: Option<u64> = None;
        let mut last_reason: Option<String> = None;

        for row in rows {
            let payload = row.map_err(|e| format!("row version aggregate: {e}"))?;
            let node: VersionNode = match serde_json::from_str(&payload) {
                Ok(node) => node,
                Err(_) => continue,
            };
            min_v = Some(min_v.map_or(node.version_id, |v| v.min(node.version_id)));
            max_v = Some(max_v.map_or(node.version_id, |v| v.max(node.version_id)));
            last_reason = Some(node.reason);
        }

        summary.min_version = min_v;
        summary.max_version = max_v;
        summary.last_reason = last_reason;
        Ok(())
    }

    pub fn load_session(&self, session_id: i64) -> Result<SessionPayloadDto, String> {
        let conn = self.open_conn()?;
        let summary = conn
            .query_row(
                "SELECT started_at_ms, ended_at_ms FROM sessions WHERE session_id = ?",
                params![session_id],
                |row| {
                    let started_at_ms: i64 = row.get(0)?;
                    let ended_at_ms: Option<i64> = row.get(1)?;
                    Ok((started_at_ms, ended_at_ms))
                },
            )
            .map_err(|e| format!("load session: {e}"))?;

        let mut stmt = conn
            .prepare(
                r#"
                SELECT seq, ts_ms, kind, payload_json
                FROM session_events
                WHERE session_id = ?
                ORDER BY seq ASC
                "#,
            )
            .map_err(|e| format!("prepare load events: {e}"))?;
        let rows = stmt
            .query_map(params![session_id], |row| {
                let seq: i64 = row.get(0)?;
                let ts_ms: i64 = row.get(1)?;
                let kind: String = row.get(2)?;
                let payload_json: String = row.get(3)?;
                Ok((seq, ts_ms, kind, payload_json))
            })
            .map_err(|e| format!("query load events: {e}"))?;

        let mut events: Vec<RecordedEvent> = Vec::new();
        let mut metrics_count = 0i64;
        let mut commit_count = 0i64;
        let mut fence_count = 0i64;
        let mut min_v: Option<u64> = None;
        let mut max_v: Option<u64> = None;
        let mut last_reason: Option<String> = None;

        for row in rows {
            let (seq, ts_ms, kind_str, payload_json) =
                row.map_err(|e| format!("row load events: {e}"))?;
            let Some(kind) = EventKind::parse(&kind_str) else {
                continue;
            };
            match kind {
                EventKind::Metrics => metrics_count += 1,
                EventKind::Fence => fence_count += 1,
                EventKind::VersionCommit => {
                    commit_count += 1;
                    if let Ok(node) = serde_json::from_str::<VersionNode>(&payload_json) {
                        min_v = Some(min_v.map_or(node.version_id, |v| v.min(node.version_id)));
                        max_v = Some(max_v.map_or(node.version_id, |v| v.max(node.version_id)));
                        last_reason = Some(node.reason);
                    }
                }
                EventKind::Hardware => {}
            }
            events.push(RecordedEvent {
                session_id,
                seq,
                ts_ms: ts_ms as u64,
                kind,
                payload_json,
            });
        }

        let summary = SessionSummaryDto {
            session_id,
            started_at_ms: summary.0 as u64,
            ended_at_ms: summary.1.map(|v| v as u64),
            event_count: events.len() as i64,
            metrics_count,
            commit_count,
            fence_count,
            min_version: min_v,
            max_version: max_v,
            last_reason,
        };

        Ok(SessionPayloadDto { summary, events })
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[tauri::command]
pub async fn list_session_summaries(
    state: tauri::State<'_, crate::engine_bridge::AppState>,
) -> Result<Vec<SessionSummaryDto>, String> {
    state.events.list_session_summaries()
}

#[tauri::command]
pub async fn load_session(
    session_id: i64,
    state: tauri::State<'_, crate::engine_bridge::AppState>,
) -> Result<SessionPayloadDto, String> {
    state.events.load_session(session_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use sptorch_versioning::FencePhase;
    use std::sync::atomic::{AtomicUsize, Ordering as AtomicOrdering};

    static TEST_DB_COUNTER: AtomicUsize = AtomicUsize::new(0);

    fn test_store() -> EventStore {
        let unique = TEST_DB_COUNTER.fetch_add(1, AtomicOrdering::SeqCst);
        let dir = std::env::temp_dir().join(format!("sptorch-events-test-{}-{}", now_ms(), unique));
        fs::create_dir_all(&dir).expect("create temp dir");
        EventStore::open(dir.join("events.sqlite")).expect("open store")
    }

    fn metric(ts: u64, version: u64) -> EvolutionMetrics {
        EvolutionMetrics {
            ts_ms: ts,
            loss: 1.0 / (ts + 1) as f32,
            grad_norm: 0.1,
            grad_scale_factor: 1.0,
            accum_current: 0,
            accum_target: 4,
            version_id: version,
            fence: None,
        }
    }

    fn version(id: u64, parent: Option<u64>, ts: u64, reason: &str) -> VersionNode {
        VersionNode {
            version_id: id,
            parent_version: parent,
            committed_at_ms: ts,
            reason: reason.to_string(),
        }
    }

    #[test]
    fn round_trip_records_and_loads_in_seq_order() {
        let store = test_store();
        let session_id = store.start_session().expect("start");

        store.record_metrics(session_id, &metric(1, 1)).expect("m1");
        store
            .record_version_commit(session_id, &version(2, Some(1), 2, "step_2"))
            .expect("v2");
        store
            .record_fence(
                session_id,
                &FenceState {
                    phase: FencePhase::Done,
                    progress: 1.0,
                    queue_depth: 0,
                    message: "done".to_string(),
                },
            )
            .expect("f");
        store.record_metrics(session_id, &metric(3, 2)).expect("m2");
        store.end_session(session_id).expect("end");

        let payload = store.load_session(session_id).expect("load");
        assert_eq!(payload.summary.event_count, 4);
        assert_eq!(payload.summary.metrics_count, 2);
        assert_eq!(payload.summary.commit_count, 1);
        assert_eq!(payload.summary.fence_count, 1);
        assert_eq!(payload.summary.min_version, Some(2));
        assert_eq!(payload.summary.max_version, Some(2));
        assert_eq!(payload.summary.last_reason.as_deref(), Some("step_2"));
        assert!(payload.summary.ended_at_ms.is_some());

        let seqs: Vec<i64> = payload.events.iter().map(|e| e.seq).collect();
        assert_eq!(seqs, vec![0, 1, 2, 3]);
        assert_eq!(payload.events[0].kind, EventKind::Metrics);
        assert_eq!(payload.events[1].kind, EventKind::VersionCommit);
        assert_eq!(payload.events[2].kind, EventKind::Fence);
    }

    #[test]
    fn list_summaries_reports_per_session_aggregates_newest_first() {
        let store = test_store();
        let s1 = store.start_session().expect("s1");
        store.record_metrics(s1, &metric(1, 1)).expect("m");
        store
            .record_version_commit(s1, &version(2, Some(1), 1, "step_2"))
            .expect("c");
        store
            .record_version_commit(s1, &version(3, Some(2), 2, "step_3"))
            .expect("c");
        store.end_session(s1).expect("end s1");

        let s2 = store.start_session().expect("s2");
        store.record_metrics(s2, &metric(10, 1)).expect("m");

        let summaries = store.list_session_summaries().expect("summaries");
        assert_eq!(summaries.len(), 2);
        assert_eq!(summaries[0].session_id, s2);
        assert_eq!(summaries[1].session_id, s1);
        let s1_summary = &summaries[1];
        assert_eq!(s1_summary.metrics_count, 1);
        assert_eq!(s1_summary.commit_count, 2);
        assert_eq!(s1_summary.min_version, Some(2));
        assert_eq!(s1_summary.max_version, Some(3));
        assert_eq!(s1_summary.last_reason.as_deref(), Some("step_3"));
        assert!(s1_summary.ended_at_ms.is_some());
        assert!(summaries[0].ended_at_ms.is_none());
    }

    #[test]
    fn load_session_rejects_unknown_session() {
        let store = test_store();
        let err = store.load_session(99).expect_err("unknown");
        assert!(err.contains("load session"));
    }

    #[test]
    fn seq_is_per_session_and_strictly_increasing() {
        let store = test_store();
        let s1 = store.start_session().expect("s1");
        let s2 = store.start_session().expect("s2");

        for ts in 0..5u64 {
            store.record_metrics(s1, &metric(ts, 1)).expect("m s1");
        }
        for ts in 0..3u64 {
            store.record_metrics(s2, &metric(ts, 1)).expect("m s2");
        }
        store.record_metrics(s1, &metric(99, 1)).expect("late m s1");

        let s1_load = store.load_session(s1).expect("load s1");
        let s2_load = store.load_session(s2).expect("load s2");
        assert_eq!(s1_load.events.iter().map(|e| e.seq).collect::<Vec<_>>(), vec![0, 1, 2, 3, 4, 5]);
        assert_eq!(s2_load.events.iter().map(|e| e.seq).collect::<Vec<_>>(), vec![0, 1, 2]);
    }
}
