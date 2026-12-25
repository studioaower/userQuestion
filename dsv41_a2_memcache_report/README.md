# DeepSeek-V4.1-Flash（Atlas 800I A2 · 4 机 32 卡）MindIE-Motor + MemCache + KV 亲和全量复现、对比复盘与启动故障定位报告

- **报告时间**：`2026-12-24 22:49 PST`（美国旧金山时间）
- **适用场景**：Atlas 800I A2（4 机 32 卡，2P + 2D）部署 `DeepSeek-V4.1-Flash-1017-w8a8`（MindIE-Motor `3.2.0` / `master` + `vllm-ascend 0.30.0` + `MemCache 1.3.0` + KV 亲和）
- **配置查看方式**：为保持主文清爽易读，本文**不堆砌大段配置文件**；自测 7 组与业务现场 5 组实验的完整配置（每组含 `user_config.json`、`env.json`、`mmc-local-inprocess.conf` 或直拉脚本）均已归档在 [`configs/`](./configs/README.md)，点击下表链接即可一键跳转查看。
- **透明与脱敏说明**：全部数据来自真实 32 卡 NPU 零 Mock 压测与原始日志核验；所有内网 IP、宿主机名、人员姓名、头像与群聊标题均已脱敏处理；两地硬件/驱动/部署差异均在第 1 节如实明示。

---

## 核心结论速览（30 秒看懂）

1. **此前业务现场实验一 / 二 / 三的 MemCache 全部成功拉起并正常工作**：不仅 MetaService 实测上报了 `192 GiB / 2 台 Decode`（即 `12 GB/卡 × 8 卡/机`）已注册 DRAM 容量，现场 Prefill 日志也实测出 **`85.4% ~ 86.7%` 外部前缀缓存命中率**与 `~80 ms` 池读耗时（见第 3.3 节与聊天记录实证）。
2. **现场实验二/三 TTFT 相对直拉劣化的三大真实元凶**：① 4 机未配 `*_node_selector` 导致控制面混布在 Prefill 物理机抢 CPU 与 Engram 206 GiB 主机内存带宽；② `3.2.0` 镜像缺少 `libjemalloc.so.2` 且四机非共享盘未分发，导致 `LD_PRELOAD` 失效；③ `3.2.0` 未显式开 Render 且 `kv_affinity` 权重偏激进（`load_weight=0.3`）。
3. **为什么 KV 亲和命中率明明涨了，但在 4 机 `3.2.0` 上总 TTFT 反而不如负载均衡**：KV 亲和本身**真实生效**（HBM 命中率从 `13.6%` 涨到 `20.7%~24.3%`），但在 `3.2.0` 版本上存在两笔高额“门票费”——① 单进程 Python Render 在高并发下频繁抛 `RuntimeError: Already borrowed`，把调度开销拉高到 `525 ms`；② 静态权重缺乏自适应，在高速 `80 ms` MemCache 兜底下容易触发排队。升级到修复 Rust Render（`~67 ms`、0 报错）的 `Motor master`（`>= 3.3.0` 路线）后，**TTFT Avg 立刻降到 `3,561 ms`（`-7.3%`）、P50 降到 `2,959 ms`（`-10.4%`），全面反超实验二与直拉**。
4. **现场后续排查「MemCache 初始化起不来 + 采集 core dump 为空」的日志法医结论**：核对 2,162 行现场 Decode 启动失败日志后发现，`protocol = device_rdma`、`ConfigStore (:50089)`、`smem_init`、`hybm_init` 与 `OpenDevice` **全部成功**；真正导致 4 个 Worker 在 `08:25:01` / `08:25:04` **零报错、零 traceback、零 Segfault 静默死亡（`exit code: None`）**的头号嫌疑，是 `mmc-local-inprocess.conf` 将单 Worker `dram.size` 设为 **`50GB`（单台 8 卡 Decode 节点一次性锁 `400 GiB` DRAM）**，叠加 Decode 自身 `206 GiB` Engram 锁页内存，撞上该节点加载权重前仅剩 **`661.41 GiB` 的 Available RAM**，触发 Linux 内核 / cgroup **OOM Killer (`SIGKILL`)**（被 `SIGKILL` 杀死的进程不会生成 core dump）。

---

## 一、自测环境与业务现场环境全景对照（含完整版本号与差异声明）

> 严格遵守**不虚报“全对齐”**原则：逐项核验芯片子型号、NPU 驱动、MindCluster、MMC、镜像、拓扑与 `jemalloc` 状态，所有差异全部透明列出。

