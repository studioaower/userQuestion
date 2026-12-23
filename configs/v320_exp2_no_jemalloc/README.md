# 套 1：实验二 · MindIE-Motor + MemCache 池化（无 jemalloc · 官方 3.2.0 零改造推荐版）

- **适用镜像**：`swr.cn-south-1.myhuaweicloud.com/ascendhub/mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12`
- **4 节点控制面隔离（必配）**：内置 `prefill_node_selector: {"motor-role": "prefill"}` 与 `decode/controller/coordinator/kv_pool_node_selector: {"motor-role": "decode"}`，确保 2 台 Prefill 节点绝对干净、不被控制面抢核与 Engram 内存带宽；若有第 5 台独立 CPU 节点，只需将 4 个控制面 selector 改为 `{"motor-role": "control"}`。
- **打标命令（首次一次）**：`kubectl label node <P0> <P1> motor-role=prefill --overwrite && kubectl label node <D0> <D1> motor-role=decode --overwrite`
- **调度策略**：`prefill_scheduler_type = "load_balance"`，`decode_scheduler_type = "load_balance"`，`num_workers = 4`。
- **零依赖启动**：不配置 `LD_PRELOAD`，双端已配置 `MF_HYBM_ENABLE_4K_PAGE=1`；部署前建议清理旧 RBG 并在 4 台业务节点执行 `echo 3 > /proc/sys/vm/drop_caches` 优先命中 2 MiB 大页。
