# DeepSeek-V4.1-Flash（Atlas 800I A2 · 4 机 32 卡）MindIE-Motor + MemCache + KV 亲和全量复现、严谨对照与故障复盘报告

- **报告时间**：`2026-12-24 23:32 PST`（美国旧金山时间）
- **严谨性声明（红队自审口径）**：
  - 本报告**严格区分「同机同卡单变量实锤」与「跨环境 / 多变量间接线索」**，绝不把不同芯片（`910B4` vs `910B3`）、不同驱动（`25.5.2` vs `26.1.1`）或多变量混杂的实验直接当成单变量因果证明；
  - 针对尚未完成同机单变量闭环的两项核心对比（**① 4 机控制面放 Prefill vs 放 Decode 的纯 TTFT/ITL 差值**、**② `libjemalloc.so.2` 开 vs 关的纯 TTFT/ITL 差值**），我方正在同 4 台 `910B3` 机器上紧急补跑单变量实验，跑完后直接以实测数据回填转正；
  - 所有实验的 3 件套配置文件（`user_config.json` / `env.json` / `mmc-local-inprocess.conf` 或直拉脚本）均归档在 [`configs/`](./configs/README.md)，主文一键跳转查看；3 张微信沟通截图均保留原图。

---

## 目录导航

- [核心诚实审计：哪些已严格单变量证实 vs 哪些正在补跑单变量实验（表 0）](#核心诚实审计哪些已严格单变量证实-vs-哪些正在补跑单变量实验表-0)
- [一、我方自测环境与客户环境全景对照（表 1）](#一我方自测环境与客户环境全景对照表-1)
- [二、全量 12 组实验配置文件一键跳转表（表 2A / 2B）](#二全量-12-组实验配置文件一键跳转表表-2a--2b)
- [三、三套环境各自独立实测全分位总表（表 3 / 4 / 5A / 5B）](#三三套环境各自独立实测全分位总表表-3--4--5a--5b)
- [四、同实验跨环境观察表（表 6 / 7 / 8：先锚定底座差，不跨卡硬证）](#四同实验跨环境观察表表-6--7--8先锚定底座差不跨卡硬证)
- [五、4 机控制面放 Prefill vs 放 Decode：当前已观测事实、间接线索与正在补跑的单变量实验（表 9 / 10）](#五4-机控制面放-prefill-vs-放-decode当前已观测事实间接线索与正在补跑的单变量实验表-9--10)
- [六、核心变量拆解矩阵：Render 四态、KV 亲和门票账、`jemalloc` 与客户进度核查（表 11 / 12 / 13 / 14）](#六核心变量拆解矩阵render-四态kv-亲和门票账jemalloc-与客户进度核查表-11--12--13--14)
- [七、客户侧其他支撑接手后「MemCache 初始化起不来 + core dump 为空」日志法医复盘](#七客户侧其他支撑接手后memcache-初始化起不来--core-dump-为空日志法医复盘)
- [八、我方在 4 机 `3.2.0` 中亲手踩过并全部解决的 8 个工程坑](#八我方在-4-机-320-中亲手踩过并全部解决的-8-个工程坑)
- [九、压测数据集、统计口径与落地路线选型建议](#九压测数据集统计口径与落地路线选型建议)

---

## 核心诚实审计：哪些已严格单变量证实 vs 哪些正在补跑单变量实验（表 0）

> 先把“哪些已经用同机同卡严格单变量实锤、哪些此前混杂了变量正在紧急补测”彻底摊开，做到 100% 透明可核查。

| 论断 / 问题 | 当前证据等级 | 已有同机同卡证据（或变量混杂点说明） | 闭环动作 |
| :--- | :---: | :--- | :--- |
| **1. 5 机 `master` 下 KV 亲和 + 修复版 Rust Render 有真实净加速** | **✅ 已严格单变量实锤** | 我方 5 机 **Exp 2 vs Exp 3**（同机同卡同配置，**唯一变量 = 开 KV 亲和**）：HBM `15.75% → 24.29%` (`+8.54 pp`)，TTFT Avg **`-7.3%`**（`3,842 → 3,561 ms`），P50 **`-10.4%`**（`3,303 → 2,959 ms`）。 | 已闭环（见表 3） |
| **2. 4 机 `3.2.0` 下 KV 亲和 + Python Render 跑不过 `load_balance`** | **✅ 已严格单变量实锤** | 我方 4 机 **Group C vs Group B**（同 4 台 `910B3`、同 `3.2.0`、同无 `jemalloc`、同控面放 Decode、同独立压测机，**唯一变量 = 开 KV 亲和 + PyRender**）：`dispatch_to_p` 多 `+521.5 ms`、`24.8% Already borrowed`，TTFT Avg 反慢 **`+7.8%`**（`3,695 → 3,983 ms`）。 | 已闭环（见表 4、表 12） |
| **3. `3.2.0` RBG 省略 `backend` 走 Rust Render 100% 返 `HTTP 400`** | **✅ 已真机实锤** | 同机 `3.2.0` 实测 `vllm-rs` 把缺省采样参数序列化为 `null`，发往 `vllm 0.30.0` 100% 报 Pydantic 400 错误。 | 已闭环（见表 12） |
| **4. 客户此前 Exp 1/2/3 MemCache 确已拉起、Exp 3 亲和确已生效** | **✅ 已原始证据实锤** | 客户 MetaService 上报 `192 GiB / 2 台 Decode`（`12GB/卡`），客户控制台原图实测外部命中 **`85.4%~86.7%`**、Exp 3 P1 HBM 从 `13.2%` 涨至 **`24.0%`**。 | 已闭环（见表 5A、微信原图 1） |
| **5. 4 机控制面放 Prefill vs 放 Decode 的纯 TTFT / ITL 差值** | **🔄 正在紧急补跑单变量实测** | 此前我方 4 机实验二只跑了**放 Decode（Group C）**、未跑同机**放 Prefill**；实验三放 Prefill（Group A）同时混了未开 Render + `lw=0.3` 且预热崩盘。跨集群拿客户 `910B4` Exp 2 对比我方 `910B3` Group C **只能算间接线索，不能当严格单变量证明**。 | **正在补跑同 4 台 `910B3` 单变量对照 `Group C-Prefill`**（仅改 `node_selector` 到 Prefill） |
| **6. `libjemalloc.so.2` 开 vs 关对 TTFT / ITL 的纯收益** | **🔄 正在紧急补跑单变量实测** | 此前我方 Group B（无 `jemalloc`）vs MultiDep（有 `jemalloc`）**同时变了 4 个变量**（`rbg` vs `multi_deployment`、独立压测机 vs Decode 同机压测、4K 页兜底开 vs 关、`jemalloc` 关 vs 开），无法单独拆出 `jemalloc` 对 TTFT 的纯影响。 | **正在补跑同 4 台 `910B3` 单变量对照 `Group C-jemalloc`**（仅给 Group C 加上 `libjemalloc.so.2`） |
| **7. 压测机独立 vs 压测机塞进 Decode 机的纯影响** | **⚠️ 多变量间接观察** | 混在 Group B（独立压测机，P99 `10.91s`）vs MultiDep（Decode 同机压测，P99 `19.66s`）中，尚未做“仅挪压测机”的单变量对照。 | 明确标注边界，不越级断言 |
| **8. 客户侧其他支撑 Decode 失败 = OOM `SIGKILL`** | **⚠️ 头号高度嫌疑（待宿主机 `dmesg` 终判）** | 2,162 行日志已 100% 实锤 `protocol=device_rdma`、`dram.size=50GB`（`400 GiB/机`）、Decode Engram `206 GiB`、`Available RAM=661.41 GiB`、0 报错两波静默退出、core dump 为空；最终定案需客户在故障机跑一行 `dmesg` 确认 `OOMKilled`。 | 已给 1 分钟离线验证命令（见第 7.3 节） |

---

## 一、我方自测环境与客户环境全景对照（表 1）

> 逐项列出芯片、驱动、MindCluster、MMC、镜像、拓扑与 `jemalloc` 状态，明确所有硬件与版本差异，绝不把不同卡的环境当“全对齐”。

| 核验维度 | 我方 5 机基线环境（Exp 1/2/3） | 我方严格 4 机 `3.2.0` 复现环境（Group A/B/C & MultiDep） | 客户 4 机环境（天翼云 A2） | 对齐结论 |
| :--- | :--- | :--- | :--- | :---: |
| **硬件与芯片子型号** | Atlas 800I A2 · 8× Ascend **`910B3`** / 机 (`aarch64`) | Atlas 800I A2 · 8× Ascend **`910B3`** / 机 (`aarch64`) | Atlas 800I A2 · 8× Ascend **`910B4`** / 机 (`aarch64`) | **⚠️ 芯片不同（绝不跨卡直接比绝对 ms）** |
| **NPU 驱动（HDK）** | **`26.1.1`** | **`26.1.1`** | **`25.5.2`** | **⚠️ 驱动不同（实测底色差见表 6）** |
| **OS / 内核 / 页大小** | Ubuntu 22.04.4 · Linux `5.15.0-94-generic` · `4KB` | 同左 | Ubuntu 22.04 · `aarch64` · 四机**非共享独立本地盘** | 基本一致（注意非共享盘） |
| **K8s / 容器运行时** | K8s `v1.28.15` · `containerd 2.2.1` | 同左 | 离线无外网 K8s 集群（无 GDB，`kubectl logs` 受限） | 运维条件不同 |
| **MindCluster / 调度器** | `volcano-npu_v26.3.0` · RBG `v0.8.0` | `volcano-npu_v26.3.0` · RBG `v0.8.0` / `multi_deployment` | MindCluster **`v26.0.0`**（RBG / `multi_deployment`） | **⚠️ MindCluster 小版本不同** |
| **CANN / Python / PyTorch** | CANN **`9.2.1`** · Python `3.12.16` · `torch 2.10.0` / `torch_npu 2.10.0.post7` · `transformers 5.14.1` | 同左（镜像内一致） | 同左（同一官方发布镜像内完全一致） | **✅ 100% 一致** |
| **vLLM / vLLM-Ascend** | `vllm 0.30.0` · `vllm-ascend 0.30.0` | `vllm 0.30.0` · `vllm-ascend 0.30.0` | `vllm 0.30.0` · `vllm-ascend 0.30.0` | **✅ 100% 一致** |
| **MemCache / MemFabric** | `memcache_hybrid 1.3.0` · `memfabric_hybrid 1.3.0` · `mooncake-transfer-engine 0.3.13` | 同左 | `memcache_hybrid 1.3.0` · `memfabric_hybrid 1.3.0`（日志实证 commit `9dc22e2a`） | **✅ 100% 一致** |
| **MindIE-Motor 镜像** | `MindIE-Motor master (d9183c8f)`（含修复版 Rust Render） | 官方 `mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12`<br>Digest `sha256:3bbd0d99...` | 同款官方 `3.2.0-vllm_ascend0.30.0` 镜像 | **✅ 4 机复现组 100% 一致** |
| **算力拓扑（P / D）** | 2P（`DP2×TP8, EP`）+ 2D（`DP8×TP2, EP`）= 32 卡 | 同左 | 同左 | **✅ 100% 一致** |
| **物理节点与控制面拓扑** | **5 机**（第 5 机独立跑控制面 + 压测） | **严格 4 机**：Group A 混布 Prefill；Group B/C/MultiDep 用 6×`node_selector` 隔离至 Decode（正在补跑单变量 Group C-Prefill） | **4 机**：Exp 2/3 实测时混布 Prefill；后期改 6×`node_selector` 隔离但未跑完 900s 复测 | **✅ Group A/B/C/MultiDep 严格对齐 4 机** |
| **`libjemalloc.so.2`** | `libjemalloc2 5.2.1`（容器内置） | Group A/B/C 无；MultiDep 组挂载 `/root/.cache/libjemalloc.so.2`（`jemalloc_maps=4`；正在补跑单变量 Group C-jemalloc） | Exp 1 有效；Exp 2/3 因 `3.2.0` 镜像缺该 `.so` 且四机非共享盘未生效；后期补拷至 4 机 `/root/.cache/` | **🔄 正在补跑同机单变量验证** |
| **模型与压测数据集** | `DeepSeek-V4.1-Flash-1017-w8a8`（152 文件，`727.81 GiB`）· `cc-traces-weka-062126-256k`（900s, `c=32`） | 同左 | 同左（同一离线镜像 `dsv41-agentx-bench:v1`）；另有早期 1h 内部回放流 | **✅ 256K 标准化压测 100% 一致** |

---

## 二、全量 12 组实验配置文件一键跳转表（表 2A / 2B）

> 全部实验的 3 件套配置文件均归档于 [`configs/`](./configs/README.md)，点击链接即可直达对应原文件。

### 表 2A：我方自测环境实验配置（7 组）

| 实验组 | 拓扑与关键变量 | 配置文件一键跳转 |
| :--- | :--- | :--- |
| **我方 5 机 · 实验一（直拉）** | 4 机引擎 + 独立压测 · Standalone `400 GiB` · 有 `jemalloc` | [说明](./configs/lab_5node_exp1_direct/README.md) · [Prefill](./configs/lab_5node_exp1_direct/run_dp_template_prefill.sh) · [Decode](./configs/lab_5node_exp1_direct/run_dp_template_decode.sh) · [mmc-standalone](./configs/lab_5node_exp1_direct/mmc-local-standalone.conf) · [mmc-local](./configs/lab_5node_exp1_direct/mmc-local.conf) |
| **我方 5 机 · 实验二（纯池化）** | 5 机独立控面 · `Motor master` · `load_balance` · 有 `jemalloc` | [说明](./configs/lab_5node_exp2_motor_lb/README.md) · [user_config.json](./configs/lab_5node_exp2_motor_lb/user_config.json) · [env.json](./configs/lab_5node_exp2_motor_lb/env.json) · [mmc-local-inprocess.conf](./configs/lab_5node_exp2_motor_lb/mmc-local-inprocess.conf) |
| **我方 5 机 · 实验三（KV 亲和）** | 5 机独立控面 · `Motor master` + **Rust Render (`~67ms`)** · 有 `jemalloc` | [说明](./configs/lab_5node_exp3_motor_kva/README.md) · [user_config.json](./configs/lab_5node_exp3_motor_kva/user_config.json) · [env.json](./configs/lab_5node_exp3_motor_kva/env.json) · [mmc-local-inprocess.conf](./configs/lab_5node_exp3_motor_kva/mmc-local-inprocess.conf) |
| **我方 4 机 `3.2.0` · Group A（复现崩盘）** | **4 机混布 Prefill** · 关 Render · `lw=0.3` · 无 `jemalloc` | [说明](./configs/lab_4node_320_groupA_mixed_crash/README.md) · [user_config.json](./configs/lab_4node_320_groupA_mixed_crash/user_config.json) · [env.json](./configs/lab_4node_320_groupA_mixed_crash/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_groupA_mixed_crash/mmc-local-inprocess.conf) |
| **我方 4 机 `3.2.0` · Group C（实验二最优）** | **4 机隔离 Decode** · `load_balance` · 关 Render · 无 `jemalloc` | [说明](./configs/lab_4node_320_groupC_isolated_exp2/README.md) · [user_config.json](./configs/lab_4node_320_groupC_isolated_exp2/user_config.json) · [env.json](./configs/lab_4node_320_groupC_isolated_exp2/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_groupC_isolated_exp2/mmc-local-inprocess.conf) |
| **我方 4 机 `3.2.0` · Group B（实验三 PyRender）** | **4 机隔离 Decode** · KV 亲和（防排队）+ **PyRender (`525ms`)** · 无 `jemalloc` | [说明](./configs/lab_4node_320_groupB_isolated_exp3/README.md) · [user_config.json](./configs/lab_4node_320_groupB_isolated_exp3/user_config.json) · [env.json](./configs/lab_4node_320_groupB_isolated_exp3/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_groupB_isolated_exp3/mmc-local-inprocess.conf) |
| **我方纯 4 机 `3.2.0` · MultiDep + jemalloc** | **严格纯 4 机（压测在 Decode）** · 原版 `multi_deployment` + `PyRender(launch_args)` + **`jemalloc`（无 4K 兜底）** | [说明](./configs/lab_4node_320_multidep_jemalloc_exp3/README.md) · [user_config.json](./configs/lab_4node_320_multidep_jemalloc_exp3/user_config.json) · [env.json](./configs/lab_4node_320_multidep_jemalloc_exp3/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_multidep_jemalloc_exp3/mmc-local-inprocess.conf) |

### 表 2B：客户环境实验配置（5 组）

| 实验组 | 拓扑与关键变量 | 配置文件一键跳转 |
| :--- | :--- | :--- |
| **客户 4 机 · 实验一（直拉）** | 4 机 910B4 · 原生直拉 + Standalone `400 GiB` · 有 `jemalloc` | [说明](./configs/field_4node_exp1_direct/README.md) · [Prefill](./configs/field_4node_exp1_direct/run_dp_template_prefill.sh) · [Decode](./configs/field_4node_exp1_direct/run_dp_template_decode.sh) · [mmc-standalone](./configs/field_4node_exp1_direct/mmc-local-standalone.conf) · [mmc-local](./configs/field_4node_exp1_direct/mmc-local.conf) |
| **客户 4 机 · 实验二（纯池化）** | **4 机混布 Prefill** · `3.2.0` RBG · `load_balance` · 缺 `jemalloc` | [说明](./configs/field_4node_exp2_motor_lb/README.md) · [user_config.json](./configs/field_4node_exp2_motor_lb/user_config.json) · [env.json](./configs/field_4node_exp2_motor_lb/env.json) · [mmc-local-inprocess.conf](./configs/field_4node_exp2_motor_lb/mmc-local-inprocess.conf) |
| **客户 4 机 · 实验三（KV 亲和）** | **4 机混布 Prefill** · `3.2.0` RBG · KV 亲和 (`lw=0.3`) · 缺 `jemalloc` | [说明](./configs/field_4node_exp3_motor_kva/README.md) · [user_config.json](./configs/field_4node_exp3_motor_kva/user_config.json) · [env.json](./configs/field_4node_exp3_motor_kva/env.json) · [mmc-local-inprocess.conf](./configs/field_4node_exp3_motor_kva/mmc-local-inprocess.conf) |
| **客户 4 机 · 最终隔离优化版** | **4 机隔离 Decode** · 原版 `multi_deployment` + 6×`node_selector` + `PyRender(launch_args)` + `jemalloc` | [说明](./configs/field_4node_exp3_isolated_multidep/README.md) · [user_config.json](./configs/field_4node_exp3_isolated_multidep/user_config.json) · [env.json](./configs/field_4node_exp3_isolated_multidep/env.json) · [mmc-local-inprocess.conf](./configs/field_4node_exp3_isolated_multidep/mmc-local-inprocess.conf) |
| **客户侧其他支撑接手后 · Decode 启动失败定位** | 2,162 行 Decode 失败日志还原：`dram.size=50GB`（`400 GiB/机`）+ `Available RAM 661.41 GiB` + `ulimit -n=1024` | [说明](./configs/field_other_support_decode_oom_50gb/README.md) · [mmc.observed.conf](./configs/field_other_support_decode_oom_50gb/mmc-local-inprocess.observed.conf) · [decode_args.observed.json](./configs/field_other_support_decode_oom_50gb/decode_args.observed.json) · [env.observed.json](./configs/field_other_support_decode_oom_50gb/env.observed.json) |

---

## 三、三套环境各自独立实测全分位总表（表 3 / 4 / 5A / 5B）

> 表 3、表 4、表 5A 各自在**同一套物理集群内部**对比（同卡同驱动），均使用完全相同的 **AgentX 256K 轨迹集（`semianalysisai/cc-traces-weka-062126-256k`）、`concurrency=32`、时长 `900s`**。

### 表 3：我方 5 机环境（同机同卡 · `910B3` · `HDK 26.1.1`）三组全指标对比

> ✅ **Exp 2 vs Exp 3 为严格单变量对照**：同机、同卡、同 `env.json`、同 `mmc-local-inprocess.conf`，唯一改动是开启 KV 亲和（配合 `Motor master` 修复版 Rust Render）。

| 核心指标 | [Exp 1 · 原生 Docker 直拉](./configs/lab_5node_exp1_direct/)<br>（Standalone 400 GiB · 有 jemalloc） | [Exp 2 · Motor 纯池化](./configs/lab_5node_exp2_motor_lb/)<br>（`master` · `load_balance` · 384 GiB · 有 jemalloc） | [Exp 3 · Motor + KV 亲和](./configs/lab_5node_exp3_motor_kva/)<br>（`master` · **Rust Render** · 384 GiB · 有 jemalloc） | Exp 3 vs Exp 2（严格单变量） | Exp 3 vs Exp 1 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **完成请求数 / 报错率** | `908` / `0.00%` | `970` / `0.00%` | `969` / `0.00%` | `-0.1%` | `+6.7%` |
| **请求吞吐 (req/s)** | `0.97` | `1.04` | `1.04` | `0.0%` | `+7.2%` |
| **总 Token 吞吐 (tok/s)** | `74,764.06` | `82,905.87` | **`83,151.81`** | `+0.3%` | **`+11.2%`** |
| **输出 Token 吞吐 (tok/s)** | `508.71` | **`606.29`** | `602.87` | `-0.6%` | **`+18.5%`** |
| **单用户输出速率 (tok/s/user)** | `22.45` | **`27.21`** | `26.67` | `-2.0%` | `+18.8%` |
| **单用户端到端速率 (tok/s/user)** | `16.86` | `19.46` | **`19.66`** | `+1.0%` | `+16.6%` |
| **TTFT Avg (ms)** | `3,689.66` | `3,842.45` | **`3,561.39`** | **`-7.3%`** | **`-3.5%`** |
| **TTFT Min (ms)** | `1,037.31` | **`762.86`** | `867.05` | `+13.7%` | `-16.4%` |
| **TTFT P50 (ms)** | `3,173.75` | `3,302.95` | **`2,958.68`** | **`-10.4%`** | **`-6.8%`** |
| **TTFT P75 (ms)** | `4,391.17` | `4,387.35` | **`4,216.88`** | `-3.9%` | `-4.0%` |
| **TTFT P90 (ms)** | `6,158.28` | `5,836.04` | **`5,587.08`** | `-4.3%` | **`-9.3%`** |
| **TTFT P95 (ms)** | **`7,278.69`** | `8,221.92` | `7,328.78` | **`-10.9%`** | `+0.7%` |
| **TTFT P99 (ms)** | **`12,852.27`** | `15,010.57` | `16,026.28` | `+6.8%` | `+24.7%` |
| **TTFT Max (ms)** | `19,628.37` | `18,383.45` | **`17,575.42`** | `-4.4%` | `-10.5%` |
| **TTST Avg / P50 (ms)** | `76.05` / `71.23` | **`50.68`** / `54.52` | `62.97` / **`53.46`** | `+24.3%` / `-1.9%` | `-17.2%` / `-24.9%` |
| **ITL Avg (ms)** | `46.14` | **`37.91`** | `38.55` | `+1.7%` | **`-16.4%`** |
| **ITL P50 (ms)** | `46.16` | **`37.17`** | `38.09` | `+2.5%` | **`-17.5%`** |
| **ITL P99 (ms)** | `72.06` | `66.83` | **`62.65`** | **`-6.3%`** | **`-13.1%`** |
| **E2EL Avg (ms)** | `25,962.34` | `23,764.67` | **`23,688.54`** | `-0.3%` | **`-8.8%`** |
| **E2EL P50 (ms)** | `14,135.91` | `12,659.07` | **`12,499.59`** | `-1.3%` | **`-11.6%`** |
| **E2EL P99 (ms)** | `206,181.74` | `193,397.41` | **`174,830.02`** | **`-9.6%`** | **`-15.2%`** |
| **Prefill 本地 HBM 命中率** | `15.04%` (`16.74M / 111.29M`) | `15.75%` (`18.56M / 117.86M`) | **`24.29%`** (`28.65M / 117.97M`) | **`+8.54 pp`** | **`+9.25 pp`** |
| **Prefill MemCache 条件命中率** | `86.51%` (`81.80M / 94.56M`) | `86.65%` (`86.04M / 99.30M`) | `86.09%` (`76.89M / 89.32M`) | `-0.56 pp` | `-0.42 pp` |
| **二级缓存综合覆盖率 (HBM+MMC)** | `88.54%` | `88.75%` | **`89.46%`** | **`+0.71 pp`** | **`+0.92 pp`** |

---

### 表 4：我方严格 4 机环境（同机同卡 · `910B3` · 官方 `3.2.0` 镜像）4 组复现全指标对比

> ✅ **Group C vs Group B 为严格单变量对照**（同 4 台 `910B3`、同 `3.2.0`、同 RBG、同控面放 Decode、同无 `jemalloc`、同独立压测机，唯一改动 = 开 KV 亲和 + PyRender）。  
> ⚠️ **Group A 与 MultiDep 均含多变量差异**（Group A 混布 Prefill + 未开 Render + `lw=0.3`；MultiDep 换 `multi_deployment` + Decode 同机压测 + 有 `jemalloc` + 无 4K 兜底）。单变量补跑组（`Group C-Prefill`、`Group C-jemalloc`）完成后将直接并入本表！

| 核心指标 | [Group A · 复现混布崩盘](./configs/lab_4node_320_groupA_mixed_crash/)<br>（控面混布 **Prefill** · 未开 Render · `lw=0.3`） | [Group C · 4 机实验二](./configs/lab_4node_320_groupC_isolated_exp2/)<br>（控面隔离 **Decode** · `load_balance` · 无 Render） | [Group B · 4 机实验三](./configs/lab_4node_320_groupB_isolated_exp3/)<br>（控面隔离 **Decode** · RBG · PyRender · 防排队） | [MultiDep + jemalloc · 纯 4 机实验三](./configs/lab_4node_320_multidep_jemalloc_exp3/)<br>（原版 `multi_deployment` · **Decode 同机压测** · 有 jemalloc） | Group B vs Group C（严格单变量） |
| :--- | :---: | ---: | ---: | ---: | ---: |
| **部署模式 / 压测机位置** | RBG / 独立压测机 | RBG / 独立压测机 | RBG / 独立压测机 | **`multi_deployment` / Decode 同机压测** | 同条件 |
| **`jemalloc` / 4K 页兜底** | 无 / `4K=1` | 无 / `4K=1` | 无 / `4K=1` | **`libjemalloc.so.2 (maps=4)` / 无 4K 兜底** | 同条件 |
| **完成请求数 / 报错率** | **预热阶段崩盘** | **`958`** / `0.00%` | `944` / `0.00%` | `938` / `0.00%` | `-1.5%` |
| **CircuitBreaker 熔断 / 重启** | **熔断触发 + Decode 死锁重启** | `0` / `0` | `0` / `0` | `0` / `0` | 均 `0` |
| **总 Token 吞吐 (tok/s)** | — | **`81,865.29`** | `80,026.51` | `79,375.53` | `-2.2%` |
| **输出 Token 吞吐 (tok/s)** | — | **`603.48`** | `581.78` | `569.59` | `-3.6%` |
| **单用户输出速率 (tok/s/user)** | — | `25.70` | `25.61` | **`26.18`** | `-0.4%` |
| **单用户端到端速率 (tok/s/user)** | — | **`18.73`** | `18.46` | `17.89` | `-1.4%` |
| **TTFT Avg (ms)** | — | **`3,695.38`** | `3,983.19` | `4,994.45` | **`+7.8%`** |
| **TTFT Min (ms)** | — | `911.11` | `904.81` | **`825.43`** | `-0.7%` |
| **TTFT P50 (ms)** | — | **`3,473.28`** | `3,587.77` | `3,835.98` | `+3.3%` |
| **TTFT P75 (ms)** | — | **`4,333.58`** | `4,855.48` | `5,828.68` | `+12.0%` |
| **TTFT P90 (ms)** | — | **`5,442.85`** | `6,444.96` | `9,753.07` | `+18.4%` |
| **TTFT P95 (ms)** | — | **`6,290.97`** | `7,671.30` | `12,946.01` | `+21.9%` |
| **TTFT P99 (ms)** | — | **`9,107.88`** | `10,909.05` | `19,657.23` | **`+19.8%`** |
| **TTFT Max (ms)** | — | `20,179.79` | **`17,345.44`** | `25,831.74` | `-14.0%` |
| **ITL Avg (ms)** | — | **`39.86`** | `40.21` | `40.77` | `+0.9%` |
| **ITL P50 (ms)** | — | `40.07` | `40.15` | **`38.27`** | `+0.2%` |
| **ITL P99 (ms)** | — | **`52.71`** | `62.92` | `86.03` | `+19.4%` |
| **E2EL Avg / P50 / P99 (ms)** | — | **`24,493`** / **`12,896`** / `196,393` | `24,638` / `13,213` / `197,160` | `25,330` / `14,484` / **`189,304`** | `+0.6% / +2.5% / +0.4%` |
| **Coordinator `dispatch_to_p` Avg / P50 / P99** | 飙升至 **`7,801.8 ms`** 熔断 | **`3.2 / 1.5 / 44.2 ms`** | `524.7 / 378.1 / 3,336.9 ms` | `533.7 / 376.3 / 3,651.7 ms` | **`+521.5 ms`** |
| **Python Render `Already borrowed` 回退** | 未开 Render | 未开 Render | `326 / 1,311 (24.8%)` | `143 / 1,308 (10.9%)`（第 5m59s 波峰 4s 连抛 18 次） | — |
| **Prefill 本地 HBM 命中率** | — | `14.45%` (`16.89M / 116.91M`) | **`17.21%`** (`19.81M / 115.12M`) | `16.64%` (`19.13M / 114.92M`) | **`+2.76 pp`** |
| **Prefill MemCache 条件命中率** | — | `86.63%` (`86.65M / 100.02M`) | `86.46%` (`82.41M / 95.31M`) | `86.55%` (`82.91M / 95.79M`) | `-0.17 pp` |
| **二级缓存综合覆盖率 (HBM+MMC)** | — | `88.56%` | **`88.79%`** | **`88.79%`** | `+0.23 pp` |

---

### 表 5A：客户 4 机环境（同机同卡 · `910B4` · `HDK 25.5.2`）AgentX 256K 900s 三组全指标对比

> **说明**：客户 Exp 2 / Exp 3 均在 4 台算力机上部署且未做 `node_selector` 隔离（控制面混布在 2 台 Prefill 上），且 Exp 2/3 相对 Exp 1 同时缺失 `jemalloc`（四机非共享盘未分发）。

| 核心指标 | [客户 Exp 1 · 原生 Docker 直拉](./configs/field_4node_exp1_direct/)<br>（Standalone 400 GiB · 有 jemalloc） | [客户 Exp 2 · Motor 纯池化](./configs/field_4node_exp2_motor_lb/)<br>（`3.2.0` RBG · `load_balance` · **4 机混布 Prefill** · 缺 jemalloc） | [客户 Exp 3 · Motor + KV 亲和](./configs/field_4node_exp3_motor_kva/)<br>（`3.2.0` RBG · `lw=0.3` · **4 机混布 Prefill** · 缺 jemalloc） | Exp 2 vs Exp 1 | Exp 3 vs Exp 2 | Exp 3 vs Exp 1 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **完成请求数 / 报错率** | `882` / `0.00%` | **`890`** / `0.00%` | `879` / `0.00%` | `+0.9%` | `-1.2%` | `-0.3%` |
| **总 Token 吞吐 (tok/s)** | `72,260.56` | **`73,050.22`** | `72,758.06` | **`+1.1%`** | `-0.4%` | `+0.7%` |
| **输出 Token 吞吐 (tok/s)** | **`497.92`** | `489.55` | `~491`（实时日志） | `-1.7%` | — | — |
| **单用户输出速率 (tok/s/user)** | `21.07` | **`21.86`** | `~22`（P50 实时） | `+3.7%` | — | — |
| **TTFT Avg (ms)** | **`4,126.80`** | `4,593.73` | `5,017.50` | **`+11.3%`** | `+9.2%` | **`+21.6%`** |
| **TTFT Min (ms)** | **`887.30`** | `1,383.90` | `1,326.42` | `+56.0%` | `-4.2%` | `+49.5%` |
| **TTFT P50 (ms)** | **`3,751.80`** | `3,949.38` | `4,364.02` | `+5.3%` | `+10.5%` | `+16.3%` |
| **TTFT P75 / P90 / P95 (ms)** | — / **`5,946`** / — | — / `6,635` / — | `5,587` / `7,156` / `9,187` | P90 `+11.6%` | P90 `+7.9%` | P90 `+20.4%` |
| **TTFT P99 (ms)** | **`11,479.86`** | `19,465.22` | `21,645.25` | **`+69.6%`** | `+11.2%` | **`+88.5%`** |
| **TTFT Max (ms)** | **`16,623.13`** | `19,578.17` | `21,849.02` | `+17.8%` | `+11.6%` | `+31.4%` |
| **TTST Avg / P50 (ms)** | `69.14` / `74.85` | `63.46` / `66.58` | **`60.40`** / **`59.19`** | `-8.2%` / `-11.0%` | `-4.8%` / `-11.1%` | `-12.6%` / `-20.9%` |
| **ITL Avg / P50 / P90 (ms)** | `48.51` / `48.32` / `56.49` | `48.12` / `46.66` / `54.79` | **`45.59`** / **`45.33`** / **`53.45`** | Avg `-0.8%` | Avg `-5.3%` | Avg `-6.0%` |
| **ITL P99 (ms)** | `64.97` | `82.93` | **`63.03`** | **`+27.6%`** | **`-24.0%`** | `-3.0%` |
| **E2EL Avg / P50 / P99 (ms)** | `27,562` / `15,083` / `211,847` | **`26,818`** / **`14,935`** / **`201,038`** | `26,981` / `15,180` / `208,994` | `-2.7% / -1.0% / -5.1%` | `+0.6% / +1.6% / +4.0%` | `-2.1% / +0.6% / -1.3%` |
| **Prefill 本地 HBM 命中率** | `~13.6%`（P0 `13.9%` / P1 `13.2%`） | `14.44%`（`15.86M / 109.83M`） | **`20.65%`**（`22.52M / 109.03M`，P0 `17.4%` / P1 `24.0%`） | `+0.8 pp` | **`+6.21 pp` (+43.0%)** | **`+7.05 pp`** |
| **Prefill MemCache 条件命中率** | `86.2%` / `86.7%` | **`86.72%`**（`81.49M / 93.97M`） | `85.76%`（`74.20M / 86.52M`，P0 `86.1%` / P1 `85.4%`） | `+0.5 pp` | `-0.96 pp` | `-0.5 pp` |
| **二级缓存综合覆盖率 (HBM+MMC)** | `~88.2%` | `88.64%` | **`88.70%`** | `+0.5 pp` | `+0.06 pp` | `+0.5 pp` |

### 表 5B：附 · 客户早期 1 小时真实业务 Trace（`12,696` 条请求，AISBench）历史对照

| 实验组 | 总吞吐 (tok/s) | TTFT Avg (ms) | TTFT P50 (ms) | TTFT P90 (ms) | TTFT P99 (ms) | TPOT Avg (ms) | E2EL Avg (ms) | Prefill HBM 命中 | MemCache (EXT) 命中 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- | :--- |
| **原生 Docker 直拉 + Standalone MemCache** | `24,334.77` | **`2,903.8`** | **`2,560.0`** | **`4,159.8`** | **`9,218.2`** | **`25.7`** | **`14,193.9`** | P 日志 `26.5%` | P 日志 `37.2%` |
| **Motor 早期 · 仅开池化（12-17）** | `24,219.90` | `4,757.2` | `2,763.4` | `5,302.9` | `71,270.9` | `29.3` | `17,235.4` | `/metrics` `19.42%`（P0 `26.8%` / P1 `24.0%`） | `/metrics` `73.44%`（P 日志 `37.1%`） |
| **Motor 早期 · 池化 + KV 亲和（12-17）** | `24,262.10` | `4,731.3` | `2,763.1` | `5,162.9` | `70,313.9` | `28.2` | `16,796.4` | `/metrics` `25.64%`（P0 `29.6%` / P1 `31.0%`） | `/metrics` `72.94%`（P0 `31.9%` / P1 `36.4%`） |
| **客户新版对照 · 单 MemCache（12-21）** | — | `5,500`（`5.5s`） | — | — | — | — | — | P0 `24.6%` / P1 `25.0%` | P0 `36.0%` / P1 `38.0%` |
| **客户新版对照 · MemCache + KV 亲和（12-21）** | — | **`5,300`**（`5.3s`，`-3.6%`） | — | — | — | — | — | **P0 `35.2%` / P1 `39.3%`** | P0 `27.4%` / P1 `29.5%` |

#### 微信群沟通原图实证（表 5A 命中率与四机非共享盘 `libjemalloc.so.2`）

![客户实验一与实验三缓存命中率实证](./assets/wechat_01_hit_rate.jpg)

![客户四机非共享盘与 libjemalloc 分发确认](./assets/wechat_03_nonshared_disk_jemalloc.png)

---

## 四、同实验跨环境观察表（表 6 / 7 / 8：先锚定底座差，不跨卡硬证）

> ⚠️ **阅读前提**：以下三张跨环境表涉及 **`910B3 + HDK 26.1.1` vs `910B4 + HDK 25.5.2`** 的硬件与驱动差异，**仅用于横向记录各环境实测值与底座差，不作为单一变量的直接因果证明**。

### 表 6：实验一横向观察（原生 Docker 直拉 · 锚定 `910B4/25.5.2` vs `910B3/26.1.1` 纯底座差）

| 核心指标 | [我方 · 实验一](./configs/lab_5node_exp1_direct/)<br>（`910B3` · `HDK 26.1.1`） | [客户 · 实验一](./configs/field_4node_exp1_direct/)<br>（`910B4` · `HDK 25.5.2`） | 客户 vs 我方（纯硬件/驱动底色差） |
| :--- | ---: | ---: | ---: |
| **完成请求数 / 报错率** | **`908`** / `0.00%` | `882` / `0.00%` | `-2.9%` |
| **总 Token 吞吐 / 输出吞吐 (tok/s)** | **`74,764`** / **`508.7`** | `72,261` / `497.9` | `-3.3%` / `-2.1%` |
| **TTFT Avg / P50 / P90 / P99 (ms)** | **`3,690`** / **`3,174`** / `6,158` / `12,852` | `4,127` / `3,752` / **`5,946`** / **`11,480`** | Avg **`+11.8%`** / P50 `+18.2%` |
| **ITL Avg / P50 / P99 (ms)** | **`46.14`** / **`46.16`** / `72.06` | `48.51` / `48.32` / **`64.97`** | Avg **`+5.1%`** |
| **E2EL Avg / P50 / P99 (ms)** | **`25,962`** / **`14,136`** / **`206,182`** | `27,562` / `15,083` / `211,847` | Avg `+6.2%` |
| **Prefill HBM / MemCache / 综合** | `15.04%` / `86.51%` / `88.54%` | `~13.6%` / `86.2%~86.7%` / `~88.2%` | 基本持平 |

### 表 7：实验二横向记录（纯 MemCache 池化 `load_balance` · 3 套环境并排记录，含多变量差异）

> ⚠️ 本表三列之间同时存在版本（`master` vs `3.2.0`）、`jemalloc`（有 vs 无）、芯片/驱动（`910B3/26.1.1` vs `910B4/25.5.2`）与控制面落位多个差异，请结合各自**同机直拉基线相对增幅**参考，勿直接减绝对 ms。

| 核心指标 | [我方 5 机 · Exp 2](./configs/lab_5node_exp2_motor_lb/)<br>（`910B3` · `master` · 独立 5 机 · 有 jemalloc） | [我方 4 机 · Group C](./configs/lab_4node_320_groupC_isolated_exp2/)<br>（`910B3` · `3.2.0` · 放 Decode · 无 jemalloc） | [客户 4 机 · Exp 2](./configs/field_4node_exp2_motor_lb/)<br>（`910B4` · `3.2.0` · 放 Prefill · 缺 jemalloc） |
| :--- | ---: | ---: | ---: |
| **完成请求数 / 总吞吐 (tok/s)** | `970` / `82,906`（较同机直拉 `+10.9%`） | `958` / `81,865`（较同机直拉 `+9.5%`） | `890` / `73,050`（较同机直拉 `+1.1%`） |
| **TTFT Avg (ms)** | `3,842`（较同机直拉 `+4.1%`） | **`3,695`**（较同机直拉 `+0.1%`） | `4,594`（较同机直拉 **`+11.3%`**） |
| **TTFT P50 / P90 / P99 (ms)** | `3,303` / `5,836` / `15,011` | `3,473` / **`5,443`** / **`9,108`**（较直拉 `-29.1%`） | `3,949` / `6,635` / `19,465`（较直拉 **`+69.6%`**） |
| **ITL Avg / P50 / P99 (ms)** | **`37.91`** / **`37.17`** / `66.83` | `39.86` / `40.07` / **`52.71`** | `48.12` / `46.66` / `82.93`（较直拉 `+27.6%`） |
| **E2EL Avg / P50 / P99 (ms)** | `23,765` / `12,659` / `193,397` | `24,493` / `12,896` / `196,393` | `26,818` / `14,935` / `201,038` |
| **Prefill HBM / MemCache / 综合** | `15.75%` / `86.65%` / `88.75%` | `14.45%` / `86.63%` / `88.56%` | `14.44%` / `86.72%` / `88.64%` |

### 表 8：实验三横向记录（MemCache + KV 亲和 · 4 组并排记录，含多变量差异）

| 核心指标 | [我方 5 机 · Exp 3](./configs/lab_5node_exp3_motor_kva/)<br>（`910B3` · `master` · **Rust Render** · 独立 5 机） | [我方 4 机 · Group B](./configs/lab_4node_320_groupB_isolated_exp3/)<br>（`910B3` · `3.2.0` · 放 Decode · PyRender · 独立压测） | [我方纯 4 机 · MultiDep](./configs/lab_4node_320_multidep_jemalloc_exp3/)<br>（`910B3` · `3.2.0` · **Decode 同机压测** · 有 jemalloc） | [客户 4 机 · Exp 3](./configs/field_4node_exp3_motor_kva/)<br>（`910B4` · `3.2.0` · 放 Prefill · `lw=0.3`） |
| :--- | ---: | ---: | ---: | ---: |
| **完成请求数 / 总吞吐 (tok/s)** | **`969`** / **`83,152`** | `944` / `80,027` | `938` / `79,376` | `879` / `72,758` |
| **TTFT Avg (ms)** | **`3,561`**（较直拉 `-3.5%`） | `3,983`（较直拉 `+8.0%`） | `4,994` | `5,018`（较同机直拉 `+21.6%`） |
| **TTFT P50 / P90 / P99 (ms)** | **`2,959`** / **`5,587`** / `16,026` | `3,588` / `6,445` / **`10,909`** | `3,836` / `9,753` / `19,657` | `4,364` / `7,156` / `21,645` |
| **ITL Avg / P50 / P99 (ms)** | **`38.55`** / **`38.09`** / **`62.65`** | `40.21` / `40.15` / `62.92` | `40.77` / `38.27` / `86.03` | `45.59` / `45.33` / `63.03` |
| **Prefill HBM / MemCache / 综合** | **`24.29%`** / `86.09%` / **`89.46%`** | `17.21%` / `86.46%` / `88.79%` | `16.64%` / `86.55%` / `88.79%` | `20.65%` / `85.76%` / `88.70%` |

---

## 五、4 机控制面放 Prefill vs 放 Decode：当前已观测事实、间接线索与正在补跑的单变量实验（表 9 / 10）

> **严守科学严谨性**：绝不用客户 `910B4` 去直接对比我方 `910B3` 来宣称“已单变量证明”。下面将**同机同卡已观测事实**与**正在紧急补跑的严格单变量实验**严格分开列出。

### 表 9：我方同一套 4 台 `910B3` 集群内部 —— 控制面放 Prefill vs 放 Decode 对照（待补跑 1 组严格单变量）

| 实验场景（全在同 4 台 `910B3` · `HDK 26.1.1` · `3.2.0` 镜像） | 控制面放 **Prefill 机** | 控制面放 **Decode 机** | 是否严格单变量？ |
| :--- | :--- | :--- | :---: |
| **实验二（纯池化 `load_balance`，无 Render 干扰）** | **`Group C-Prefill`：🔄 正在紧急补跑（900s）**<br>（与 Group C 100% 同配置，**唯一改动 = 5 个 `*_node_selector` 指向 Prefill**） | **Group C（已测）**：<br>吞吐 `81,865 tok/s` · TTFT Avg **`3,695 ms`** / P50 `3,473 ms` / P99 **`9,108 ms`** · ITL `39.86 ms` | **待 `Group C-Prefill` 跑完即成 100% 严格单变量铁证** |
| **实验三（KV 亲和）** | **Group A（已测）**：<br>**预热即熔断崩盘**（`dispatch_to_p` 飙至 `7,801.8 ms` → Prefill 熔断 → Decode 死锁重启） | **Group B（已测）**：<br>**0 报错稳跑** · 吞吐 `80,027 tok/s` · TTFT Avg `3,983 ms` / P99 `10,909 ms` · `dispatch_to_p 524.7 ms` | **⚠️ 多变量对比**（Group A 同时未开 Render 且 `lw=0.3`，故仅证明“混布+关 Render 必崩”，尚不能拆出纯 PD 落位差值） |

### 表 10：同机单变量补跑完成前的间接线索（为什么理论上 4 机放 Decode 优于放 Prefill）

1. **Prefill 与 Decode 的 Host CPU 敏感度差异**：Prefill（`DP2×TP8`）处理 `64K–185K` 长输入，除 NPU 算力外还要扛高频分词、块哈希、MemCache 元数据查询及 `206 GiB` Engram 主机内存带宽；而 Decode（`DP8×TP2`）在 `c=32` 下每 DP 平均仅 `2.7` 条请求（不到 20% 容量）且跑在 `FULL_DECODE_ONLY` NPU 图模式下，Host CPU 远比 Prefill 宽裕。
2. **跨环境间接线索（不可直接跨卡比绝对值）**：客户同机（`910B4`）下，控面混布 Prefill 的 Exp 2 相对其同机直拉 Exp 1，TTFT Avg 慢 `+11.3%`、TTFT P99 暴涨 `+69.6%`（`11.48s → 19.47s`）；而我方同机（`910B3`）下，控面放 Decode 的 Group C 相对我方直拉 Exp 1，TTFT Avg 仅 `+0.1%`、TTFT P99 反而降 `-29.1%`（`12.85s → 9.11s`）。——但因为客户 Exp 2 同时还缺 `jemalloc`，**最终定论仍以表 9 正在补跑的同机单变量 `Group C-Prefill` 为准**。

---

## 六、核心变量拆解矩阵：Render 四态、KV 亲和门票账、`jemalloc` 与客户进度核查（表 11 / 12 / 13 / 14）

### 表 11：`libjemalloc.so.2` 开 vs 关对照（⚠️ 已有对比混杂多变量，正在同机补跑严格单变量）

| 对比组（均为我方 `910B3` `3.2.0` 4 机） | `jemalloc` | 其余是否一致？ | Decode ITL P50 | TTFT Avg / P99 | 说明 |
| :--- | :---: | :--- | ---: | ---: | :--- |
| **Group B（已测）** | ❌ 无 | RBG · 独立压测机 · `4K=1` · KV 亲和 | `40.15 ms` | `3,983 / 10,909 ms` | 无 jemalloc |
| **MultiDep（已测）** | ✅ **`maps=4`** | **⚠️ 变了 3 个额外变量**：`multi_deployment` + **Decode 同机压测** + 无 `4K=1` | **`38.27 ms`** (`-4.7%`) | `4,994 / 19,657 ms` | ITL P50 改善但 TTFT 被同机压测污染，**不能直接算 `jemalloc` 对 TTFT 的纯影响** |
| **Group C（已测） vs `Group C-jemalloc`（🔄 紧急补跑中）** | ❌ 无 vs ✅ **有** | **✅ 100% 锁死其余所有参数**（同 4 台 `910B3`、同 RBG、同 `load_balance`、同控面放 Decode、同独立压测机） | `40.07 ms` vs **待回填** | `3,695 / 9,108 ms` vs **待回填** | **跑完即成 `jemalloc` 对 TTFT & ITL 纯收益的 100% 单变量铁证** |

### 表 12：Render 架构四态对比（✅ 已在同集群真机实锤）

| Render 形态 | 所属版本与部署方式 | `dispatch_to_p` 实测开销 | 高并发异常 / 报错 | 最终 TTFT 表现 |
| :--- | :--- | ---: | :--- | :--- |
| **① 关 Render + 4 机混布**（Group A） | `3.2.0` RBG 未配 `render_config` | 飙升至 **`7,801.8 ms`** | `httpx` 超时 → `CircuitBreaker` 熔断 → Decode 死锁 | **预热即崩盘** |
| **② `3.2.0` 旧版 Rust Render** | 新版 RBG + `3.2.0` 镜像省略 `backend` | —（请求直接拒收） | `vllm-rs` 将缺省采样参数序列化为 `null` → **`100% 返 HTTP 400`** | **完全不可用** |
| **③ `3.2.0` Python Render**（Group B） | `3.2.0` (`backend: "python"`) | Avg **`524.7 ms`** / P99 **`3,337 ms`** | 共享 HF `tokenizers` 抛 **`RuntimeError: Already borrowed`**（`326 / 1,311 = 24.8%`） | Group B `3,983 ms`（严格单变量慢于 Group C **`+288 ms`**） |
| **④ 修复版 Rust Render**（5 机 Exp 3） | `MindIE-Motor master`（`>= 3.3.0` 路线） | 仅 **`~67 ms`** | **`0` 次 `Already borrowed`，`0` 报错** | **`3,561 ms`**（严格单变量快于 Exp 2 **`-281 ms (-7.3%)`**） |

### 表 13：KV 亲和「收益 vs 门票」算账 + 为何 HBM 涨 `+8.54 pp` 而 MemCache 条件命中率不降

$$\text{最终 TTFT 净变化} = \text{开启亲和新增的 Render / 调度 / 排队成本（门票）} - \text{多命中 HBM 省下的 MemCache 读取与重算耗时（收益）}$$

- **5 机 `master` Exp 3（严格单变量）**：省下 `~350 ms` − Rust Render 门票 `~67 ms` = **净赚 `-281 ms`（TTFT Avg `3,842 → 3,561 ms`，P50 `-10.4%`）**。
- **4 机 `3.2.0` Group B（严格单变量）**：省下 `~230 ms` − Python Render 门票 `525 ms` = **净亏 `+288 ms`（TTFT Avg `3,695 → 3,983 ms`）**。
- **为何 HBM 涨 `+8.54 pp` 而 MemCache 条件命中率几乎不变（`86.65% → 86.09%`）**：`External prefix cache hit rate` 分母是「**HBM 没命中后**才去查池的 token」。Exp 3 的查池总量从 `99.30M` 明显降至 `89.32M`（**绝对查池 RDMA 搬运量减少 `-10.0%`**），只是分母同比例缩小所以条件比率仍维持 `~86%`，综合二级缓存覆盖率从 `88.75%` 实打实涨至 **`89.46%`**。

![KV 亲和静态参数敏感性与自适应演进共识](./assets/wechat_02_kv_affinity_discussion.png)

### 表 14：客户侧已做对的 5 项 vs 尚未闭环的 5 项核查清单

| 分类 | 序号 | 核查项 | 状态与实证依据 |
| :--- | :-: | :--- | :--- |
| **客户已做对（5 项）** | 1 | **P/D 引擎与模型参数与直拉对齐** | `DP2×TP8 / DP8×TP2`、`enable_dsa_cp`、`dspark`、`engram`、`dshm_size=512Gi` 均已配齐 |
| | 2 | **4 机 6×`node_selector` 控制面隔离已落地** | 最新 8 个 Pod 分布证实：2 个 Prefill 独占 2 机，4 个控制面 Pod 全落到 2 台 Decode 机 |
| | 3 | **切回 `3.2.0` 原版 Deployer + `multi_deployment` 并补全 `render_config.launch_args`** | 解决 `rbg` 不兼容与 `Unknown quantization method: ascend`，并改用 `lw=1.5` |
| | 4 | **避开 `VLLM_USE_V2_MODEL_RUNNER=1` 冲突** | 保持 `VLLM_USE_V2_MODEL_RUNNER=0`，保住 `enable_dsa_cp` |
| | 5 | **旧混布态基线与命中率已完整落盘** | 跑完 256K 900s Exp 1/2/3 三组对照，实证 MemCache `85.8%~86.7%` 与 KV 亲和 `HBM 20.65%` |
| **尚未闭环（5 项）** | 1 | **新版 `multi_deployment` 的 `mmc-local-inprocess.conf` 未验真** | 易残留默认 `device_sdma`/`0GB`，或把单 Worker 填成 `50GB/100GB` 引发 8 倍内存放大 |
| | 2 | **隔离后的新集群尚未跑通 `HTTP 200` 与 900s 复测** | 隔离版 Exp 2 至今未出过正式 900s 成绩 |
| | 3 | **4 机 `/root/.cache/libjemalloc.so.2` 尚未用 `/proc/<pid>/maps` 实装验真** | 四机非共享盘，需逐机确认同 SHA-256 且 4 个引擎进程均已加载 |
| | 4 | **`3.2.0` 路线未定（隔离 Exp 2 vs 升版 `>= 3.3.0` 开 Rust Render Exp 3）** | 在 `3.2.0` 上 `load_balance` 快于 PyRender Exp 3；要拿亲和净加速需升级 `>= 3.3.0` |
| | 5 | **驱动底座 (`25.5.2`) 与压测并发 (`c=32`) 未拉满** | 驱动比我方低一版，且 `c=32` 仅用到 Decode `20%` 容量 |

---

## 七、客户侧其他支撑接手后「MemCache 初始化起不来 + core dump 为空」日志法医复盘

> 对应逐字还原配置目录：[`configs/field_other_support_decode_oom_50gb/`](./configs/field_other_support_decode_oom_50gb/)。

### 7.1 纠正三个常见误判（基于 2,162 行 Decode 失败日志逐行实证）

| 常见猜测 | 原始日志逐行实证 | 判定 |
| :--- | :--- | :---: |
| 猜测 A：只有 Prefill 占 206 GiB Engram，Decode 内存宽裕 | **L582–L600 实锤**：故障 Pod 就是 **Decode Pod**（`kv_role='kv_consumer'`, `DP=8, TP=2`, 单机 8 Worker），且 Decode **同样注册了 `206 GiB` Engram 锁页主机内存** | ❌ 已纠正 |
| 猜测 B：是不是 `mmc-local-inprocess.conf` 忘了改 `device_sdma` 或 `0GB` | **L1081–L1090 实锤**：`protocol = device_rdma` 配置正确，且 `ConfigStore (:50089)`、`smem_init`、`hybm_init`、`OpenDevice(rankId=8..15)` **全部成功** | ❌ 已纠正 |
| 猜测 C：是不是触发了 `halMemAlloc ret:6` 抛 Python 异常或 `WaitQpReady` 段错误 | 全篇 2,162 行日志 **0 条 `HYBM ERROR`**、**0 条 `AssertionError`**、**0 条 `Segfault`** | ❌ 已纠正 |

### 7.2 精确死亡时间线与头号嫌疑（待宿主机 `dmesg` 一锤定音）

| 日志行号 / 时间 | 关键原始事实 | 工程含义 |
| :--- | :--- | :--- |
| **L28–L34** | `Found ulimit of 1024 and failed to automatically increase` | 额外隐患 1：`ulimit -n` 仅 `1024`（直拉 Docker 显式给了 `65536`） |
| **L582–L600** | Decode 注册 `51.50 GiB × 2 layers × 2 TP = 206 GiB` Engram host memory | Decode 与 Prefill 一样先吃掉 `206 GiB` 主机内存 |
| **L609** | 加载 `727.68 GiB` 模型权重前打印 **`Available RAM: 661.41 GiB`** | 可用内存余量已亮红灯 |
| **L941–L943** | `HCCL_INTRA_ROCE_ENABLE=(unset)` → `roce_mode=false` | 额外隐患 2：A2 集群漏配 `HCCL_INTRA_ROCE_ENABLE=1` |
| **L1081–L1090** | `protocol = device_rdma`、**`dram.size = 50GB`**、`best_effort = true`、`OpenDevice` 全成功 | InProcess 模式下 8 Worker 各自锁 `50GB` = **单机强锁 `400 GiB` DRAM** |
| **08:25:00.518 → 08:25:01** | **第 1 波**：`DP4` & `DP7` 刚进入 `AllocDramMem(50GB)` → `pid=6135` & `pid=6134` 静默死亡（`exit code: None`） | 零报错、零 traceback、零 Segfault |
| **08:25:01.239 → 08:25:04** | **第 2 波**：`DP6` & `DP5` 刚进入 `AllocDramMem(50GB)` → `pid=6164` & `pid=6171` 静默死亡（`exit code: None`） | 头号嫌疑：内核/cgroup **OOM Killer 发 `SIGKILL(9)`**（被 `SIGKILL` 杀死的进程不打印任何日志、也绝不生成 core dump） |

### 7.3 离线无外网、无 GDB 环境 1 分钟 3 条验证命令

```bash
# 1) 在失败的 Decode 宿主机上查内核 OOM 铁证（看到 Killed process / Out of memory 即终判）
dmesg -T | grep -iE 'oom|killed process|out of memory|page allocation failure' | tail -n 30

# 2) 查剩余内存、连续 2MB 大页 (order9) 与 Pod 退出码 (ExitCode=137 / OOMKilled)
free -h && awk '{s+=$14} END {print "order9_2MB_pages=" s+0}' /proc/buddyinfo
kubectl -n mindie-motor describe pod <FAILED_DECODE_POD> | grep -iE 'Reason|Exit Code|OOM|Limits|Requests'

# 3) 立即验证解法：把 mmc-local-inprocess.conf 的 dram.size 从 50GB 降回 12GB（单机 96 GiB），
#    补上 ulimit -n=65536 与 HCCL_INTRA_ROCE_ENABLE=1，清页缓存后再拉起
sync && echo 3 > /proc/sys/vm/drop_caches
```

---

## 八、我方在 4 机 `3.2.0` 中亲手踩过并全部解决的 8 个工程坑

| # | 踩坑现象 | 真实根因 | 已验证解法 |
| :-: | :--- | :--- | :--- |
| **1** | **换 `3.2.0` 镜像自带 Deployer 后 MemCache 0 容量或首请求挂死 180s (`HTTP 499`)** | 镜像自带 `mmc-local-inprocess.conf` 默认写着 `protocol = device_sdma` 和 `dram.size = 0GB`，`common.sh` 不会为 A2 自动改写 | 修改当前 `deployer` 目录下的 `mmc-local-inprocess.conf`：`protocol = device_rdma`、`dram.size = 12GB`、`log_level = error` |
| **2** | **`initialize_from_config` 报 `halMemAlloc ret:6` / `VllmWorker died`** | 权重 Page Cache 把连续 2MB 大页（`order9`）打碎归零；反汇编 `libmf_hybm_core.so` 实锤 `MF_HYBM_ENABLE_4K_PAGE` 默认 `0` | 拉起前在 4 台宿主机执行 `sync && echo 3 > /proc/sys/vm/drop_caches` 保证 `order9 >= 60,000`（或配 `MF_HYBM_ENABLE_4K_PAGE=1` 兜底） |
| **3** | **把直拉 `100GB` 或 `50GB` 照搬进 Motor 导致启动 OOM / P99 飙升** | 直拉是 Standalone（每机 **1** 进程管 `100GB`），Motor 是 InProcess（每机 **8** Worker 各自锁内存，**8 倍放大**） | 对齐直拉填 **`12GB`**（`384 GiB`）；干净 1.5T 整机扩容甜点 **`32GB ~ 48GB`** |
| **4** | **`deploy.py` 报 `ValueError: deploy_mode must be one of [...], got: rbg`** | 从 `3.2.0` 镜像拷出的原版 `deployer` 尚不支持 `rbg` | 原版 Deployer 设 `deploy_mode: "multi_deployment"`；新版 RBG Deployer 下 4 机带 `node_selector` 务必设 `gang_scheduling: false` |
| **5** | **`vllm-render` 启动报 `Unknown quantization method: ascend`** | `multi_deployment` 纯 CPU Render 容器读 w8a8 权重触发量化校验失败 | 在 `render_config.launch_args` 显式加 `"hf_overrides": {"quantization_config": null}` |
| **6** | **新版 RBG Deployer 配 `render_config: {"enable": true}` 100% 返 `HTTP 400`** | 省略 `"backend"` 默认走 `3.2.0` Rust Render，把未传采样字段序列化成 `null` | `3.2.0` 上必须显式写 `"backend": "python"`；要享 Rust Render 加速需升 `MindIE-Motor >= 3.3.0` |
| **7** | **4 机混布 + 关 Render 触发 `dispatch_to_p` 飙到 `7.8s` → 熔断 → Decode 死锁** | 控制面抢 Prefill CPU + 同步分词超时触发 `pd_hybrid` 降级打到 `FULL_DECODE_ONLY` Decode | 6×`node_selector` 隔离控制面至 Decode，且开 KV 亲和必须开 Render |
| **8** | **照抄新典配 `VLLM_USE_V2_MODEL_RUNNER=1` 报错 `DSA-CP is not supported by Model Runner V2`** | `DP2×TP8` 长上下文强依赖 `enable_dsa_cp: true`，与 Model Runner V2 互斥 | `env.json` 中必须保持 **`VLLM_USE_V2_MODEL_RUNNER=0`** |

---

## 九、压测数据集、统计口径与落地路线选型建议

- **数据集**：`semianalysisai/cc-traces-weka-062126-256k`（Revision `8fecd2fc56694469f758f0afbbb6335ad3043740`，`traces.jsonl` `568,864,747 bytes`，SHA-256 `e39cd2ff3eba21d4a3664be51da743ac3d2149a1933898cafc7bfeac8147eeef`，拆分为 `393` 个独立 JSON；ISL `P50≈65K / P90≈137K / P99≈184K`，OSL `P50≈215 / P99≈4,200`，理论前缀缓存命中上限 `94.5%~95.1%`）。
- **工具链**：`AISBench/benchmark`（`ais_bench_benchmark==3.1.0`, `--mode agentx_raw`）+ `agentx-harness==1.0.13`（`aiperf==1.0.13`），封装为离线镜像 `dsv41-agentx-bench:v1`，统一 `--concurrency 32 --benchmark-duration 900.0 --endpoint /v1/chat/completions --model dsv41 --custom-dataset-type weka_trace`。

| 业务目标 | 推荐落地方案 | 参考配置一键跳转 |
| :--- | :--- | :--- |
| **留在官方 `3.2.0` 镜像，追求 4 机最低 TTFT 与最高稳态吞吐** | **4 机控制面全放 Decode（6×`node_selector`）+ `load_balance`（关 KV 亲和与 Python Render）+ 4 机同 SHA-256 `libjemalloc.so.2` + `dram.size=12GB` + 外部独立压测机** | [Group C 配置](./configs/lab_4node_320_groupC_isolated_exp2/) 或将 [MultiDep 配置](./configs/lab_4node_320_multidep_jemalloc_exp3/) 切回 `load_balance` |
| **追求 KV 亲和净加速，TTFT 全面反超实验二与直拉** | 升级至包含修复版 Rust Render 的 **`MindIE-Motor >= 3.3.0`** 镜像，开启 `kv_cache_affinity` + Rust Render（`~67 ms`、0 报错）+ 4 机控制面放 Decode | [我方 5 机 Exp 3 配置](./configs/lab_5node_exp3_motor_kva/)（叠加 6×`node_selector`） |
| **立即修复客户侧 Decode `MemCache` 初始化静默失败** | 把 `dram.size` 从 `50GB` 降回 **`12GB`**（单机 96 GiB），清页缓存、提 `ulimit -n=65536`、补 `HCCL_INTRA_ROCE_ENABLE=1`，并执行第 7.3 节 `dmesg` 确认 OOM 记录 | [Decode 失败还原配置](./configs/field_other_support_decode_oom_50gb/) |
