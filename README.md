# MindIE-Motor × vLLM-Ascend 0.30.0 纯 HBM KV 亲和（叠加 MemCache 池化）实战诊断手册

> 🌐 **在线交互式站点（GitHub Pages）**：<https://studioaower.github.io/userQuestion/>

本仓库是一个**零外部构建依赖、纯静态（HTML + CSS + 原生 JS）**的交互式技术剖析与实战排障指南，专门针对线上客户典型反馈场景打造：

- **压测对照现场**：对照组（单独开启 MemCache 池化，`load_balance`）vs 实验组（开启 MemCache 池化 + **纯 HBM (L1) KV 亲和**，`kv_cache_affinity`），重放高峰期 1 小时流量后，**TTFT `2.9s` / HBM 命中率 `20%` / 池化命中率 `73%`** 完全一致。
- **版本精确定位**：推理引擎 `vllm-ascend 0.30.0`；Coordinator 日志 `[scheduler_client.py:2085]` 唯一锁定 `2026-11-27 ~ 2026-12-04` 构建窗口（`master: 61e5afe7..0476b98e~1` / `MindIE-Motor 3.3.0b2`，解释为何 `motor/__init__.py` 显示 `3.1.0`；纯 HBM 亲和下 `cpu(dram)=0` 属完全正常现象）。

---

## 📚 站点五大核心模块

1. **模块一：一分钟全局总览 & 汇报速查（新人定心丸）**
   - A/B 实验对照还原、代码版本指纹铁证，以及带**一键复制**的“向导师汇报 3 句话核心摘要”。
2. **模块二：架构与缓存流向图解**
   - 内联高清 SVG 全链路图解（Coordinator & Render → KV Conductor 前缀树 → External LB `--data-parallel-rank` 专属端口直连 → `vllm-ascend` L1 HBM `BlockPool` 20% 命中 → L2 `AscendStoreConnector` 全局 MemCache 池 73% 命中并回填 HBM APC → 30k~59k 大请求秒级 LRU 冲刷），通俗解答四大日志与指标疑惑。
3. **模块三：14 行截图日志逐行精算解剖 & 交互式 `load_weight` 调度模拟器**
   - IEEE-754 浮点零误差还原全部 14 行 SHM 双端账本 `(load0, load1)`、快路径公式 `1.025*L0 + 0.025*L1` 与第 5 行 CAS 冲突重试 `combined` 公式、8 处截图 OCR 识别误差勘误标签；揭示 **14/14 条（100%）请求选点与纯 `load_balance` 完全重合**的惊人事实。
   - **原生 JS 交互式 `load_weight` 调度模拟器**：拖动滑块实时观测 `DP 2-0` 与 `DP 2-1` 的 Unified Score 分段条形图与赢家翻转临界点。
4. **模块四：四大配置排查清单（含标准配置代码块，一键复制）**
   - `scheduler_config.kv_affinity`（`load_weight: 0.1, hit_rate_threshold: 0.05`）、Prefill 实例/DP `/workers` 拓扑与端口核查、全引擎容器 `PYTHONHASHSEED=0`、Render 分词一致性（含 `/v1/messages` 边界）及 `kv-conductor` 容器 CPU Limit（规避 `DONTWAIT` 订阅线程争抢熔断）。
5. **模块五：客户沟通实战手册**
   - 一键复制发给客户的标准专业答复话术 + 3 项极简信息采集命令 + 交互式过滤“返回结果对号入座排障决策表”。

---

## 🚀 本地预览

无需安装任何依赖，直接用浏览器打开 `index.html` 或启动本地静态文件服务：

```bash
python3 -m http.server 8080
# 浏览器访问 http://localhost:8080
```
