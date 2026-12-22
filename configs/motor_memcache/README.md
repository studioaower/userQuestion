# 配置套 1：MindIE-Motor + MemCache 池化（`motor_memcache`）

面向 **4 机 32 卡昇腾 800I A2 (910B3 64 GiB) + RBG (`deploy_mode: "rbg"`) + `DeepSeek-V4.1-Flash-1017-w8a8`**，用于与「原生 Docker 直拉 + Standalone MemCache」做零劣化基线验收，并作为配置套 2（开启 KV 亲和）的严格单变量对照组。

## 文件清单
- `user_config.json`：完整 4 机 32 卡 RBG 配置（`P: DP2×TP8, gpu_mem=0.9, max-num-batched-tokens=16384, max-num-seqs=256`；`D: DP8×TP2`；Coordinator `num_workers=4` + `load_balance`；不含 `kv-events-config` 与 `kv_conductor_config`）。
- `env.json`：开启 `MOTOR_ENABLE_IPC_HOST=1`（Pod `hostIPC: true` 对齐大 `/dev/shm`），P/D 均显式配置 `LD_PRELOAD=/usr/local/Ascend/cann/aarch64-linux/lib64/libjemalloc.so`（官方 `3.2.0-vllm_ascend0.30.0` 镜像 CANN 目录内置 `jemalloc 5.3.0`，免重打镜像直接生效）与直拉全量 HCCL/NPU 环境变量（**与配置套 2 字节级完全一致**）。
- `mmc-local-inprocess.conf`：覆盖 `examples/deployer/startup/roles/kv_store_backends/memcache/mmc-local-inprocess.conf`，配置 `protocol = device_rdma`、`dram.size = 12GB`（8 卡 × 12GB = 96GB/机，对齐直拉 Standalone 100GB/机）、`log_level = error`（**与配置套 2 字节级完全一致**）。

## 部署前确认项
1. 按实际环境修改 `user_config.json` 中的 `image_name`、`weight_mount_path` 与 `engine_config.model`（模型务必使用官方 `Eco-Tech/DeepSeek-V4.1-Flash-1017-w8a8`）。
2. 官方 `mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12` 镜像已内置 `/usr/local/Ascend/cann/aarch64-linux/lib64/libjemalloc.so`（`jemalloc 5.3.0`），无需补装 `.deb` 或重打镜像；如使用其他自定义镜像，请核对 `LD_PRELOAD` 指向的 `.so` 路径实际存在。
3. 先创建目标命名空间：`kubectl create namespace mindie-motor`，再运行 `python3 deploy.py --user_config_path ... --env_config_path ...`。
