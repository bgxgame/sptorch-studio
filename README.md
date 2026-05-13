# SPTorch Studio

## 中文

SPTorch Studio 是 SPTorch 生态的桌面观测台。它不试图变成一个「AI IDE 平台」，目标更收敛：在一块屏幕上同时看到模型版本、tensor 布局、metrics 流和硬件 fence/swap 的状态，并能本地跑几条白名单 dev 任务。

## 当前形态

只有桌面端。Tauri shell + React 前端 + Rust 后端桥接到 SPTorch 的 versioning / hal / live-evolution / hal-ffi crate。没有 CLI，没有远程 Agent，没有插件系统 —— 这些目前都不在范围里。

## 信息架构

- **左侧**：两个 section
  - Launchpad —— 模板入口、资源/会话状态、最近工作区
  - Observatory —— 主观测台
- **顶部**：版本徽章（global / active / layers）+ 全局 Swap 按钮
- **Observatory** 内嵌四个 tab：Metrics / Versions / Tensors / Hardware
- **底部抽屉**：Dev Tasks（白名单命令 + 任务队列 + 实时日志，默认折叠）

设计原则：sidebar 只放真正有内容的页面，所有二级视图收进 tab，全局动作收进顶栏，不阻塞主区的内容收进抽屉。

## 一等公民

Studio 把这几个对象当作主体在 UI 里展示：

- Version —— 不是 git commit，是 SPTorch 的 version chain
- Tensor —— shape / stride / device / active+shadow buffer
- Fence / Swap —— Prepare → WaitFence → Swap → Commit → Done 的阶段机
- Hardware backend —— 通过 HAL FFI 暴露的 backend / queue depth / online

## 开发命令

```powershell
npm ci
npm run test
cargo metadata --manifest-path src-tauri/Cargo.toml --no-deps
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
```

## 仓库结构

```
src/
  App.tsx                      shell composition
  api.ts                       Tauri invoke + event listen
  types.ts                     共享 DTO 类型
  hooks/
    useEvolutionStream.ts      metrics / commit / fence / hardware 订阅
    useDevTasks.ts             dev task 命令、列表、日志、资源
  layout/
    Sidebar.tsx                左侧两段导航
    TopBar.tsx                 headline + 版本徽章 + Swap
    TasksDrawer.tsx            底部可折叠 dev task 抽屉
    LiveSignals.tsx            policy / metrics / hardware 摘要卡
  pages/
    LaunchpadPage.tsx          启动台
    ObservatoryPage.tsx        4-tab 主观测台
  components/                  独立可复用面板
    MetricsStream.tsx          loss / grad / scale 折线 + 累积进度 + version timeline
    VersionGraph.tsx           ReactFlow 版本链
    TensorMap.tsx              tensor 列表 + stride 可视化 + active/shadow ptr
    FencePanel.tsx             fence 阶段机 + 物理切换按钮
    DevTasksPanel.tsx          白名单命令 / 任务队列 / 实时日志
src-tauri/src/
  lib.rs                       Tauri builder + 命令注册
  engine_bridge.rs             SPTorch live-evolution 桥接 + storage 镜像
  task_manager.rs              SQLite 持久化的 dev task runner
```

## SPTorch 依赖

通过 git 接入 SPTorch 生态：

```toml
sptorch-core-tensor   = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
sptorch-live-evolution = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
sptorch-hal           = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
sptorch-hal-ffi       = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
sptorch-optim         = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
sptorch-versioning    = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
```

## 路线图

按「先把现有四个观测点做透」排序：

1. Rollback —— Version Graph 上能回退到任意 commit
2. Replayable history —— 把历史 metrics / fence 事件持久化并回放
3. 异常时间线 —— 在 Metrics tab 上叠加 fence / commit 事件
4. Tensor diff —— 同一 tensor 在两个 version 间的 layout / pointer 变化

故意没列：CLI、远程 Agent、插件系统、共享 protocol crate、deployment 流水线。等 Observatory 能稳定回答「这个 version 安全吗」之后再考虑外延。

---

## English

SPTorch Studio is the desktop observatory for the SPTorch runtime. It does not try to be an "AI IDE platform". The scope is narrower: see version chain, tensor layout, metrics stream, and hardware fence/swap on one screen, plus run a small whitelist of local dev tasks.

## Current shape

Desktop only. Tauri shell + React frontend + Rust backend bridged to SPTorch's versioning / hal / live-evolution / hal-ffi crates. No CLI, no remote agent, no plugin system — none of those are in scope.

## Information architecture

- **Sidebar**: two sections — Launchpad and Observatory.
- **Top bar**: version badges (global / active / layers) and a global Swap button.
- **Observatory** has four tabs: Metrics / Versions / Tensors / Hardware.
- **Bottom drawer**: Dev Tasks (whitelist commands, task queue, live logs), collapsed by default.

Design rule: only keep sections in the sidebar that have real content. Push secondary views into tabs, push global actions into the top bar, and push non-blocking utilities into the drawer.

## First-class objects

- Version — the SPTorch version chain, not git commits.
- Tensor — shape, stride, device, active and shadow buffer.
- Fence / swap — the Prepare → WaitFence → Swap → Commit → Done state machine.
- Hardware backend — backend, queue depth, and online status surfaced through HAL FFI.

## Development

```powershell
npm ci
npm run test
cargo metadata --manifest-path src-tauri/Cargo.toml --no-deps
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
```

## Repository layout

See the Chinese section above — same tree, same descriptions.

## Roadmap

In order of "deepen what's already there":

1. Rollback — let the version graph roll back to any commit.
2. Replayable history — persist and replay metrics / fence events.
3. Anomaly timeline — overlay fence / commit events on the metrics tab.
4. Tensor diff — show layout / pointer changes between two versions of the same tensor.

Explicitly out: CLI, remote agent, plugin system, shared protocol crate, deployment pipeline. These are revisited once the observatory can reliably answer "is this version safe?".
