use std::collections::{BTreeMap, HashSet};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex, RwLock,
};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sptorch_hal::Backend;
use sptorch_hal_ffi::FfiBackend;
use sptorch_live_evolution::events::{subscribe as subscribe_live_events, LiveEvolutionEvent};
use sptorch_live_evolution::runtime::ensure_runtime_started;
use sptorch_versioning::{
    BufferPointers, FencePhase, FenceState, HardwareState, LayerPolicy, TensorLayoutSnapshot, UpdatePolicy,
    VersionNode, VersionedStorage, EVENT_FENCE, EVENT_HARDWARE_STATE, EVENT_METRICS, EVENT_VERSION_COMMIT,
};
use tauri::Emitter;

use crate::event_store::EventStore;
use crate::task_manager::TaskManager;

const TENSOR_HISTORY_CAP: usize = 64;

pub struct EngineBridge {
    pub storage: Arc<RwLock<VersionedStorage>>,
    stream_started: AtomicBool,
    hardware_backend: Option<Arc<FfiBackend>>,
    tensor_history: Mutex<BTreeMap<u64, Vec<TensorLayoutSnapshot>>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineStatusDto {
    pub global_version: u64,
    pub active_version: u64,
    pub chain_head: Option<VersionNode>,
    pub layer_policies: Vec<LayerPolicy>,
    pub tensors: Vec<TensorLayoutSnapshot>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TensorDiffEntry {
    pub tensor_id: String,
    pub before: Option<TensorLayoutSnapshot>,
    pub after: Option<TensorLayoutSnapshot>,
    pub changed_fields: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TensorDiffDto {
    pub from_version: u64,
    pub to_version: u64,
    pub entries: Vec<TensorDiffEntry>,
}

fn compute_changed_fields(
    before: Option<&TensorLayoutSnapshot>,
    after: Option<&TensorLayoutSnapshot>,
) -> Vec<String> {
    match (before, after) {
        (None, None) => Vec::new(),
        (None, Some(_)) => vec!["__added__".to_string()],
        (Some(_), None) => vec!["__removed__".to_string()],
        (Some(a), Some(b)) => {
            let mut changed = Vec::new();
            if a.shape != b.shape {
                changed.push("shape".to_string());
            }
            if a.strides != b.strides {
                changed.push("strides".to_string());
            }
            if a.offset != b.offset {
                changed.push("offset".to_string());
            }
            if a.numel != b.numel {
                changed.push("numel".to_string());
            }
            if a.dtype != b.dtype {
                changed.push("dtype".to_string());
            }
            if a.device != b.device {
                changed.push("device".to_string());
            }
            if a.pointers.active_ptr != b.pointers.active_ptr {
                changed.push("active_ptr".to_string());
            }
            if a.pointers.shadow_ptr != b.pointers.shadow_ptr {
                changed.push("shadow_ptr".to_string());
            }
            if a.pointers.active_version != b.pointers.active_version {
                changed.push("active_version".to_string());
            }
            if a.pointers.shadow_version != b.pointers.shadow_version {
                changed.push("shadow_version".to_string());
            }
            changed
        }
    }
}

impl EngineBridge {
    pub fn new(storage: Arc<RwLock<VersionedStorage>>) -> Self {
        let hardware_backend = std::env::var("SPTORCH_HAL_LIB")
            .ok()
            .and_then(|path| FfiBackend::load(path).ok())
            .map(Arc::new);
        let bridge = Self {
            storage,
            stream_started: AtomicBool::new(false),
            hardware_backend,
            tensor_history: Mutex::new(BTreeMap::new()),
        };
        bridge.snapshot_initial_tensors();
        bridge
    }

    fn snapshot_initial_tensors(&self) {
        if let Ok(snap) = self.storage.read().map(|g| g.clone()) {
            self.record_tensor_snapshot(snap.active_version, snap.tensors.clone());
        }
    }

    fn record_tensor_snapshot(&self, version: u64, tensors: Vec<TensorLayoutSnapshot>) {
        let Ok(mut history) = self.tensor_history.lock() else {
            return;
        };
        history.insert(version, tensors);
        while history.len() > TENSOR_HISTORY_CAP {
            let oldest = match history.keys().next().copied() {
                Some(k) => k,
                None => break,
            };
            history.remove(&oldest);
        }
    }

    pub fn snapshot_status(&self) -> Result<EngineStatusDto, String> {
        let snap = self
            .storage
            .read()
            .map_err(|_| "storage lock poisoned".to_string())?
            .clone();

        Ok(EngineStatusDto {
            global_version: snap.global_version,
            active_version: snap.active_version,
            chain_head: snap.chain.last().cloned(),
            layer_policies: snap.layer_policies,
            tensors: snap.tensors,
        })
    }

    pub fn apply_commit_node(&self, node: &VersionNode) -> Result<(), String> {
        let mut guard = self.storage.write().map_err(|_| "storage lock poisoned".to_string())?;
        let exists = guard.chain.iter().any(|n| n.version_id == node.version_id);
        if !exists {
            guard.chain.push(node.clone());
        }
        guard.global_version = guard.global_version.max(node.version_id);
        guard.active_version = node.version_id;
        let snapshot = guard.tensors.clone();
        drop(guard);
        self.record_tensor_snapshot(node.version_id, snapshot);
        Ok(())
    }

    pub fn commit_version(&self, reason: impl Into<String>) -> Result<VersionNode, String> {
        let mut guard = self.storage.write().map_err(|_| "storage lock poisoned".to_string())?;
        let parent = Some(guard.active_version);
        guard.global_version += 1;
        guard.active_version = guard.global_version;
        let node = VersionNode {
            version_id: guard.active_version,
            parent_version: parent,
            committed_at_ms: now_ms(),
            reason: reason.into(),
        };
        guard.chain.push(node.clone());
        let snapshot = guard.tensors.clone();
        drop(guard);
        self.record_tensor_snapshot(node.version_id, snapshot);
        Ok(node)
    }

    pub fn rollback_to_version(&self, target: u64) -> Result<VersionNode, String> {
        let mut guard = self.storage.write().map_err(|_| "storage lock poisoned".to_string())?;
        if !guard.chain.iter().any(|n| n.version_id == target) {
            return Err(format!("version {target} not in chain"));
        }
        if guard.active_version == target {
            return Err(format!("already at version {target}"));
        }
        let parent = Some(guard.active_version);
        guard.global_version += 1;
        guard.active_version = guard.global_version;
        let node = VersionNode {
            version_id: guard.active_version,
            parent_version: parent,
            committed_at_ms: now_ms(),
            reason: format!("rollback_to_v{target}"),
        };
        guard.chain.push(node.clone());
        let snapshot = guard.tensors.clone();
        drop(guard);
        self.record_tensor_snapshot(node.version_id, snapshot);
        Ok(node)
    }

    pub fn tensor_snapshot_for(&self, version: u64) -> Option<Vec<TensorLayoutSnapshot>> {
        self.tensor_history.lock().ok().and_then(|h| h.get(&version).cloned())
    }

    pub fn diff_tensors(
        &self,
        from_version: u64,
        to_version: u64,
        tensor_id: Option<&str>,
    ) -> Result<TensorDiffDto, String> {
        if from_version == to_version {
            return Err(format!("from and to are the same version ({from_version})"));
        }
        let from = self
            .tensor_snapshot_for(from_version)
            .ok_or_else(|| format!("no tensor snapshot for v{from_version}"))?;
        let to = self
            .tensor_snapshot_for(to_version)
            .ok_or_else(|| format!("no tensor snapshot for v{to_version}"))?;

        let mut ids: Vec<String> = from
            .iter()
            .map(|t| t.tensor_id.clone())
            .chain(to.iter().map(|t| t.tensor_id.clone()))
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();
        ids.sort();
        if let Some(filter) = tensor_id {
            ids.retain(|id| id == filter);
        }

        let entries = ids
            .into_iter()
            .map(|id| {
                let before = from.iter().find(|t| t.tensor_id == id).cloned();
                let after = to.iter().find(|t| t.tensor_id == id).cloned();
                let changed = compute_changed_fields(before.as_ref(), after.as_ref());
                TensorDiffEntry {
                    tensor_id: id,
                    before,
                    after,
                    changed_fields: changed,
                }
            })
            .collect();

        Ok(TensorDiffDto {
            from_version,
            to_version,
            entries,
        })
    }

    pub fn trigger_atomic_swap_simulated(&self) -> Result<Vec<FenceState>, String> {
        let phases = [
            (FencePhase::Prepare, 0.15, 8, "prepare swap"),
            (FencePhase::WaitFence, 0.35, 6, "waiting fence signal"),
            (FencePhase::Swap, 0.65, 4, "atomic pointer swap"),
            (FencePhase::Commit, 0.90, 2, "commit version"),
            (FencePhase::Done, 1.0, 0, "swap done"),
        ];

        let mut out = Vec::with_capacity(phases.len());
        for (phase, progress, queue_depth, msg) in phases {
            out.push(FenceState {
                phase,
                progress,
                queue_depth,
                message: msg.to_string(),
            });
        }

        let _ = self.commit_version("atomic_swap_simulated")?;
        Ok(out)
    }

    fn mark_stream_started(&self) -> bool {
        self.stream_started
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
    }

    pub fn hardware_state_snapshot(&self) -> HardwareState {
        if let Some(backend) = &self.hardware_backend {
            if let Some((queue_depth, online)) = backend.query_runtime() {
                return HardwareState {
                    backend: backend.name().to_string(),
                    queue_depth,
                    online,
                };
            }
            return HardwareState {
                backend: backend.name().to_string(),
                queue_depth: 0,
                online: true,
            };
        }
        HardwareState {
            backend: "live-evolution-sim".to_string(),
            queue_depth: 0,
            online: true,
        }
    }

    #[doc(hidden)]
    pub fn mark_stream_started_for_test(&self) -> bool {
        self.mark_stream_started()
    }
}

pub struct AppState {
    pub bridge: Arc<EngineBridge>,
    pub tasks: Arc<TaskManager>,
    pub events: Arc<EventStore>,
}

#[tauri::command]
pub async fn get_engine_status(state: tauri::State<'_, AppState>) -> Result<EngineStatusDto, String> {
    state.bridge.snapshot_status()
}

#[tauri::command]
pub async fn start_evolution_stream(app: tauri::AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    if !state.bridge.mark_stream_started() {
        return Ok(());
    }

    let session_id = state.events.start_session()?;

    let hw = state.bridge.hardware_state_snapshot();
    let _ = state.events.record_hardware(session_id, &hw);
    let _ = app.emit(EVENT_HARDWARE_STATE, hw);

    let mut rx = subscribe_live_events();
    let bridge = state.bridge.clone();
    let events = state.events.clone();
    let _ = ensure_runtime_started();

    tauri::async_runtime::spawn(async move {
        while let Ok(evt) = rx.recv().await {
            match evt {
                LiveEvolutionEvent::Metrics(m) => {
                    let _ = events.record_metrics(session_id, &m);
                    let _ = app.emit(EVENT_METRICS, m);
                }
                LiveEvolutionEvent::VersionCommit(v) => {
                    let _ = bridge.apply_commit_node(&v);
                    let _ = events.record_version_commit(session_id, &v);
                    let _ = app.emit(EVENT_VERSION_COMMIT, v);
                }
                LiveEvolutionEvent::Fence(f) => {
                    let _ = events.record_fence(session_id, &f);
                    let _ = app.emit(EVENT_FENCE, f);
                }
                LiveEvolutionEvent::HardwareState(h) => {
                    let _ = events.record_hardware(session_id, &h);
                    let _ = app.emit(EVENT_HARDWARE_STATE, h);
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub async fn rollback_to_version(
    target_version: u64,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<VersionNode, String> {
    let node = state.bridge.rollback_to_version(target_version)?;
    let _ = app.emit(EVENT_VERSION_COMMIT, &node);
    Ok(node)
}

#[tauri::command]
pub async fn get_tensor_diff(
    from_version: u64,
    to_version: u64,
    tensor_id: Option<String>,
    state: tauri::State<'_, AppState>,
) -> Result<TensorDiffDto, String> {
    state
        .bridge
        .diff_tensors(from_version, to_version, tensor_id.as_deref())
}

#[tauri::command]
pub async fn trigger_atomic_swap(app: tauri::AppHandle, state: tauri::State<'_, AppState>) -> Result<(), String> {
    let fence_states = state.bridge.trigger_atomic_swap_simulated()?;

    for fence in &fence_states {
        let _ = app.emit(EVENT_FENCE, fence);
    }

    if let Some(last) = fence_states.last() {
        let hw = HardwareState {
            backend: "simulated-sptorch-hal-ffi".to_string(),
            queue_depth: last.queue_depth,
            online: !matches!(last.phase, FencePhase::Error),
        };
        let _ = app.emit(EVENT_HARDWARE_STATE, hw);
    }

    let status = state.bridge.snapshot_status()?;
    if let Some(head) = status.chain_head {
        let _ = app.emit(EVENT_VERSION_COMMIT, head);
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rollback_creates_new_commit_pointing_to_target() {
        let bridge = EngineBridge::new(Arc::new(RwLock::new(bootstrap_default_storage())));
        let v2 = bridge.commit_version("step_2").expect("commit v2");
        let v3 = bridge.commit_version("step_3").expect("commit v3");
        assert_eq!(v3.version_id, 3);

        let rolled = bridge.rollback_to_version(v2.version_id).expect("rollback");
        assert_eq!(rolled.version_id, 4);
        assert_eq!(rolled.parent_version, Some(3));
        assert_eq!(rolled.reason, "rollback_to_v2");

        let guard = bridge.storage.read().expect("storage read");
        assert_eq!(guard.active_version, 4);
        assert_eq!(guard.global_version, 4);
    }

    #[test]
    fn test_rollback_rejects_unknown_version() {
        let bridge = EngineBridge::new(Arc::new(RwLock::new(bootstrap_default_storage())));
        let err = bridge.rollback_to_version(99).expect_err("must reject");
        assert!(err.contains("not in chain"));
    }

    #[test]
    fn test_rollback_rejects_current_version() {
        let bridge = EngineBridge::new(Arc::new(RwLock::new(bootstrap_default_storage())));
        let active = bridge.snapshot_status().expect("snap").active_version;
        let err = bridge.rollback_to_version(active).expect_err("must reject");
        assert!(err.contains("already at"));
    }

    #[test]
    fn test_apply_commit_node_idempotent() {
        let bridge = EngineBridge::new(Arc::new(RwLock::new(bootstrap_default_storage())));
        let node = VersionNode {
            version_id: 7,
            parent_version: Some(6),
            committed_at_ms: 100,
            reason: "idempotent".to_string(),
        };
        bridge.apply_commit_node(&node).expect("apply once");
        bridge.apply_commit_node(&node).expect("apply twice");
        let guard = bridge.storage.read().expect("storage read");
        let count = guard.chain.iter().filter(|v| v.version_id == 7).count();
        assert_eq!(count, 1);
        assert_eq!(guard.global_version, 7);
        assert_eq!(guard.active_version, 7);
    }

    fn mutate_storage_tensor(bridge: &EngineBridge, mutator: impl FnOnce(&mut TensorLayoutSnapshot)) -> String {
        let mut guard = bridge.storage.write().expect("storage write");
        let target = guard.tensors.first_mut().expect("at least one tensor");
        mutator(target);
        target.tensor_id.clone()
    }

    #[test]
    fn test_tensor_snapshot_recorded_on_commit_and_rollback() {
        let bridge = EngineBridge::new(Arc::new(RwLock::new(bootstrap_default_storage())));
        let initial_active = bridge.snapshot_status().expect("snap").active_version;
        let baseline = bridge
            .tensor_snapshot_for(initial_active)
            .expect("baseline snapshot");
        assert!(!baseline.is_empty());

        let mutated_id = mutate_storage_tensor(&bridge, |t| {
            t.pointers.active_ptr = "arc:active-v2".to_string();
        });
        let v2 = bridge.commit_version("step_2").expect("commit v2");

        mutate_storage_tensor(&bridge, |t| {
            t.shape = vec![4, 8];
            t.strides = vec![8, 1];
            t.numel = 32;
        });
        let v3 = bridge.commit_version("step_3").expect("commit v3");

        let snap_v2 = bridge.tensor_snapshot_for(v2.version_id).expect("snap v2");
        let snap_v3 = bridge.tensor_snapshot_for(v3.version_id).expect("snap v3");
        let baseline_target = baseline
            .iter()
            .find(|t| t.tensor_id == mutated_id)
            .expect("baseline target");
        let v2_target = snap_v2
            .iter()
            .find(|t| t.tensor_id == mutated_id)
            .expect("v2 target");
        let v3_target = snap_v3
            .iter()
            .find(|t| t.tensor_id == mutated_id)
            .expect("v3 target");
        assert_ne!(v2_target.pointers.active_ptr, baseline_target.pointers.active_ptr);
        assert_eq!(v3_target.shape, vec![4, 8]);
        assert_eq!(v3_target.numel, 32);

        let rolled = bridge
            .rollback_to_version(v2.version_id)
            .expect("rollback");
        let snap_rolled = bridge
            .tensor_snapshot_for(rolled.version_id)
            .expect("snap rolled");
        let rolled_target = snap_rolled
            .iter()
            .find(|t| t.tensor_id == mutated_id)
            .expect("rolled target");
        assert_eq!(rolled_target.shape, v3_target.shape);
    }

    #[test]
    fn test_diff_lists_changed_fields_between_versions() {
        let bridge = EngineBridge::new(Arc::new(RwLock::new(bootstrap_default_storage())));
        let initial_active = bridge.snapshot_status().expect("snap").active_version;
        let mutated_id = mutate_storage_tensor(&bridge, |t| {
            t.shape = vec![2, 8];
            t.strides = vec![8, 1];
            t.numel = 16;
            t.pointers.active_ptr = "arc:next".to_string();
        });
        let v2 = bridge.commit_version("step").expect("commit");

        let diff = bridge
            .diff_tensors(initial_active, v2.version_id, None)
            .expect("diff");
        assert_eq!(diff.from_version, initial_active);
        assert_eq!(diff.to_version, v2.version_id);
        let entry = diff
            .entries
            .iter()
            .find(|e| e.tensor_id == mutated_id)
            .expect("mutated tensor entry");
        for field in ["shape", "strides", "numel", "active_ptr"] {
            assert!(
                entry.changed_fields.iter().any(|f| f == field),
                "expected '{field}' in {:?}",
                entry.changed_fields
            );
        }
        for other in diff.entries.iter().filter(|e| e.tensor_id != mutated_id) {
            assert!(
                other.changed_fields.is_empty(),
                "unrelated tensor '{}' should be unchanged but got {:?}",
                other.tensor_id,
                other.changed_fields
            );
        }
    }

    #[test]
    fn test_diff_filters_by_tensor_id_and_returns_empty_for_unknown() {
        let bridge = EngineBridge::new(Arc::new(RwLock::new(bootstrap_default_storage())));
        let initial_active = bridge.snapshot_status().expect("snap").active_version;
        mutate_storage_tensor(&bridge, |t| {
            t.numel += 1;
        });
        let v2 = bridge.commit_version("nudge").expect("commit");

        let known_id = bridge
            .tensor_snapshot_for(initial_active)
            .unwrap()
            .first()
            .unwrap()
            .tensor_id
            .clone();

        let diff = bridge
            .diff_tensors(initial_active, v2.version_id, Some(&known_id))
            .expect("diff filtered");
        assert_eq!(diff.entries.len(), 1);
        assert_eq!(diff.entries[0].tensor_id, known_id);

        let empty = bridge
            .diff_tensors(initial_active, v2.version_id, Some("does-not-exist"))
            .expect("diff missing");
        assert!(empty.entries.is_empty());
    }

    #[test]
    fn test_diff_rejects_same_version_or_unknown_versions() {
        let bridge = EngineBridge::new(Arc::new(RwLock::new(bootstrap_default_storage())));
        let active = bridge.snapshot_status().expect("snap").active_version;
        let same = bridge.diff_tensors(active, active, None).expect_err("same");
        assert!(same.contains("same version"));

        let missing = bridge.diff_tensors(active, 999, None).expect_err("missing");
        assert!(missing.contains("no tensor snapshot"));
    }
}

pub fn bootstrap_default_storage() -> VersionedStorage {
    VersionedStorage {
        global_version: 1,
        active_version: 1,
        chain: vec![VersionNode {
            version_id: 1,
            parent_version: None,
            committed_at_ms: now_ms(),
            reason: "bootstrap".to_string(),
        }],
        layer_policies: vec![
            LayerPolicy {
                layer_name: "embedding".to_string(),
                policy: UpdatePolicy::Single,
            },
            LayerPolicy {
                layer_name: "transformer.block0.attn".to_string(),
                policy: UpdatePolicy::Double,
            },
            LayerPolicy {
                layer_name: "lm_head".to_string(),
                policy: UpdatePolicy::Single,
            },
        ],
        tensors: vec![
            TensorLayoutSnapshot {
                tensor_id: "embedding.weight".to_string(),
                shape: vec![32000, 64],
                strides: vec![64, 1],
                offset: 0,
                numel: 32000 * 64,
                dtype: "F32".to_string(),
                device: "CPU".to_string(),
                pointers: BufferPointers {
                    active_ptr: "arc:embedding_active".to_string(),
                    shadow_ptr: None,
                    active_version: 1,
                    shadow_version: None,
                },
            },
            TensorLayoutSnapshot {
                tensor_id: "transformer.block0.attn.q_proj.weight".to_string(),
                shape: vec![64, 64],
                strides: vec![64, 1],
                offset: 0,
                numel: 4096,
                dtype: "F32".to_string(),
                device: "CPU".to_string(),
                pointers: BufferPointers {
                    active_ptr: "arc:attn_active".to_string(),
                    shadow_ptr: Some("arc:attn_shadow".to_string()),
                    active_version: 1,
                    shadow_version: Some(2),
                },
            },
        ],
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
