# SPTorch Studio

## 中文

SPTorch Studio 是面向 AI 训练生态、AI 运行时生态、可观测生态和可进化模型的 IDE 平台。

它不是一个简单的 Dashboard，也不是一个普通代码编辑器。它的目标是成为 AI 工程从创建、训练、观测、演化、部署到回滚的统一工作台。

## 产品愿景

SPTorch Studio 希望成为 AI 系统时代的基础开发入口，类似 ESP-IDF 之于嵌入式开发，但面向 AI 场景进一步统一：

- 模型状态
- 训练状态
- 运行时状态
- 硬件状态
- Tensor 版本
- 可观测事件
- 部署与回滚流程
- 模型演化策略

AI 时代的 IDE 不应该只理解源码。它还应该理解模型、数据、参数版本、Tensor 布局、硬件队列、推理运行时和线上状态。

## 产品形态

SPTorch Studio 应该由三个协同部分组成：

1. 桌面 IDE
   - 项目工作区
   - 模型实验室
   - Runtime 控制中心
   - Tensor 检查器
   - Version Graph
   - 可观测控制台

2. CLI 工具链
   - 新建项目
   - 环境诊断
   - 训练与运行
   - Profile
   - 部署
   - 回滚

3. Runtime Agent
   - 事件采集
   - Tensor Snapshot
   - 硬件状态
   - Fence / Swap 信号
   - 模型演化数据

核心产品闭环是：

`project -> train -> observe -> evolve -> deploy -> rollback -> inspect`

## 首页信息架构

当前应用首页会逐步演化为 AI IDE 工作台，而不是孤立监控页。

建议的信息架构：

- 左侧导航
  - Workspace
  - Model Lab
  - Runtime Center
  - Observability
  - Tensor Inspector
  - Version Graph
  - Toolchain
  - Deployments

- 顶部状态栏
  - 当前工程
  - 全局版本
  - 活跃版本
  - Runtime 状态
  - 运行入口
  - Console / Doctor 入口

- 工作区首页
  - Project
  - Train
  - Observe
  - Evolve
  - Deploy

- Runtime Observatory
  - Metrics Stream
  - Hardware Fence
  - Tensor Memory Map
  - Autograd Version Graph

这个首页的目标是让用户一打开应用就知道：这里不是单一图表面板，而是完整的 AI 工程控制台。

## 差异化方向

SPTorch Studio 的核心差异是把以下对象做成一等公民：

- Version，而不只是 Git commit
- Tensor，而不只是文件
- Runtime signal，而不只是日志
- Hardware backend，而不只是环境变量
- Hot swap / rollback，而不只是重启
- Model evolution，而不只是离线训练

平台应该帮助用户回答三个问题：

- 模型现在是什么状态？
- 运行时和硬件现在发生了什么？
- 这个版本能否安全演化、部署或回滚？

## 核心模块

- Project Workspace
  - 打开和管理 SPTorch 工程
  - 跟踪模型配置、实验和产物

- Model Lab
  - 训练流程
  - 实验对比
  - Metrics 检查
  - Checkpoint 和版本追踪

- Runtime Center
  - 实时执行状态
  - Queue depth
  - Backend health
  - Swap / Fence 控制

- Observability Console
  - Metrics stream
  - 异常检测
  - 历史时间线
  - 事件关联

- Tensor Inspector
  - Shape / stride / device / dtype
  - Active / shadow buffer
  - Layout snapshot

- Version Graph
  - Version chain
  - Commit reason
  - Parent relationship
  - Replayable history

- Toolchain Manager
  - SDK / version 管理
  - 环境诊断
  - Backend discovery
  - 本地与远程运行时检测

## 协议方向

长期架构应该围绕共享协议层展开，让 Studio、Runtime、Agent、CLI 和 SPTorch Core 使用同一套语言。

建议协议域：

- Event schema
- Runtime command schema
- Tensor snapshot schema
- Model version schema
- Hardware state schema
- Deployment schema
- Diagnostic schema

这样 IDE 不会只是“调用框架”，而是和 SPTorch 原生生态共同维护同一套运行时事实。

## 当前状态

当前仓库已经具备早期基础：

- Tauri 桌面壳
- Rust backend bridge
- Live event streaming
- Version commit tracking
- Hardware fence simulation
- Tensor snapshot display
- Metrics visualization
- AI IDE 首页信息架构雏形

下一阶段需要从“可视化 Demo”升级成“平台内核”：

- Workspace model
- Command bus
- Task system
- Runtime session manager
- Shared protocol crate
- CLI toolchain
- Plugin host

## 开发命令

```powershell
npm ci
npm run test
cargo metadata --manifest-path src-tauri/Cargo.toml --no-deps
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
```

## 仓库结构

- `src/` - React frontend
- `src-tauri/` - Tauri backend, commands, and integration tests
- `src/components/` - dashboard and inspector panels
- `src/test/` - frontend tests

## SPTorch 依赖

Studio 通过 Git dependencies 接入 SPTorch 生态：

```toml
sptorch-core-tensor = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
sptorch-live-evolution = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
sptorch-hal = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
```

