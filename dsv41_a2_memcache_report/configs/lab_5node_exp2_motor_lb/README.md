# 自测 5 机 · 实验二：MindIE-Motor + MemCache 池化（`load_balance`）

- **硬件与拓扑**：4 台引擎机（910B3, HDK `26.1.1`）+ 第 5 台独立控制面/压测机；`MindIE-Motor master (d9183c8f)` + RBG `v0.8.0`
- **关键参数**：`prefill_scheduler_type = "load_balance"`、有 `libjemalloc.so.2`、无 Render、InProcess MemCache `12GB × 32 = 384 GiB`
- **实测成绩（256K, `c=32`, 900s）**：`970` 请求、`0` 错 · 吞吐 `82,906 tok/s`（相对直拉 `+10.9%`）· TTFT Avg `3,842 ms` / P50 `3,303 ms` / P99 `15,011 ms` · ITL **`37.91 ms`** · Prefill HBM `15.75%` / MemCache `86.65%`

## 文件清单
- [user_config.json](./user_config.json)
- [env.json](./env.json)
- [mmc-local-inprocess.conf](./mmc-local-inprocess.conf)
