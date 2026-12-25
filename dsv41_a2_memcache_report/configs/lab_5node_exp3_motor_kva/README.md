# 我方 5 机 · 实验三：MindIE-Motor + MemCache + KV 亲和（Rust Render）

- **硬件与拓扑**：4 台引擎机（910B3, HDK `26.1.1`）+ 第 5 台独立控制面/压测机；`MindIE-Motor master (d9183c8f)`（内置修复版 Rust Render，分词 `~67 ms`、0 次 `Already borrowed`）
- **与实验二唯一差异**：仅开启 `prefill_scheduler_type = "kv_cache_affinity"`、`kv_affinity (mode=unified, load_weight=0.3, hit_rate_threshold=0.05)`、`kv-events-config` 与 `kv_conductor_config`；`env.json` 与 `mmc-local-inprocess.conf` 字节级一致
- **实测成绩（256K, `c=32`, 900s）**：`969` 请求、`0` 错 · 吞吐 **`83,152 tok/s`** · TTFT Avg **`3,561 ms`**（比实验二 `-7.3%`）/ P50 **`2,959 ms`**（`-10.4%`）/ P99 `16,026 ms` · ITL `38.55 ms` · Prefill HBM **`24.29%`** / MemCache `86.09%`

## 文件清单
- [user_config.json](./user_config.json)
- [env.json](./env.json)
- [mmc-local-inprocess.conf](./mmc-local-inprocess.conf)