## 下一阶段里程碑

1. Workspace and project model
2. Command bus and task system
3. Runtime session management
4. CLI toolchain
5. Deployment and rollback flow
6. Plugin architecture
7. Shared protocol crate

---

## English

SPTorch Studio is an IDE platform for AI training, AI runtime operations, observability, and evolvable models.

It is not just a dashboard, and it is not just a code editor. Its goal is to become the unified workspace where AI projects are created, trained, observed, evolved, deployed, and rolled back.

## Product Vision

SPTorch Studio aims to become the development entry point for AI systems, similar to what ESP-IDF is for embedded development, while going further for AI by unifying:

- model state
- training state
- runtime state
- hardware state
- tensor versions
- observability events
- deployment and rollback flows
- model evolution strategies

An IDE for the AI era should understand more than source code. It should also understand models, data, parameter versions, tensor layouts, hardware queues, inference runtimes, and production state.

## Product Shape

SPTorch Studio should grow into three connected surfaces:

1. Desktop IDE
   - project workspace
   - model lab
   - runtime center
   - tensor inspector
   - version graph
   - observability console

2. CLI Toolchain
   - project creation
   - environment diagnostics
   - training and running
   - profiling
   - deployment
   - rollback

3. Runtime Agent
   - event collection
   - tensor snapshots
   - hardware status
   - fence / swap signals
   - model evolution data

The core product loop is:

`project -> train -> observe -> evolve -> deploy -> rollback -> inspect`

## Home Information Architecture

The application home should evolve into an AI IDE workspace instead of an isolated monitoring page.

Recommended information architecture:

- Left navigation
  - Workspace
  - Model Lab
  - Runtime Center
  - Observability
  - Tensor Inspector
  - Version Graph
  - Toolchain
  - Deployments

- Top status bar
  - current project
  - global version
  - active version
  - runtime status
  - run entry
  - console / doctor entry

- Workspace home
  - Project
  - Train
  - Observe
  - Evolve
  - Deploy

- Runtime Observatory
  - Metrics Stream
  - Hardware Fence
  - Tensor Memory Map
  - Autograd Version Graph

The goal is for users to immediately understand that this is a full AI engineering control surface, not a single chart dashboard.

## Differentiation

SPTorch Studio treats these concepts as first-class citizens:

- versions, not only Git commits
- tensors, not only files
- runtime signals, not only logs
- hardware backends, not only environment variables
- hot swap / rollback, not only restart
- model evolution, not only offline training

The platform should help users answer three questions:

- What state is the model in right now?
- What is happening in the runtime and hardware right now?
- Can this version be safely evolved, deployed, or rolled back?

## Core Modules

- Project Workspace
  - open and manage SPTorch projects
  - track model configs, experiments, and artifacts

- Model Lab
  - training workflows
  - experiment comparison
  - metrics inspection
  - checkpoint and version tracking

- Runtime Center
  - live execution state
  - queue depth
  - backend health
  - swap / fence control

- Observability Console
  - metrics stream
  - anomaly detection
  - history timelines
  - event correlation

- Tensor Inspector
  - shape / stride / device / dtype
  - active / shadow buffer
  - layout snapshots

- Version Graph
  - version chain
  - commit reasons
  - parent relationships
  - replayable history

- Toolchain Manager
  - SDK / version management
  - environment diagnostics
  - backend discovery
  - local and remote runtime checks

## Protocol Direction

The long-term architecture should be centered on a shared protocol layer so that Studio, Runtime, Agent, CLI, and SPTorch Core speak the same language.

Suggested protocol domains:

- event schema
- runtime command schema
- tensor snapshot schema
- model version schema
- hardware state schema
- deployment schema
- diagnostic schema

This keeps the IDE from being only a framework caller. Instead, it shares the same runtime truth with the native SPTorch ecosystem.

## Current State

The current repository already includes an early foundation:

- Tauri desktop shell
- Rust backend bridge
- live event streaming
- version commit tracking
- hardware fence simulation
- tensor snapshot display
- metrics visualization
- early AI IDE home information architecture

The next step is to move from a visualization demo to a real platform core:

- workspace model
- command bus
- task system
- runtime session manager
- shared protocol crate
- CLI toolchain
- plugin host

## Development

```powershell
npm ci
npm run test
cargo metadata --manifest-path src-tauri/Cargo.toml --no-deps
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
```

## Repository Layout

- `src/` - React frontend
- `src-tauri/` - Tauri backend, commands, and integration tests
- `src/components/` - dashboard and inspector panels
- `src/test/` - frontend tests

## SPTorch Dependency

Studio depends on the SPTorch ecosystem through Git dependencies:

```toml
sptorch-core-tensor = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
sptorch-live-evolution = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
sptorch-hal = { git = "https://github.com/sptorch/sptorch.git", branch = "main" }
```

## Next Milestones

1. Workspace and project model
2. Command bus and task system
3. Runtime session management
4. CLI toolchain
5. Deployment and rollback flow
6. Plugin architecture
7. Shared protocol crate