| 核验维度 | 自测 5 机基线环境（Exp 1/2/3） | 自测严格 4 机 `3.2.0` 复现环境（Group A/B/C & MultiDep） | 业务现场 4 机环境 | 对齐判定 |
| :--- | :--- | :--- | :--- | :---: |
| **硬件与芯片** | Atlas 800I A2 · 8× Ascend **`910B3`** / 机 (`aarch64`) | Atlas 800I A2 · 8× Ascend **`910B3`** / 机 (`aarch64`) | Atlas 800I A2 · 8× Ascend **`910B4`** / 机 (`aarch64`) | **⚠️ 芯片子型号不同（不直接跨机比绝对 ms，只比同机相对变化率）** |
| **NPU 驱动（HDK）** | **`26.1.1`** | **`26.1.1`** | **`25.5.2`** | **⚠️ 驱动版本不同** |
| **OS / 内核 / 页大小** | Ubuntu 22.04.4 · Linux `5.15.0-94-generic` · `4KB` | Ubuntu 22.04.4 · Linux `5.15.0-94-generic` · `4KB` | Ubuntu 22.04 · `aarch64` · 四机**非共享本地盘** | 基本一致（注意非共享盘） |
| **K8s / 容器运行时** | K8s `v1.28.15` · `containerd 2.2.1` | K8s `v1.28.15` · `containerd 2.2.1` | 离线无外网 K8s 集群（无 GDB，`kubectl logs` 受限） | 网络与运维条件不同 |
| **MindCluster / 调度器** | `volcano-npu_v26.3.0` · RBG `v0.8.0` | `volcano-npu_v26.3.0` · RBG `v0.8.0` / `multi_deployment` | MindCluster **`v26.0.0`**（RBG / `multi_deployment`） | **⚠️ MindCluster 小版本不同** |
| **CANN / Python / PyTorch** | CANN **`9.2.1`** · Python `3.12.16` · `torch 2.10.0` / `torch_npu 2.10.0.post7` · `transformers 5.14.1` | 同左（镜像内完全一致） | 同左（同一官方发布镜像内完全一致） | **✅ 100% 一致** |
| **vLLM / vLLM-Ascend** | `vllm 0.30.0` · `vllm-ascend 0.30.0` | `vllm 0.30.0` · `vllm-ascend 0.30.0` | `vllm 0.30.0` · `vllm-ascend 0.30.0` | **✅ 100% 一致** |
| **MemCache / MemFabric** | `memcache_hybrid 1.3.0` · `memfabric_hybrid 1.3.0` · `mooncake-transfer-engine 0.3.13` | 同左 | `memcache_hybrid 1.3.0` · `memfabric_hybrid 1.3.0`（日志实证 commit `9dc22e2a`） | **✅ 100% 一致** |
| **MindIE-Motor 镜像** | `MindIE-Motor master (d9183c8f)`（含修复版 Rust Render） | 官方 `mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12`<br>Digest `sha256:3bbd0d99...` | 同款官方 `3.2.0-vllm_ascend0.30.0` 镜像 | **✅ 4 机复现组 100% 一致** |
| **算力拓扑（P / D）** | 2P（`DP2×TP8, EP`）+ 2D（`DP8×TP2, EP`）= 32 卡 | 2P（`DP2×TP8, EP`）+ 2D（`DP8×TP2, EP`）= 32 卡 | 2P（`DP2×TP8, EP`）+ 2D（`DP8×TP2, EP`）= 32 卡 | **✅ 100% 一致** |
| **物理节点与控制面拓扑** | **5 机**（第 5 机独立跑控制面 + 压测） | **严格 4 机**：Group A 混布 Prefill；Group B/C/MultiDep 用 6×`node_selector` 隔离至 Decode | **4 机**：实验二/三初期混布 Prefill，后期改隔离配置但未跑完压测 | **✅ Group A/B/C/MultiDep 严格对齐 4 机** |
| **`libjemalloc.so.2`** | `libjemalloc2 5.2.1`（容器内置） | Group A/B/C 无；MultiDep 组挂载 `/root/.cache/libjemalloc.so.2`（`432,784 B`，SHA-256 `6fa9db2a...`，`jemalloc_maps=4`） | 实验一有效；实验二/三因 `3.2.0` 镜像缺失该 `.so` 且四机非共享盘导致未生效；后期补拷至 4 机 `/root/.cache/` | **✅ 已闭环验证** |
| **模型与压测数据集** | `DeepSeek-V4.1-Flash-1017-w8a8`（152 文件，`727.81 GiB`）· `cc-traces-weka-062126-256k`（900s, `c=32`） | 同左 | 同左（同一离线镜像 `dsv41-agentx-bench:v1`） | **✅ 100% 一致** |

---

## 二、全部实验配置文件一键跳转索引（自测 7 组 + 现场 5 组）

> 点击任意链接即可直达对应实验的完整配置文件（Motor 实验统一为 **`user_config.json` + `env.json` + `mmc-local-inprocess.conf`** 三件套；直拉实验为 Prefill/Decode 启动脚本 + MemCache 三件套）。完整目录说明见 [`configs/README.md`](./configs/README.md)。

### 2.1 自测环境配置（7 组）

