# 套 4：实验三 · MindIE-Motor + MemCache + 纯 HBM KV 亲和（Rust Render + 防排队调优）（带 jemalloc（对照））

- **适用镜像**：`swr.cn-south-1.myhuaweicloud.com/ascendhub/mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12`
- **4 节点控制面隔离（必配）**：内置 `prefill_node_selector: {"motor-role": "prefill"}` 与 `decode/controller/coordinator/kv_pool/kv_conductor_node_selector: {"motor-role": "decode"}`，确保 2 台 Prefill 节点绝对干净、不被控制面抢核与 Engram 内存带宽；若有第 5 台独立 CPU 节点，只需将 4 个控制面 selector 改为 `{"motor-role": "control"}`。
- **打标命令（首次一次）**：`kubectl label node <P0> <P1> motor-role=prefill --overwrite && kubectl label node <D0> <D1> motor-role=decode --overwrite`
- **显式启用 Rust Render（解决 3.2.0 版本错配）**：`motor_coordinator_config.render_config` 显式写入 `{"enable": true, "backend": "rust", "endpoint": {"host": "127.0.0.1", "port": 8100}}`（避免新版 Deployer 拉起 `2/2` sidecar 但 `3.2.0` Coordinator 因未显式配置而默认 `enable=False` 空跑 Render）；需确保部署机 `examples/deployer/lib/generator/render.py` 已包含 `!1776` Rust Render 支持。
- **防排队 KV 亲和权重（适配 ~80ms 高速 MemCache）**：`mode=unified, overlap_credit=0.15, load_weight=1.5, hit_rate_threshold=0.2`，空闲/轻载吃满 HBM 亲和，忙时立即切给空闲 Prefill 从 MemCache 秒拉，杜绝为省 80ms 排队多等 1~2s。
- **jemalloc 路径**：`LD_PRELOAD=/root/.cache/libjemalloc.so.2`（需提前在 4 台业务节点宿主机 `/root/.cache/` 放入 Ubuntu 22.04 官方 `arm64` `libjemalloc.so.2` 并 `chmod 755`）。
