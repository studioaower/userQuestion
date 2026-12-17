# MindIE-Motor 纯池化进阶调优最优版（`configs/pack2_v2_tuned/`）

## 适用目标
在不改动 DP/TP 并行拓扑、不开 KV 亲和的前提下，通过释放 Prefill 显存上限与收敛激进批处理预留，进一步提升纯池化场景的 HBM 常驻容量与长尾稳定性。

## 核心改动清单（相对 MindIE-Motor 纯池化零劣化对齐版）
1. Prefill `gpu_memory_utilization`: `0.90 → 0.95`（单卡额外释放约 3.2 GiB HBM 给 KV Cache）。
2. Prefill `max-num-batched-tokens`: `16384 → 8192`、`max-num-seqs`: `256 → 64`（降低启动期激活值与通信 Buffer 预留，进一步减少 HBM 挤占）。
3. Prefill & Decode 环境变量开启 `TASK_QUEUE_ENABLE: 1`，降低昇腾任务下发调度开销。