| 实验组 | 核心拓扑与变量 | 配置文件一键跳转 |
| :--- | :--- | :--- |
| **自测 5 机 · 实验一（直拉）** | 4 机引擎 + 独立压测 · Standalone `400 GiB` · 有 `jemalloc` | [说明](./configs/lab_5node_exp1_direct/README.md) · [Prefill](./configs/lab_5node_exp1_direct/run_dp_template_prefill.sh) · [Decode](./configs/lab_5node_exp1_direct/run_dp_template_decode.sh) · [mmc-standalone](./configs/lab_5node_exp1_direct/mmc-local-standalone.conf) · [mmc-local](./configs/lab_5node_exp1_direct/mmc-local.conf) |
| **自测 5 机 · 实验二（纯池化）** | 5 机独立控面 · `Motor master` · `load_balance` · 有 `jemalloc` | [说明](./configs/lab_5node_exp2_motor_lb/README.md) · [user_config.json](./configs/lab_5node_exp2_motor_lb/user_config.json) · [env.json](./configs/lab_5node_exp2_motor_lb/env.json) · [mmc-local-inprocess.conf](./configs/lab_5node_exp2_motor_lb/mmc-local-inprocess.conf) |
| **自测 5 机 · 实验三（KV 亲和）** | 5 机独立控面 · `Motor master` + **Rust Render (`~67ms`)** · 有 `jemalloc` | [说明](./configs/lab_5node_exp3_motor_kva/README.md) · [user_config.json](./configs/lab_5node_exp3_motor_kva/user_config.json) · [env.json](./configs/lab_5node_exp3_motor_kva/env.json) · [mmc-local-inprocess.conf](./configs/lab_5node_exp3_motor_kva/mmc-local-inprocess.conf) |
| **自测 4 机 `3.2.0` · Group A（复现崩盘）** | **4 机混布 Prefill** · 关 Render · `lw=0.3` · 无 `jemalloc` | [说明](./configs/lab_4node_320_groupA_mixed_crash/README.md) · [user_config.json](./configs/lab_4node_320_groupA_mixed_crash/user_config.json) · [env.json](./configs/lab_4node_320_groupA_mixed_crash/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_groupA_mixed_crash/mmc-local-inprocess.conf) |
| **自测 4 机 `3.2.0` · Group C（实验二最优）** | **4 机隔离 Decode** · `load_balance` · 关 Render · 无 `jemalloc` | [说明](./configs/lab_4node_320_groupC_isolated_exp2/README.md) · [user_config.json](./configs/lab_4node_320_groupC_isolated_exp2/user_config.json) · [env.json](./configs/lab_4node_320_groupC_isolated_exp2/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_groupC_isolated_exp2/mmc-local-inprocess.conf) |
| **自测 4 机 `3.2.0` · Group B（实验三 PyRender）** | **4 机隔离 Decode** · KV 亲和（防排队）+ **PyRender (`525ms`)** · 无 `jemalloc` | [说明](./configs/lab_4node_320_groupB_isolated_exp3/README.md) · [user_config.json](./configs/lab_4node_320_groupB_isolated_exp3/user_config.json) · [env.json](./configs/lab_4node_320_groupB_isolated_exp3/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_groupB_isolated_exp3/mmc-local-inprocess.conf) |
| **自测纯 4 机 `3.2.0` · MultiDep + jemalloc** | **严格纯 4 机（压测在 Decode）** · 原版 `multi_deployment` + `PyRender(launch_args)` + **`jemalloc`（无 4K 兜底）** | [说明](./configs/lab_4node_320_multidep_jemalloc_exp3/README.md) · [user_config.json](./configs/lab_4node_320_multidep_jemalloc_exp3/user_config.json) · [env.json](./configs/lab_4node_320_multidep_jemalloc_exp3/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_multidep_jemalloc_exp3/mmc-local-inprocess.conf) |

### 2.2 业务现场环境配置（5 组）

| 实验组 | 核心拓扑与变量 | 配置文件一键跳转 |
| :--- | :--- | :--- |
| **现场 4 机 · 实验一（直拉）** | 4 机 910B4 · 原生直拉 + Standalone `400 GiB` · 有 `jemalloc` | [说明](./configs/field_4node_exp1_direct/README.md) · [Prefill](./configs/field_4node_exp1_direct/run_dp_template_prefill.sh) · [Decode](./configs/field_4node_exp1_direct/run_dp_template_decode.sh) · [mmc-standalone](./configs/field_4node_exp1_direct/mmc-local-standalone.conf) · [mmc-local](./configs/field_4node_exp1_direct/mmc-local.conf) |
| **现场 4 机 · 实验二（纯池化）** | **4 机混布 Prefill** · `3.2.0` RBG · `load_balance` · 无有效 `jemalloc` | [说明](./configs/field_4node_exp2_motor_lb/README.md) · [user_config.json](./configs/field_4node_exp2_motor_lb/user_config.json) · [env.json](./configs/field_4node_exp2_motor_lb/env.json) · [mmc-local-inprocess.conf](./configs/field_4node_exp2_motor_lb/mmc-local-inprocess.conf) |
| **现场 4 机 · 实验三（KV 亲和）** | **4 机混布 Prefill** · `3.2.0` RBG · KV 亲和 (`lw=0.3`) · 关 Render · 无 `jemalloc` | [说明](./configs/field_4node_exp3_motor_kva/README.md) · [user_config.json](./configs/field_4node_exp3_motor_kva/user_config.json) · [env.json](./configs/field_4node_exp3_motor_kva/env.json) · [mmc-local-inprocess.conf](./configs/field_4node_exp3_motor_kva/mmc-local-inprocess.conf) |
| **现场 4 机 · 最终隔离优化版** | **4 机隔离 Decode** · 原版 `multi_deployment` + 6×`node_selector` + `PyRender(launch_args)` + `jemalloc` | [说明](./configs/field_4node_exp3_isolated_multidep/README.md) · [user_config.json](./configs/field_4node_exp3_isolated_multidep/user_config.json) · [env.json](./configs/field_4node_exp3_isolated_multidep/env.json) · [mmc-local-inprocess.conf](./configs/field_4node_exp3_isolated_multidep/mmc-local-inprocess.conf) |
| **现场后续其他支撑 · 启动失败定位** | 2,162 行 Decode 失败日志还原：`dram.size=50GB`（`400 GiB/机`）+ `Available RAM 661.41 GiB` + `ulimit -n=1024` | [说明](./configs/field_other_support_decode_oom_50gb/README.md) · [mmc.observed.conf](./configs/field_other_support_decode_oom_50gb/mmc-local-inprocess.observed.conf) · [decode_args.observed.json](./configs/field_other_support_decode_oom_50gb/decode_args.observed.json) · [env.observed.json](./configs/field_other_support_decode_oom_50gb/env.observed.json) |

