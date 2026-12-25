# 自测 4 机 `3.2.0` · Group A（复现崩盘对照组：控面混布 Prefill + 关 Render + `lw=0.3`）

- **实验目的**：在严格 4 机 `3.2.0` 镜像下完整复现现场“控面混布在 Prefill + 未显式开 Render + `load_weight=0.3`”的劣化/雪崩链路
- **关键配置特征**：无 `*_node_selector`、未配 `render_config`、`load_weight=0.3 / hit_rate_threshold=0.05`、无 `jemalloc` + `MF_HYBM_ENABLE_4K_PAGE=1`
- **实测结果**：**预热即崩溃**——`dispatch_to_p` 飙升至 **`7,801.8 ms`** → `httpx` 超时触发 Prefill `CircuitBreaker` 熔断（`failure #3`）→ `pd_hybrid.py` 降级打到 `FULL_DECODE_ONLY` Decode 节点 → 16 卡 EP `MoeDistributeDispatchV2` 死锁重启

## 文件清单
- [user_config.json](./user_config.json)
- [env.json](./env.json)
- [mmc-local-inprocess.conf](./mmc-local-inprocess.conf)
