import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  EVENTS,
  EngineStatusDto,
  EvolutionMetrics,
  FenceState,
  HardwareState,
  RuntimeResourceDto,
  SessionPayloadDto,
  SessionSummaryDto,
  TaskCommandDto,
  TaskDto,
  TaskLogDto,
  TensorDiffDto,
  VersionNode
} from "./types";

export async function getEngineStatus(): Promise<EngineStatusDto> {
  return invoke<EngineStatusDto>("get_engine_status");
}

export async function startEvolutionStream(): Promise<void> {
  return invoke<void>("start_evolution_stream");
}

export async function triggerAtomicSwap(): Promise<void> {
  return invoke<void>("trigger_atomic_swap");
}

export async function rollbackToVersion(targetVersion: number): Promise<VersionNode> {
  return invoke<VersionNode>("rollback_to_version", { targetVersion });
}

export async function listSessionSummaries(): Promise<SessionSummaryDto[]> {
  return invoke<SessionSummaryDto[]>("list_session_summaries");
}

export async function loadSession(sessionId: number): Promise<SessionPayloadDto> {
  return invoke<SessionPayloadDto>("load_session", { sessionId });
}

export async function getTensorDiff(
  fromVersion: number,
  toVersion: number,
  tensorId?: string | null
): Promise<TensorDiffDto> {
  return invoke<TensorDiffDto>("get_tensor_diff", {
    fromVersion,
    toVersion,
    tensorId: tensorId ?? null
  });
}

export async function listTaskCommands(): Promise<TaskCommandDto[]> {
  return invoke<TaskCommandDto[]>("list_task_commands");
}

export async function listTasks(): Promise<TaskDto[]> {
  return invoke<TaskDto[]>("list_tasks");
}

export async function getTaskLogs(taskId: number): Promise<TaskLogDto[]> {
  return invoke<TaskLogDto[]>("get_task_logs", { taskId });
}

export async function getRuntimeResources(): Promise<RuntimeResourceDto[]> {
  return invoke<RuntimeResourceDto[]>("get_runtime_resources");
}

export async function startTask(commandId: string): Promise<TaskDto> {
  return invoke<TaskDto>("start_task", { commandId });
}

export async function cancelTask(taskId: number): Promise<TaskDto> {
  return invoke<TaskDto>("cancel_task", { taskId });
}

export function onMetrics(cb: (m: EvolutionMetrics) => void) {
  return listen<EvolutionMetrics>(EVENTS.METRICS, (e) => cb(e.payload));
}

export function onVersionCommit(cb: (v: VersionNode) => void) {
  return listen<VersionNode>(EVENTS.VERSION_COMMIT, (e) => cb(e.payload));
}

export function onFence(cb: (f: FenceState) => void) {
  return listen<FenceState>(EVENTS.FENCE, (e) => cb(e.payload));
}

export function onHardware(cb: (h: HardwareState) => void) {
  return listen<HardwareState>(EVENTS.HARDWARE, (e) => cb(e.payload));
}

export function onTaskUpdated(cb: (t: TaskDto) => void) {
  return listen<TaskDto>(EVENTS.TASK_UPDATED, (e) => cb(e.payload));
}

export function onTaskLog(cb: (l: TaskLogDto) => void) {
  return listen<TaskLogDto>(EVENTS.TASK_LOG, (e) => cb(e.payload));
}

export function onRuntimeResources(cb: (resources: RuntimeResourceDto[]) => void) {
  return listen<RuntimeResourceDto[]>(EVENTS.RUNTIME_RESOURCE_STATE, (e) => cb(e.payload));
}