---

## 三、核心实验数据全景对比与理论证明

> 全部实验均采用同一套 **256K 轨迹集（`semianalysisai/cc-traces-weka-062126-256k`）、`concurrency=32`、时长 `900s`**，报错率除 Group A 崩盘复现组外均为 `0.00%`。

### 3.1 表 1：自测 5 机（独立控制面 · `910B3`）实验一 / 二 / 三对比

| 实验组（点击查看配置） | 引擎 / 调度 / Render | 请求数 | 总吞吐 (`tok/s`) | TTFT Avg | TTFT P50 | TTFT P99 | ITL Avg (`P50`) | Prefill HBM / MemCache / 综合 |
| :--- | :--- | :---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **[Exp 1 · 原生直拉](./configs/lab_5node_exp1_direct/)** | `vllm 0.30.0` + Standalone 400G · 有 `jemalloc` | `908` | `74,764` | `3,690 ms` | `3,174 ms` | `12,852 ms` | `46.14 (46.16) ms` | `15.04%` / `86.51%` / `88.5%` |
| **[Exp 2 · Motor 纯池化](./configs/lab_5node_exp2_motor_lb/)** | `Motor master` + `load_balance` · 有 `jemalloc` | `970` | `82,906` (`+10.9%`) | `3,842 ms` | `3,303 ms` | `15,011 ms` | **`37.91 (37.17) ms`** | `15.75%` / `86.65%` / `88.8%` |
| **[Exp 3 · Motor + KV 亲和](./configs/lab_5node_exp3_motor_kva/)** | `Motor master` + **Rust Render (`~67ms`)** · 有 `jemalloc` | `969` | **`83,152`** (`+11.2%`) | **`3,561 ms`** (`-7.3%`) | **`2,959 ms`** (`-10.4%`) | `16,026 ms` | `38.55 (38.09) ms` | **`24.29%`** / `86.09%` / **`89.5%`** |

### 3.2 表 2：自测严格 4 机（官方 `3.2.0` 镜像 · `910B3`）复现实验对比

| 实验组（点击查看配置） | 控制面位置 & `jemalloc` | 调度 & Render | 请求数 | 总吞吐 (`tok/s`) | TTFT Avg | TTFT P50 | TTFT P99 | ITL Avg (`P50`) | Prefill HBM / MemCache |
| :--- | :--- | :--- | :---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **[Group A · 复现崩盘](./configs/lab_4node_320_groupA_mixed_crash/)** | **混布在 Prefill** · 无 `jemalloc` | `kv_affinity (lw=0.3)` + **关 Render** | **预热崩溃** | — | — | — | — | — | `dispatch_to_p` 飙至 `7,802 ms` 触发熔断死锁 |
| **[Group C · 4 机实验二](./configs/lab_4node_320_groupC_isolated_exp2/)** | **隔离到 Decode** · 无 `jemalloc` | `load_balance`（无 Render） | `958` | **`81,865`** | **`3,695 ms`** | **`3,473 ms`** | **`9,108 ms`** | `39.86 (40.07) ms` | `14.45%` / `86.63%` |
| **[Group B · 4 机实验三](./configs/lab_4node_320_groupB_isolated_exp3/)** | **隔离到 Decode** · 无 `jemalloc` | `kv_affinity (防排队)` + **PyRender (`525ms`)** | `944` | `80,027` | `3,983 ms` | `3,588 ms` | `10,909 ms` | `40.21 (40.15) ms` | `17.21%` / `86.46%` |
| **[MultiDep + jemalloc](./configs/lab_4node_320_multidep_jemalloc_exp3/)** | **纯 4 机（压测也在 Decode）· 有 `jemalloc`（无 4K 兜底）** | `kv_affinity (防排队)` + **PyRender (`534ms`, `launch_args`)** | `938` | `79,376` | `4,994 ms` | `3,836 ms` | `19,657 ms` | `40.77` (**`38.27`**) `ms` | `16.64%` / `86.55%` |

### 3.3 表 3：业务现场 4 机（官方 `3.2.0` 镜像 · `910B4`）实验一 / 二 / 三对比与聊天记录实证

