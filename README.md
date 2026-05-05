# SPTorch Studio

Independent IDE repository for the SPTorch ecosystem. Studio consumes the framework through Git dependencies and focuses on observability, versioned tensors, live evolution, and hardware fence monitoring.

## Layout

- `src-tauri/`: Tauri 2 backend bridge and integration tests.
- Frontend: React + Tailwind + Vitest + ECharts + React Flow.

## Commands

```powershell
npm ci
npm run test
cargo metadata --manifest-path src-tauri/Cargo.toml --no-deps
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
```

## Framework Dependency

Studio depends on SPTorch through Git packages, for example:

```toml
sptorch-core-tensor = { git = "https://github.com/hjd92215202/sptorch.git", branch = "main" }
sptorch-live-evolution = { git = "https://github.com/hjd92215202/sptorch.git", branch = "main" }
sptorch-hal = { git = "https://github.com/hjd92215202/sptorch.git", branch = "main" }
```
