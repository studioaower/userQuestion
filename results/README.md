# 4 机 32 卡昇腾 800I A2 (910B3) 实测结果与全量日志归档目录

> **当前状态（2026-12-21 PST）**：4 机 32 卡 1:1 复现实验正在进行中（官方模型权重 `Eco-Tech/DeepSeek-V4.1-Flash-1017-w8a8` 152 文件 / 727.81 GiB 拉取中，RBG v0.8.0 与 `AISBench --mode agentx --dry-run` 已全部验收通过）。三组冷启动实测完成后，将把脱敏后的完整 `ais_bench` 结果文件、实际执行命令、`/metrics` 增量快照与关键日志上传至本目录。

## 规划归档结构（三组严格冷启动对照）

- `results/commands.md`：三组完整可复现执行命令（直拉启停、Motor RBG 部署、`ais_bench --mode agentx`、`/metrics` 增量采集与清缓存命令）。
- `results/exp1_direct_memcache/`：实验 1（原生 Docker 直拉 + Standalone MemCache）全量 `ais_bench` 产物（`agentx_summary.json`、`agentx_summary.csv`、`profile_export_aiperf.json/csv`、`manifest.json`、`execution_plan.redacted.json`、`agentx_summary.log`、P0/P1 `/metrics` 前后差值与脱敏引擎/Proxy/MemCache 日志）。
- `results/exp2_motor_memcache/`：实验 2（MindIE-Motor + MemCache，使用 `configs/motor_memcache/`）同规格全量产物与 Coordinator/Controller/kv-store/引擎日志。
- `results/exp3_motor_memcache_kv_affinity/`：实验 3（MindIE-Motor + MemCache + 纯 HBM KV 亲和，使用 `configs/motor_memcache_kv_affinity/`，严格单变量）同规格全量产物与 `kv-conductor` / Coordinator 路由日志。