| 实验组（点击查看配置） | 控制面位置 & `jemalloc` | 请求数 | 总吞吐 (`tok/s`) | TTFT Avg | TTFT P50 | TTFT P99 | ITL Avg (`P99`) | Prefill HBM / MemCache |
| :--- | :--- | :---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **[现场 Exp 1 · 原生直拉](./configs/field_4node_exp1_direct/)** | 4 机直拉 · **有 `jemalloc`** | `882` | `72,261` | **`4,127 ms`** | **`3,752 ms`** | **`11,480 ms`** | `48.51 ms` | `~13.6%` (`13.9% / 13.2%`) / `86.2%~86.7%` |
| **[现场 Exp 2 · Motor 纯池化](./configs/field_4node_exp2_motor_lb/)** | **4 机混布 Prefill** · 无有效 `jemalloc` | `890` | **`73,050`** (`+1.1%`) | `4,594 ms` (`+11.3%`) | `3,949 ms` | `19,465 ms` | `48.12 (82.93) ms` | `14.44%` / `86.72%` |
| **[现场 Exp 3 · Motor + KV 亲和](./configs/field_4node_exp3_motor_kva/)** | **4 机混布 Prefill** · 关 Render · `lw=0.3` · 无 `jemalloc` | `879` | `72,758` (`+0.7%`) | `5,018 ms` (`+21.6%`) | `4,364 ms` | `21,645 ms` | **`45.59 (63.03) ms`** | **`20.65%`** (`17.4% / 24.0%`) / `85.76%` (`86.1% / 85.4%`) |

#### 现场一线沟通实证（已脱敏）

**证据 1：现场实验一 vs 实验三 vLLM 控制台命中率实测对比**（证明实验三 MemCache 正常提供 `85.4%~86.1%` 外部命中，同时 KV 亲和把 P1 HBM 命中率从 `13.2%` 真实拉高到 `24.0%`，与自测 5 机的 `24.29%` 几乎一致）：

![现场实验一与实验三缓存命中率实证（已脱敏）](./assets/wechat_01_hit_rate_redacted.png)

**证据 2：现场 4 台物理机非共享本地盘及 `libjemalloc.so.2` 分发确认**（证明为何初期仅单机放置或指向容器不存在路径时 `LD_PRELOAD` 未在全部 4 机生效）：

![现场四机非共享盘与 libjemalloc 分发确认（已脱敏）](./assets/wechat_03_nonshared_disk_jemalloc_redacted.png)

### 3.4 表 4：跨环境控制面摆放位置对比（4 机混布 vs 4 机隔离 vs 5 机独立控面）

| 对比维度 | 4 机混布在 Prefill（现场 Exp 2/3 & 自测 Group A） | 4 机隔离到 Decode（自测 Group C / Group B） | 5 机独立控制面（自测 5 机 Exp 2 / Exp 3） |
| :--- | :--- | :--- | :--- |
| **Prefill 物理机纯净度** | ❌ 混布 Coordinator/Controller/KV-Store/KV-Conductor，争抢 CPU 与 206 GiB Engram 主机内存带宽 | ✅ **Prefill 独占 2 台物理机**，与 5 机同样干净 | ✅ Prefill 独占 2 台物理机 |
| **实验二（纯池化）相对直拉 TTFT Avg** | 现场：`+11.3%`（`4,127 → 4,594 ms`，P99 涨 `+69.6%`） | 自测 Group C：**`+0.1%`（`3,690 → 3,695 ms`，P99 反降 `-29.1%` 至 `9,108 ms`）** | 自测 5 机 Exp 2：`+4.1%`（`3,690 → 3,842 ms`） |
| **实验三（KV 亲和）稳定性与表现** | 自测 Group A：**预热即崩盘**（`dispatch_to_p=7,802ms`）；现场 Exp 3：`TTFT Avg +21.6%` | 自测 Group B：**0 报错稳跑**，但受 `3.2.0` Python Render `525ms` 拖累，`TTFT Avg = 3,983 ms` | 自测 5 机 Exp 3（Rust Render `~67ms`）：**`TTFT Avg = 3,561 ms`（全面反超实验二与直拉）** |

### 3.5 四条被数据直接证明的核心工程规律

1. **4 机部署下，控制面挪出 Prefill（隔离到 Decode）是第一优先级**：仅仅把控制面挪到 Decode 机，4 机实验二（Group C）的 TTFT Avg 就直接拉平原生直拉（`3,695 vs 3,690 ms`），P99 从 `12.85s` 暴降到 `9.11s`，吞吐反超直拉 **`+9.5%`**。
2. **`libjemalloc.so.2` 收益实锤**：同为 4 机 `3.2.0`、同为 `PyRender`，挂载 `/root/.cache/libjemalloc.so.2` 的 MultiDep 组 Decode **`ITL P50 = 38.27 ms`**，比无 `jemalloc` 的 Group B（`40.15 ms`）快 **`-4.7%`**，比直拉（`46.16 ms`）快 **`-17.1%`**；且清页缓存释放连续 2MB 大页后，无需降级 `MF_HYBM_ENABLE_4K_PAGE=1` 即可稳定拉起。
3. **压测客户端不要与控制面+Decode 挤在同一台 4 机节点上**：对比 Group B（压测在独立机，P99 `10.9s`）与 MultiDep+jemalloc（压测也塞进 Decode 机，P99 `19.7s`），虽然 `jemalloc` 拉快了 ITL P50，但压测进程与 Python Render + Decode 争抢 CPU 明显拉长了突发尾延迟。
4. **3.2.0 镜像中实验三跑不过实验二，不是 KV 亲和没生效，而是 `3.2.0` 版本的 Python Render 拖了后腿**（见第 4 节拆解）。

