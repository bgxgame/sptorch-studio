pub mod engine_bridge;
pub mod event_store;
pub mod task_manager;

use std::sync::{Arc, RwLock};

use engine_bridge::{
    bootstrap_default_storage, get_engine_status, get_tensor_diff, rollback_to_version, start_evolution_stream, trigger_atomic_swap, AppState, EngineBridge,
};
use event_store::{list_session_summaries, load_session, EventStore};
use task_manager::{
    cancel_task, get_runtime_resources, get_task_logs, list_task_commands, list_tasks, start_task, TaskManager,
};
use tauri::Manager;

pub fn run() {
    let storage = Arc::new(RwLock::new(bootstrap_default_storage()));
    let bridge = Arc::new(EngineBridge::new(storage));

    tauri::Builder::default()
        .setup(move |app| {
            let tasks = Arc::new(TaskManager::new(&app.handle())?);
            let events = Arc::new(EventStore::new(&app.handle())?);
            app.manage(AppState {
                bridge: bridge.clone(),
                tasks,
                events,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_engine_status,
            start_evolution_stream,
            trigger_atomic_swap,
            rollback_to_version,
            get_tensor_diff,
            list_session_summaries,
            load_session,
            list_task_commands,
            list_tasks,
            get_task_logs,
            get_runtime_resources,
            start_task,
            cancel_task
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
