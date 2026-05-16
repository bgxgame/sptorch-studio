export type UpdatePolicy = "Single" | "Double";

export interface LayerPolicy {
  layer_name: string;
  policy: UpdatePolicy;
}

export interface BufferPointers {
  active_ptr: string;
  shadow_ptr?: string | null;
  active_version: number;
  shadow_version?: number | null;
}

export interface TensorLayoutSnapshot {
  tensor_id: string;
  shape: number[];
  strides: number[];
  offset: number;
  numel: number;
  dtype: string;
  device: string;
  pointers: BufferPointers;
}

export interface VersionNode {
  version_id: number;
  parent_version?: number | null;
  committed_at_ms: number;
  reason: string;
}

export interface EngineStatusDto {
  global_version: number;
  active_version: number;
  chain_head?: VersionNode | null;
  layer_policies: LayerPolicy[];
  tensors: TensorLayoutSnapshot[];
}

export type FencePhase = "Idle" | "Prepare" | "WaitFence" | "Swap" | "Commit" | "Done" | "Error";

export interface FenceState {
  phase: FencePhase;
  progress: number;
  queue_depth: number;
  message: string;
}

export interface EvolutionMetrics {
  ts_ms: number;
  loss: number;
  grad_norm: number;
  grad_scale_factor: number;
  accum_current: number;
  accum_target: number;
  version_id: number;
  fence?: FenceState | null;
}

export interface HardwareState {
  backend: string;
  queue_depth: number;
  online: boolean;
}

export type TaskStatus = "Queued" | "Running" | "Succeeded" | "Failed" | "Canceled";

export interface TaskCommandDto {
  command_id: string;
  label: string;
  description: string;
  resource: string;
}

export interface TaskDto {
  task_id: number;
  command_id: string;
  label: string;
  resource: string;
  status: TaskStatus;
  exit_code?: number | null;
  started_at_ms?: number | null;
  finished_at_ms?: number | null;
}

export interface TaskLogDto {
  task_id: number;
  ts_ms: number;
  stream: string;
  line: string;
}

export interface RuntimeResourceDto {
  name: string;
  status: string;
  detail: string;
  queue_depth: number;
  online: boolean;
}

export type RecordedEventKind = "metrics" | "version_commit" | "fence" | "hardware";

export interface RecordedEvent {
  session_id: number;
  seq: number;
  ts_ms: number;
  kind: RecordedEventKind;
  payload_json: string;
}

export interface SessionSummaryDto {
  session_id: number;
  started_at_ms: number;
  ended_at_ms?: number | null;
  event_count: number;
  metrics_count: number;
  commit_count: number;
  fence_count: number;
  min_version?: number | null;
  max_version?: number | null;
  last_reason?: string | null;
}

export interface SessionPayloadDto {
  summary: SessionSummaryDto;
  events: RecordedEvent[];
}

export interface TensorDiffEntry {
  tensor_id: string;
  before?: TensorLayoutSnapshot | null;
  after?: TensorLayoutSnapshot | null;
  changed_fields: string[];
}

export interface TensorDiffDto {
  from_version: number;
  to_version: number;
  entries: TensorDiffEntry[];
}

export const EVENTS = {
  METRICS: "studio://metrics",
  VERSION_COMMIT: "studio://version-commit",
  FENCE: "studio://fence",
  HARDWARE: "studio://hardware-state",
  TASK_UPDATED: "studio://task-updated",
  TASK_LOG: "studio://task-log",
  RUNTIME_RESOURCE_STATE: "studio://runtime-resource-state"
} as const;