---

## 四、为什么 KV 亲和「命中率明明涨了」，在 4 机 `3.2.0` 上反而跑不过负载均衡？

用最直观的一笔 **「门票钱 vs 省下的钱」** 账就能讲透：

1. **省下了多少钱（收益）**：
   - 在 MemCache 已经稳定兜住 `86%+` 外部前缀缓存、且每次 200G RoCE 池读仅耗时 **`~80 ms`** 的前提下，KV 亲和把 Prefill 本地 HBM 命中率从 `14~15%` 推高到 `20~24%`（多命中约 `6~9%` 的长上下文），平均每条请求在 Prefill 侧真实省下的时间大约是 **`230 ~ 260 ms`**。
2. **在 `3.2.0` 上付出了多少门票钱（开销）**：
   - **第一笔门票（Render 分词开销）**：`3.2.0` 镜像自带的 Rust Render 存在将缺省采样字段序列化为 `null` 的 Bug（发往 `vllm 0.30.0` 时 100% 返 HTTP 400），只能退回 Python Render；而 `3.2.0` 的单进程 Python Render 共享 HuggingFace `tokenizers` 对象，高并发下频繁抛 `RuntimeError: Already borrowed`（Group B 触发 `24.8%`，MultiDep 组触发 `143/1,308` 次），导致 `dispatch_to_p` 平均高达 **`525 ~ 534 ms`**。
   - **第二笔门票（静态权重排队代价）**：如果权重配得偏激进（如 `load_weight=0.3`），调度器为了省这 `80 ms` 的 MemCache 池读，把请求硬塞给已有排队、但 HBM 命中的那台 Prefill，导致在算力较慢的 910B4 上多等 `1~2 秒`；反之如果把权重调保守防排队（`load_weight=1.5`），HBM 命中增量又从 `+9%` 收窄到 `+2.8%`。
3. **账一算就明白**：
   - **4 机 `3.2.0`（PyRender）**：省下 `~230 ms` − 付出 `525 ms` 门票 = **净亏 `~290 ms`**（Group B `3,983 ms` 慢于 Group C `3,695 ms`）。
   - **5 机 `Motor master`（修复版 Rust Render）**：省下 `~260 ms` − 付出 **`67 ms`** 门票 = **净赚 `~280 ms`**（Exp 3 `3,561 ms` 全面反超 Exp 2 `3,842 ms` 和原生直拉 `3,690 ms`）。

#### 一线实测后的共同工程判断（已脱敏）

**证据 3：KV 亲和已生效，但静态权重高度依赖集群规模、硬件算力与业务波峰波谷，缺乏自适应能力**：

![KV 亲和静态参数敏感性与自适应演进共识（已脱敏）](./assets/wechat_02_kv_affinity_discussion_redacted.png)

---

## 五、现场后续排查「MemCache 初始化起不来 + core dump 为空」日志法医复盘

> 对应逐字还原配置目录：[`configs/field_other_support_decode_oom_50gb/`](./configs/field_other_support_decode_oom_50gb/)。

### 5.1 先排除三个常见误判（基于 2,162 行现场 Decode 失败日志逐行核验）

| 常见猜测 | 原始日志实证 | 判定 |
| :--- | :--- | :---: |
| 猜测 A：只有 Prefill 占 206 GiB Engram，Decode 内存宽裕 | 日志 **L582–L600** 实锤：该故障 Pod 是 **Decode Pod**（`kv_role='kv_consumer'`, `DP=8, TP=2`, 单机 8 Worker），且 Decode **同样向主机注册了 `51.50 GiB × 2 layers × 2 TP = 206 GiB` Engram 锁页内存** | ❌ 误判已纠正 |
| 猜测 B：是不是 `mmc-local-inprocess.conf` 忘了改 `device_sdma` 或 `0GB` | 日志 **L1081–L1090** 实锤：`protocol = device_rdma` 配置正确，且 `ConfigStore (:50089)`、`smem_init`、`hybm_init`、`OpenDevice(rankId=8..15)` **全部成功** | ❌ 误判已纠正 |
| 猜测 C：是不是触发了 `halMemAlloc ret:6` 抛 Python 异常或 `WaitQpReady` 段错误 | 全篇 2,162 行日志 **0 条 `HYBM ERROR`**、**0 条 `AssertionError`**、**0 条 `Segfault`** | ❌ 误判已纠正 |

### 5.2 真实死亡时间线与头号根因：单 Worker `50GB` × 8 = `400 GiB/机` 撞红线触发 OOM `SIGKILL`

