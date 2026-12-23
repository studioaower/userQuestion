# 套 4：实验三 · MindIE-Motor + MemCache + 纯 HBM KV 亲和（带 jemalloc 对照版）

- **适用镜像**：`swr.cn-south-1.myhuaweicloud.com/ascendhub/mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12`
- **与套 3 的唯一差异**：仅在 Prefill & Decode `env.json` 新增 `"LD_PRELOAD": "/root/.cache/libjemalloc.so.2"`（其余 `user_config.json`、`MF_HYBM_ENABLE_4K_PAGE=1`、`mmc-local-inprocess.conf` 100% 字节一致）。
- **与套 2 的唯一差异**：仅 4 项纯 HBM KV 亲和配置（严格单变量对照）。
- **前置要求**：确保 4 台业务节点 `/root/.cache/libjemalloc.so.2` 均已就位且 `chmod 755`（或薄镜像 `dpkg -i` 后将路径改为 `/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`）；严禁指向 CANN 自带 `libjemalloc.so`。
