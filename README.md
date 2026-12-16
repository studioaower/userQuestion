# MindIE-Motor × vLLM-Ascend 实战排障与源码剖析手册库

在线访问地址（GitHub Pages）：**https://studioaower.github.io/userQuestion/**

## 页面导航

- **[index.html](https://studioaower.github.io/userQuestion/)** — **案例总导航门户首页**（支持深浅色主题同步切换，旧版 `#ch-1..#ch-8` 锚点自动跳转兼容）
- **[kv-affinity.html](https://studioaower.github.io/userQuestion/kv-affinity.html)** — **案例 01：开启纯 HBM KV 亲和（叠加 MemCache 池化）后 TTFT 与命中率无收益全解析**（共 8 章，含前置原理、14 行调度账本、交互式 `load_weight` 评分计算器、现场运维抓日志 SOP、`user_config.json` 修改原理与备份规范、`AISBench` 双表 1:1 还原与压测教程、2026 热门开源模型单 Token 显存速查表）
- **[aom-metrics.html](https://studioaower.github.io/userQuestion/aom-metrics.html)** — **案例 02：ModelArts AOM 自定义监控第 460 行 `second HELP line` 解析失败与 Motor `3.1.0 / 3.2.0 / 3.2.1` 跨版本源码排查指南**（共 7 章，含 `modelarts-metric-collector` 三路采集器与 Prometheus 规范前置上下文、群截图 OCR 1:1 还原、PD 分离五视图源码审计、跨版本 Commit 核查矩阵、免升镜像 `awk` 同名族流式归并管道、在线交互式 `expfmt` 格式校验器，以及 Bug 定性、源码 PR 修复补丁与 GitCode Issue 提单模板）