1. **可用内存已拉响红警（L609）**：在 Engram 吃掉 `206 GiB` 之后、尚未加载 `727.68 GiB` 模型权重之前，日志明明白白打印该节点 **`Available RAM: 661.41 GiB`**（并非空闲的 1.5 TiB）。
2. **InProcess 8 倍乘数叠加（L1086）**：`mmc-local-inprocess.conf` 配置了 **`ock.mmc.local_service.dram.size = 50GB`**。因为 Motor 在 A2 上是 InProcess 模式（每台 8 卡节点有 **8 个 vLLM Worker** 各自向 `hybm` 申请并锁定一块 Segment），这一台节点瞬间要锁定 **`50 GB × 8 = 400 GiB`** 物理 DRAM！
3. **两波精准吻合的静默死亡（L1136–L1354）**：
   - **第一波**：`08:25:00.518–0.648` `DP4` 与 `DP7` 刚进入 `AllocDramMem(50GB)` → **`08:25:01`** `DP4 VllmWorker-0 (pid=6135)` 与 `DP7 VllmWorker-0 (pid=6134)` 零报错静默退出（`exit code: None`）；
   - **第二波**：`08:25:01.239–1.362` `DP6` 与 `DP5` 刚进入 `AllocDramMem(50GB)` → **`08:25:04`** `DP5 VllmWorker-1 (pid=6164)` 与 `DP6 VllmWorker-1 (pid=6171)` 零报错静默退出（`exit code: None`）；
   - 其余 4 个 Worker 均活着，直到 `EngineCore` 监测到对端死亡后发 `SIGTERM`/`SIGKILL` 联动收尾。
4. **完美解释「为何采集 core dump 是空的」**：Linux 内核或 K8s Pod cgroup **OOM Killer 发送的是 `SIGKILL`（信号 9）**——进程在内核态被瞬间强杀，**既没有机会打印任何日志或 Python traceback，也绝不会生成 core dump 文件**！
5. **同一日志顺带暴露的 2 个额外配置隐患**：
   - **隐患 1（L28–L34）**：`ulimit -n` 仅 **`1024`**（`Found ulimit of 1024 and failed to automatically increase`），单机 8 Worker + RDMA/ZMQ/HCCL 极易打满文件描述符，应提至 `65536`；
   - **隐患 2（L941–L943）**：`HCCL_INTRA_ROCE_ENABLE` 未设置，打印 `roce_mode=false`（A2 集群应显式设为 `1`）。

### 5.3 离线无外网、无 GDB 环境 1 分钟验证命令（直接一锤定音）

```bash
# 1) 在报失败的那台宿主机上查内核 OOM 铁证（若看到 Killed process / Out of memory 即 100% 实锤）
dmesg -T | grep -iE 'oom|killed process|out of memory|page allocation failure' | tail -n 30

# 2) 查宿主机与容器 cgroup 内存限额、OOM 计数及连续 2MB 大页余量（order9）
free -h && awk '{s+=$14} END {print "order9_2MB_pages=" s+0}' /proc/buddyinfo
# 若使用 K8s，直接查看刚退出的 Pod 状态（Reason=OOMKilled / ExitCode=137）
kubectl -n mindie-motor describe pod <FAILED_DECODE_POD> | grep -iE 'Reason|Exit Code|OOM|Limits|Requests'

# 3) 立即验证修复：把 mmc-local-inprocess.conf 的 dram.size 从 50GB 降回 12GB（单机 96 GiB），
#    同步把 ulimit -n 提到 65536、补上 HCCL_INTRA_ROCE_ENABLE=1，清页缓存后再拉起
sync && echo 3 > /proc/sys/vm/drop_caches
```

> **为什么我们自测环境从未遇到该卡死？** 我方全部 7 组 Motor 实验均严格使用 `dram.size = 12GB`（单机 96 GiB，4 机 384 GiB，与直拉 Standalone `400 GiB` 对齐），并在拉起前清理页缓存保证 `order9 >= 60,000`，同时配置 `ulimit -n=65536` 与 `HCCL_INTRA_ROCE_ENABLE=1`。

---

## 六、我方在 4 机 `3.2.0` 复现中亲手踩过并全部解决的 8 个工程坑

