# MindIE-Motor × vLLM-Ascend 0.30.0 纯 HBM KV 亲和（叠加 MemCache 池化）工程原理与实战排障指南

> 🌐 **在线访问地址（GitHub Pages）**：<https://studioaower.github.io/userQuestion/>

本仓库面向刚接手推理调度与缓存模块的工程师，使用平实、准确、零跳跃的工程语言，系统剖析“开启纯 HBM KV 亲和（叠加 MemCache 池化）后 TTFT `2.9s` / HBM 命中率 `20%` / 池化命中率 `73%` 与对照组完全一致”的底层根因与现场排障路径。

## 文档章节结构

1. **第一章：前置工程背景知识**
   - Prefill / Decode 与 PD 分离架构、`Instance` 与 `Endpoint (DP)` 进程模型，以及 Controller / Coordinator / `vllm-ascend` 职责分工；
   - 前缀缓存（Prefix Caching）、128-token Block 粒度、LRU 淘汰机制，本地 NPU HBM（L1）与跨节点全局共享 MemCache（L2）的两级连续查找顺序，以及 **MemCache 与 `vllm-ascend` `BlockPool` 的 HBM 管理权边界**；
   - `load_balance` 与 `kv_cache_affinity` 调度机制、KV Conductor 事件订阅与 `unified` 综合代价评分公式。
2. **第二章：客户对照实验背景与核心疑问还原**
3. **第三章：客户截图日志逐字段详解 & 双日志排障速查**
   - 截图日志全字段工程释义（为何 `policy` 按单请求自动回退、为何纯 HBM 亲和下 `cpu(dram)=0` 属正常预期、为何版本号显示 `3.1.0`）；
   - `Coordinator` 日志 vs `KV Conductor` 日志职责分工与必查关键字对比表；
   - **《KV Conductor 7 种日志现象排障速查表》**（覆盖 `worker registered`、`ZMQ connect failed`、`block_size_mismatch`、`total_blocks=0`、CPU 打满熔断等 7 类现场表现）。
4. **第四章：零收益两大工程根因 & 交互式 `load_weight` 评分计算器**
   - 根因一：Coordinator 在途负载记账未扣减 MemCache 73% 免算命中，默认 `load_weight=1.0` 下 14/14 条请求选点与 `load_balance` 100% 重合（附交互式滑块计算器与 14 行账本零误差折叠表）；
   - 根因二：高峰期 `30k~59k` 长请求秒级触发 HBM 空闲窗口 LRU 淘汰（20% 高频公共前缀已在各 DP HBM 同质常驻），且单 DP 10 万+ 在途排队主导 2.9s TTFT。
5. **第五章：现场运维实操手册（找容器、抓日志、查接口、改配置生效）**
   - K8s / Docker / 裸机独立部署快速定位；
   - 4 种抓日志与容器内查接口方法（`kubectl logs --since=1h` 导出、`examples/deployer/show_log.sh` 与 `log_config.ini` `name_space` 防坑、`/root/ascend/log` 落盘目录树、`kubectl exec` 直查 `127.0.0.1:13333/workers` 与 `/metrics`）；
   - `--update_config` 热更新白名单边界（**修改配置前宿主机与 K8s `motor-config`/RBG 双备份、JSON 语法校验、五大防坑自检与 10 秒回滚 SOP**，在线热开 Coordinator `DEBUG` 日志 vs `load_weight` / `PYTHONHASHSEED=0` / `--update_instance_num` 生效方式与 `kv-conductor` 重启联动规则）；
   - **KV Conductor 开启 `RUST_LOG=info,kv_conductor=debug/trace` 深度抓包定位完整 5 步闭环**（含模块限定防刷屏、重启后 `/workers` 补注册检查、`env.json` 与独立部署写法、以及 `stored tokens` vs `conductor query tokens` / `event_parsed` / `query profile` / `tree miss at root` 判读表）。
6. **第六章：四大配置排查清单（附标准 JSON）& 导师汇报 / 客户答复模板**
7. **第七章：现网配置复盘与定量结案专章**
   - `user_config.json` 3 个查看路径与必看 5 项；
   - 客户现网 `user_config.json` / `env.json` 逐项审阅与每一处修改的底层工程原理（`load_weight: 0.1`、`hit_rate_threshold: 0.05`、`re_register_interval_sec: 30`、`DP=4, TP=4` 典配释放 HBM 容量及跨双 Pod `5557/5558` ZMQ 端口对齐结论）；
   - 原装 `mindie-motor:3.2.0-vllm_ascend0.30.0`（`8dc4d50b`）镜像回退高危预警（无 `rbg` 模式、无 11 月新一代故障自恢复、`DeepSeek-V4.1-Flash` `TP=8` 引擎兼容缺口）；
   - `AISBench` 压测表破译（揭秘 `73.47%` 9 位数分母 `154,868,755` 混入 Decode 侧 `86,043,540` Mooncake P→D 传输，真实 Prefill 池化增量 `32.22%`、总复用上限 `52.25%`）与 `AgentX` 多轮 Agent 标准压测集指南；
   - `DeepSeek-V4.1-Flash` 800I A2 单卡 `5GB HBM` 三级真实容量与 LRU 存活时间精算，以及 **《2026 热门开源模型（`DeepSeek-V4.1-Flash 1017/1214`、`DeepSeek-V4-Flash 0731`、`Qwen3.5 / 3.6 / 3.8` 系列）单 Token KV Cache 显存占用速查表》**。
8. **第八章：AISBench 压测全景指南与量化收益预估**
   - 客户 `AISBench` 终端原生双表（`Performance Parameters` 10 列 × 7 行 + `Common Metric` 3 列 × 17 行）1:1 完整还原与指标导读（均值 vs 分位数、`dspark` 投机解码下 `TPOT 28.5ms` vs `ITL 117.8ms` 4.13 倍关系、利特尔法则等）；
   - `AISBench` 源码安装（GitHub / Gitee 镜像）、压测前 4 条硬性避坑红线（严禁正式压测携带 `--debug`）、`VLLMCustomAPIChatStream` 流式配置与三种标准压测命令（原生流式 / `--mode agentx` 多轮轨迹 / `aisbench_auto_tools_prefix` 可控前缀压测）；
   - 换用多轮 `AgentX` 数据集后“不改配置文件 vs 修改调度参数 vs 完整官方 A2 `DP=4, TP=4` 典配优化” 4 档量化收益预估矩阵。

## 本地预览

纯静态 HTML + CSS + 原生 JS（零外部构建依赖，全平台响应式居中双栏布局）：

```bash
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080
```
