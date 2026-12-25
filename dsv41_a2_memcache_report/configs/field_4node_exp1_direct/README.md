# 客户 A 环境 4 机 · 实验一：原生 Docker 直拉 + Standalone MemCache（400 GiB）

- **来源**：现场直拉脚本原件（仅将内网 IP 脱敏为 `<METASERVICE_IP>`）
- **实测成绩（256K, `c=32`, 900s）**：`882` 请求、`0` 错 · 吞吐 `72,261 tok/s` · TTFT Avg `4,127 ms` / P50 `3,752 ms` / P99 `11,480 ms` · ITL `48.51 ms` · Prefill HBM `13.9% / 13.2%` · MemCache `86.2% / 86.7%`

## 文件清单
- [run_dp_template_prefill.sh](./run_dp_template_prefill.sh)
- [run_dp_template_decode.sh](./run_dp_template_decode.sh)
- [mmc-local-standalone.conf](./mmc-local-standalone.conf)
- [mmc-local.conf](./mmc-local.conf)
- [meta.conf](./meta.conf)