| # | 踩坑现象 | 真实根因 | 已验证解法 |
| :-: | :--- | :--- | :--- |
| **1** | **换用 `3.2.0` 镜像自带 Deployer 后 MemCache 0 容量或首请求挂死 180s (`HTTP 499`)** | 镜像自带 `mmc-local-inprocess.conf` 默认写着 `protocol = device_sdma`（A3 专用）和 `dram.size = 0GB`，且 `common.sh` 不会为 A2 自动改写 | 修改当前 `deployer` 目录下的 `mmc-local-inprocess.conf`：`protocol = device_rdma`、`dram.size = 12GB`、`log_level = error` |
| **2** | **`initialize_from_config` 报 `halMemAlloc ret:6` / `VllmWorker died`** | 多轮加载 728 GiB 权重后 Linux 页缓存把连续 2MB 大页（`order9`）打碎（可跌至 1.1 万） | 拉起前在 4 台宿主机执行 `sync && echo 3 > /proc/sys/vm/drop_caches`，确保 `order9 >= 60,000`（无需退化 4K 页即可 100% 拉起） |
| **3** | **照搬直拉填 `dram.size = 100GB` 或 `50GB` 导致启动 OOM / P99 飙升** | 直拉是 Standalone（每机 **1** 进程管 `100GB`），Motor 是 InProcess（每机 **8** Worker 各自锁内存，**8 倍放大**） | 对齐直拉填 **`12GB`**（`384 GiB`）；1.5T 干净整机扩容甜点 **`32GB ~ 48GB`**，严禁在可用内存不足时硬填 `50GB / 100GB` |
| **4** | **`deploy.py` 报 `ValueError: deploy_mode must be one of [...], got: rbg`** | 从 `3.2.0` 镜像拷出的原版 `deployer` 尚不支持 `rbg` | 镜像原版 Deployer 下将 `deploy_mode` 设为 `"multi_deployment"`；或改用新版 RBG Deployer（4 机带 `node_selector` 时务必设 `gang_scheduling: false`） |
| **5** | **`vllm-render` 启动报错 `Unknown quantization method: ascend`** | `multi_deployment` 的纯 CPU Render 容器读 w8a8 模型权重配置触发量化校验失败 | 在 `render_config.launch_args` 显式加 `"hf_overrides": {"quantization_config": null}`（见 [MultiDep 配置](./configs/lab_4node_320_multidep_jemalloc_exp3/user_config.json)） |
| **6** | **新版 RBG Deployer 配 `render_config: {"enable": true}` 发请求 100% 返 `HTTP 400`** | 省略 `"backend"` 默认走 `3.2.0` 的 Rust Render（`vllm-rs`），把未传采样字段序列化成 `null` | 在 `3.2.0` 镜像上必须显式写 `"backend": "python"`；要享受 Rust Render 加速需升级 `MindIE-Motor >= 3.3.0` |
| **7** | **4 机混布 + 关 Render 触发 `dispatch_to_p` 飙到 `7.8s` → 熔断 → Decode 死锁** | 控制面抢 Prefill CPU 与 Engram 带宽，同步分词超时触发 `pd_hybrid` 降级打到 `FULL_DECODE_ONLY` Decode | 必须配置 6 个 `*_node_selector` 将控制面全挪到 Decode 机，Prefill 独占 2 台物理机 |
| **8** | **照抄新典配 `VLLM_USE_V2_MODEL_RUNNER=1` 启动报错 `DSA-CP is not supported by Model Runner V2`** | `DP2×TP8` 长上下文强依赖 `enable_dsa_cp: true`，与 Model Runner V2 互斥 | `env.json` 中必须保持 **`VLLM_USE_V2_MODEL_RUNNER=0`** |

---

## 七、压测数据集、工具链与统一统计口径

- **数据集**：`semianalysisai/cc-traces-weka-062126-256k`（Revision `8fecd2fc56694469f758f0afbbb6335ad3043740`，`traces.jsonl` `568,864,747 bytes`，SHA-256 `e39cd2ff3eba21d4a3664be51da743ac3d2149a1933898cafc7bfeac8147eeef`，按行拆分为 `393` 个 JSON 文件；ISL `P50≈65K / P90≈137K / P99≈184K`，OSL `P50≈215 / P99≈4,200`，理论前缀缓存命中上限 `94.5%~95.1%`）。
- **工具链**：`AISBench/benchmark`（`ais_bench_benchmark==3.1.0`, `--mode agentx_raw`）+ `agentx-harness==1.0.13`（`aiperf==1.0.13`），封装为离线镜像 `dsv41-agentx-bench:v1`，固定 `--concurrency 32 --benchmark-duration 900.0 --endpoint /v1/chat/completions --model dsv41 --custom-dataset-type weka_trace`。
- **二级缓存统一统计口径**（仅采 2 台 Prefill 的压测前后增量 `Δ = t1 - t0`）：
  - **L1 HBM 命中率**：`Δprefix_cache_hits_total / Δprefix_cache_queries_total`
  - **L2 MemCache 条件命中率**：`Δexternal_prefix_cache_hits_total / Δexternal_prefix_cache_queries_total`
  - **综合二级缓存覆盖率**：`(Δprefix_cache_hits_total + Δexternal_prefix_cache_hits_total) / Δprefix_cache_queries_total`

---

## 八、落地路线选型建议

| 业务目标 | 推荐落地方案 | 参考配置跳转 |
| :--- | :--- | :--- |
| **留在官方 `3.2.0` 镜像，追求 4 机最低 TTFT 与最高稳态吞吐** | **4 机控制面隔离（6×`node_selector` 挪至 Decode）+ `load_balance`（关 KV 亲和与 Python Render）+ `libjemalloc.so.2`（4 机本地同 SHA-256 分发）+ `dram.size=12GB`（干净整机可扩至 `32GB`）** | 基于 [Group C](./configs/lab_4node_320_groupC_isolated_exp2/) 或将 [MultiDep 配置](./configs/lab_4node_320_multidep_jemalloc_exp3/) 切回 `load_balance` |
| **追求 KV 亲和净加速、TTFT 全面反超实验二与直拉** | 升级至包含修复版 Rust Render 的 **`MindIE-Motor >= 3.3.0`** 镜像，开启 `kv_cache_affinity` + Rust Render（`~67 ms`、0 `Already borrowed`）+ 4 机控制面隔离 | 见 [自测 5 机 Exp 3](./configs/lab_5node_exp3_motor_kva/)（叠加 6×`node_selector`） |
| **修复现场 Decode `MemCache` 初始化静默失败** | 将 `dram.size` 从 `50GB` 降回 **`12GB`**（单机 96 GiB），拉起前清页缓存、把 `ulimit -n` 提至 `65536`、补设 `HCCL_INTRA_ROCE_ENABLE=1`，并执行第 5.3 节 `dmesg` 命令确认 OOM 记录 | 见 [Decode 失败还原配置](./configs/field_other_support_decode_oom_50gb/) |
