# 自测 4 机 `3.2.0` · Group B（实验三 · 4 机控制面隔离 + KV 亲和 + Python Render，无 `jemalloc`）

- **实验目的**：在 Group C 基础上单变量开启 4 机控制面隔离下的 KV 亲和（防排队参数 `overlap_credit=0.15, load_weight=1.5, hit_rate_threshold=0.2`）+ 显式 `render_config (backend: "python")`
- **实测成绩（256K, `c=32`, 900s）**：`944` 请求、`0` 错 · 吞吐 `80,027 tok/s` · TTFT Avg `3,983 ms` / P50 `3,588 ms` / P99 `10,909 ms` · ITL `40.21 ms` · Prefill HBM `17.21%` / MemCache `86.46%`
- **为何略慢于 Group C**：`3.2.0` 单进程 Python Render 在高并发下触发 `24.8%` `RuntimeError: Already borrowed`，`dispatch_to_p` 均值达 `525 ms`，吃掉了 HBM 亲和省下的 `~230 ms`

## 文件清单
- [user_config.json](./user_config.json)
- [env.json](./env.json)
- [mmc-local-inprocess.conf](./mmc-local-inprocess.conf)
