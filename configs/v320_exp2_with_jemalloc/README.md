# 套 2：实验二 · MindIE-Motor + MemCache 池化（带 jemalloc 对照版）

- **适用镜像**：`swr.cn-south-1.myhuaweicloud.com/ascendhub/mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12`
- **与套 1 的唯一差异**：仅在 Prefill & Decode `env.json` 新增 `"LD_PRELOAD": "/root/.cache/libjemalloc.so.2"`（其余 `user_config.json`、`MF_HYBM_ENABLE_4K_PAGE=1`、`mmc-local-inprocess.conf` 100% 字节一致）。
- **前置要求**：
  - 默认路径 `/root/.cache/libjemalloc.so.2` 复用 RBG 默认挂载的宿主机 `/root/.cache`：请确保 4 台业务节点宿主机 `/root/.cache/libjemalloc.so.2` 均为 Ubuntu 22.04 官方 `libjemalloc2`（`arm64` 约 `423 KB`，权限 `chmod 755`）。
  - 若改为在离线薄镜像内通过 `dpkg -i libjemalloc2_*.deb` 安装，请把 `LD_PRELOAD` 改为 `/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`。
  - **严禁**把 `LD_PRELOAD` 指向 CANN 内置的 `/usr/local/Ascend/.../libjemalloc.so`（与 vLLM/glibc 动态加载不兼容）。
