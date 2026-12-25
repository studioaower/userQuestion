# DeepSeek-V4.1-Flash（Atlas 800I A2 · 4 机 32 卡）MindIE-Motor + MemCache + KV 亲和全量复现、多维数据证明与故障复盘报告

- **报告时间**：`2026-12-24 23:03 PST`（美国旧金山时间）
- **核心覆盖**：
  1. **环境与版本号全量对齐核验**（我方 5 机 vs 我方 4 机 vs 客户 4 机天翼云 A2，逐项明示差异，绝不虚报“全对齐”）；
  2. **14 张定量证明表格**：不仅给出三套环境各自完整分位数据（Avg / Min / P50 / P75 / P90 / P95 / P99 / Max + ITL + E2EL + 吞吐 + 二级缓存），还给出**同实验三方横向表**、**4 机控制面部署在 Prefill 机 vs Decode 机 vs 独立第 5 机的 PD 落位铁证表**，以及 **`jemalloc`、Render 四态、压测机落位、KV 亲和收益账、客户已做/未做核查**的逐项单变量证明表；
  3. **12 组实验配置一键跳转**：所有实验的 3 件套配置文件（`user_config.json` / `env.json` / `mmc-local-inprocess.conf` 或直拉脚本）统一归档于 [`configs/`](./configs/README.md)，主文点击链接直达，避免大段 JSON 干扰阅读；
  4. **3 张微信沟通原图实证** + **客户侧其他支撑接手后「MemCache 初始化起不来、无日志、core dump 为空」2,162 行 Decode 失败日志法医复盘** + **我方 4 机亲手闭环的 8 个工程坑**。

---

## 目录导航

- [核心结论速览（30 秒看懂 5 条铁证）](#核心结论速览30-秒看懂-5-条铁证)
- [一、我方自测环境与客户环境全景对照（表 1）](#一我方自测环境与客户环境全景对照表-1)
- [二、全量 12 组实验配置文件一键跳转表（表 2A / 2B）](#二全量-12-组实验配置文件一键跳转表表-2a--2b)
- [三、三套环境各自全分位实测总表（表 3 / 4 / 5A / 5B）](#三三套环境各自全分位实测总表表-3--4--5a--5b)
- [四、同实验跨环境横向对比（表 6 / 7 / 8：剥离硬件驱动底色差）](#四同实验跨环境横向对比表-6--7--8剥离硬件驱动底色差)
- [五、【核心证明】4 机控制面部署在 Prefill 机 vs Decode 机 vs 独立第 5 机（表 9 / 10）](#五核心证明4-机控制面部署在-prefill-机-vs-decode-机-vs-独立第-5-机表-9--10)
- [六、五大关键变量逐项单变量证明矩阵（表 11 / 12 / 13 / 14）](#六五大关键变量逐项单变量证明矩阵表-11--12--13--14)
- [七、客户侧其他支撑接手后「MemCache 初始化起不来 + core dump 为空」日志法医复盘](#七客户侧其他支撑接手后memcache-初始化起不来--core-dump-为空日志法医复盘)
- [八、我方在 4 机 `3.2.0` 中亲手踩过并全部解决的 8 个工程坑](#八我方在-4-机-320-中亲手踩过并全部解决的-8-个工程坑)
- [九、压测数据集、统计口径与落地路线选型建议](#九压测数据集统计口径与落地路线选型建议)

---

## 核心结论速览（30 秒看懂 5 条铁证）

1. **4 机部署时，控制面放 Prefill 机还是放 Decode 机，TTFT 差距天壤之别（见第 5 节表 9 & 表 10）**：
   - **放 Prefill 机（混布）**：Prefill 跑 `DP2×TP8` 长上下文（64K–185K）且绑定 206 GiB Engram 主机内存，极度怕抢核。实测实验二（客户 Exp 2）TTFT Avg 相对同机直拉劣化 **`+11.3%`**、TTFT P99 飙升 **`+69.6%`（`11.48s → 19.47s`）**；实验三在未开 Render 时直接**预热熔断崩盘（我方 Group A，`dispatch_to_p` 飙至 `7,801.8 ms` → Decode 死锁重启）**，即使稳跑（客户 Exp 3）TTFT Avg 也劣化 **`+21.6%`（`5,017.5 ms`）**、P99 达 **`21.65s`**。
   - **挪到 Decode 机（6×`node_selector` 隔离，Prefill 独占 2 机）**：实验二（我方 Group C）**TTFT Avg 直接拉平直拉（`3,695 vs 3,690 ms`），反超 5 机实验二（`3,842 ms`），TTFT P99 暴降至 `9,108 ms`（比 5 机 `-39.3%`、比直拉 `-29.1%`），吞吐 `81,865 tok/s`（仅差 5 机 `-1.3%`），且 Decode 自身 ITL Avg 仅差 `1.95 ms`、ITL P99 反而更低（`52.71 ms`）**！实验三（我方 Group B）立刻从崩盘变为 **0 报错稳跑**，TTFT P99 砍半至 `10,909 ms`。
2. **此前客户实验一 / 二 / 三均已成功拉起 MemCache 且持续高命中**：MetaService 实测上报 `192 GiB / 2 台 Decode`（`12 GB/卡`），Prefill 控制台与 `/metrics` 实测外部前缀缓存命中率 **`85.4% ~ 86.7%`**（见表 5A 及微信群原图 1）。
3. **为什么 KV 亲和命中率明明涨了，在 4 机 `3.2.0` 上反而跑不过负载均衡（见表 12 & 表 13）**：不是 KV 亲和没用，而是 **`3.2.0` 镜像的“门票费”超过了收益**——`3.2.0` 自带 Rust Render 存在序列化 `null` 的 Bug（100% 返 `HTTP 400`），只能走单进程 Python Render（高并发下 `24.8%` 抛 `RuntimeError: Already borrowed`，把 `dispatch_to_p` 推高到 **`525 ms`**），吃掉了 HBM 亲和省下的 `~230 ms`。升级至修复 Rust Render（`~67 ms`、0 报错）的 `Motor master`（`>= 3.3.0` 路线）后，**TTFT Avg 立刻降至 `3,561 ms`（比实验二 `-7.3%`）、P50 降至 `2,959 ms`（`-10.4%`），全面反超实验二与直拉（见表 3）**。
4. **`libjemalloc.so.2` 收益与压测机落位影响均已单变量定量实锤（见表 11 & 表 10）**：同为 4 机 `3.2.0` + PyRender，启用 `libjemalloc.so.2` 后 Decode **`ITL P50` 从 `40.15 ms` 降至 `38.27 ms`（`-4.7%`，比直拉快 `-17.1%`）**，且清大页后无需降级 `MF_HYBM_ENABLE_4K_PAGE=1`；但把压测容器也塞进 Decode 机（凑纯 4 机）会把 TTFT P99 从 `10.91s` 拉长到 `19.66s`、ITL P99 拉长到 `86.03 ms`。
5. **客户侧其他支撑接手后「MemCache 初始化起不来 + 采集 core dump 为空」的日志法医实锤（见第 7 节）**：2,162 行 Decode 启动失败日志证明，`protocol = device_rdma`、`ConfigStore (:50089)`、`smem_init`、`hybm_init`、`OpenDevice` **全部成功**；真正原因是在单机 `Available RAM` 仅剩 **`661.41 GiB`**（Decode 自身已锁 `206 GiB` Engram、尚未加载 `727.68 GiB` 权重）的情况下，把 InProcess 单 Worker `dram.size` 设成了 **`50GB`（8 Worker 合计强锁 `400 GiB/机`）**，触发 4 个 Worker 在 `08:25:01` / `08:25:04` 分两波**零 `ERROR`、零 traceback、零 Segfault 静默死亡（`exit code: None`）**——头号嫌疑为 Linux / cgroup **OOM Killer (`SIGKILL`)**（`SIGKILL` 绝不会吐 core dump）。

---

## 一、我方自测环境与客户环境全景对照（表 1）

> 严守**不虚报“全对齐”**原则：逐项列出芯片、驱动、MindCluster、MMC、镜像、控制面拓扑与 `jemalloc` 状态，所有差异全部透明标出。

| 核验维度 | 我方 5 机基线环境（Exp 1/2/3） | 我方严格 4 机 `3.2.0` 复现环境（Group A/B/C & MultiDep） | 客户 4 机环境（天翼云 A2） | 对齐结论 |
| :--- | :--- | :--- | :--- | :---: |
| **硬件与芯片子型号** | Atlas 800I A2 · 8× Ascend **`910B3`** / 机 (`aarch64`) | Atlas 800I A2 · 8× Ascend **`910B3`** / 机 (`aarch64`) | Atlas 800I A2 · 8× Ascend **`910B4`** / 机 (`aarch64`) | **⚠️ 芯片子型号不同（跨机不直接比绝对 ms，优先比同机相对变化率）** |
| **NPU 驱动（HDK）** | **`26.1.1`** | **`26.1.1`** | **`25.5.2`** | **⚠️ 驱动不同（实测底色差见表 6）** |
| **OS / 内核 / 页大小** | Ubuntu 22.04.4 · Linux `5.15.0-94-generic` · `4KB` | 同左 | Ubuntu 22.04 · `aarch64` · 四机**非共享独立本地盘** | 基本一致（注意四机非共享盘） |
| **K8s / 容器运行时** | K8s `v1.28.15` · `containerd 2.2.1` | 同左 | 离线无外网 K8s 集群（无 GDB，`kubectl logs` 受限） | 运维条件不同 |
| **MindCluster / 调度器** | `volcano-npu_v26.3.0` · RBG `v0.8.0` | `volcano-npu_v26.3.0` · RBG `v0.8.0` / `multi_deployment` | MindCluster **`v26.0.0`**（RBG / `multi_deployment`） | **⚠️ MindCluster 小版本不同** |
| **CANN / Python / PyTorch** | CANN **`9.2.1`** · Python `3.12.16` · `torch 2.10.0` / `torch_npu 2.10.0.post7` · `transformers 5.14.1` | 同左（镜像内一致） | 同左（同一官方发布镜像内完全一致） | **✅ 100% 一致** |
| **vLLM / vLLM-Ascend** | `vllm 0.30.0` · `vllm-ascend 0.30.0` | `vllm 0.30.0` · `vllm-ascend 0.30.0` | `vllm 0.30.0` · `vllm-ascend 0.30.0` | **✅ 100% 一致** |
| **MemCache / MemFabric** | `memcache_hybrid 1.3.0` · `memfabric_hybrid 1.3.0` · `mooncake-transfer-engine 0.3.13` | 同左 | `memcache_hybrid 1.3.0` · `memfabric_hybrid 1.3.0`（日志实证 commit `9dc22e2a`） | **✅ 100% 一致** |
| **MindIE-Motor 镜像** | `MindIE-Motor master (d9183c8f)`（含修复版 Rust Render） | 官方 `mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12`<br>Digest `sha256:3bbd0d99...` | 同款官方 `3.2.0-vllm_ascend0.30.0` 镜像 | **✅ 4 机复现组 100% 一致** |
| **算力拓扑（P / D）** | 2P（`DP2×TP8, EP`）+ 2D（`DP8×TP2, EP`）= 32 卡 | 同左 | 同左 | **✅ 100% 一致** |
| **物理节点与控制面拓扑** | **5 机**（第 5 机独立跑控制面 + 压测） | **严格 4 机**：Group A 混布 Prefill；Group B/C/MultiDep 用 6×`node_selector` 隔离至 Decode | **4 机**：Exp 2/3 实测时混布 Prefill；后期改 6×`node_selector` 隔离但未跑完 900s 复测 | **✅ Group A/B/C/MultiDep 严格对齐 4 机** |
| **`libjemalloc.so.2`** | `libjemalloc2 5.2.1`（容器内置） | Group A/B/C 无；MultiDep 组挂载 `/root/.cache/libjemalloc.so.2`（`432,784 B`，SHA-256 `6fa9db2a...`，`jemalloc_maps=4`） | Exp 1 有效；Exp 2/3 因 `3.2.0` 镜像缺该 `.so` 且四机非共享盘未生效；后期补拷至 4 机 `/root/.cache/` | **✅ 已闭环验证** |
| **模型与压测数据集** | `DeepSeek-V4.1-Flash-1017-w8a8`（152 文件，`727.81 GiB`）· `cc-traces-weka-062126-256k`（900s, `c=32`） | 同左 | 同左（同一离线镜像 `dsv41-agentx-bench:v1`）；另有早期 1h 内部回放流 | **✅ 256K 标准化压测 100% 一致** |

---

## 二、全量 12 组实验配置文件一键跳转表（表 2A / 2B）

> 为保证主报告清爽易读，全部实验的 3 件套配置文件（`user_config.json` / `env.json` / `mmc-local-inprocess.conf` 或直拉脚本）均独立归档在 [`configs/`](./configs/README.md)，点击即直达对应原文件。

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

## 三、三套环境各自全分位实测总表（表 3 / 4 / 5A / 5B）

> 以下表 3、表 4、表 5A 全部采用完全相同的 **AgentX 256K 轨迹集（`semianalysisai/cc-traces-weka-062126-256k`）、`concurrency=32`、时长 `900s`**。

### 表 3：我方 5 机环境（独立第 5 机控制面/压测 · `910B3` · `HDK 26.1.1`）三组全指标对比

| 核心指标 | [Exp 1 · 原生 Docker 直拉](./configs/lab_5node_exp1_direct/)<br>（Standalone 400 GiB · 有 jemalloc） | [Exp 2 · Motor 纯池化](./configs/lab_5node_exp2_motor_lb/)<br>（`master` · `load_balance` · 384 GiB · 有 jemalloc） | [Exp 3 · Motor + KV 亲和](./configs/lab_5node_exp3_motor_kva/)<br>（`master` · **Rust Render** · 384 GiB · 有 jemalloc） | Exp 3 vs Exp 2 | Exp 3 vs Exp 1 |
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

> **表 3 核心证明**：当拥有**干净控制面 + 修复版 Rust Render（`~67 ms`、0 报错）+ `jemalloc`** 时，MindIE-Motor + MemCache 相对原生直拉带来 **`+10.9% ~ +11.2%` 总吞吐、`-16.4%` ITL、`-8.8%` E2EL**；开启 KV 亲和后 HBM 命中率从 `15.75%` 跃升至 **`24.29%`（`+8.54 pp`）**，**TTFT Avg 再降 `-7.3%`、P50 再降 `-10.4%`、P95 降 `-10.9%`、E2EL P99 降 `-9.6%`**，全面反超实验二与原生直拉。

---

### 表 4：我方严格 4 机环境（官方 `3.2.0` 镜像 · `910B3` · 无独立第 5 控面机）4 组复现全指标对比

> 此外，4 机轮次还单独实锤了：新版 RBG Deployer 在 `3.2.0` 镜像下省略 `"backend"` 默认走 Rust Render（`vllm-rs`）发请求 **100% 返 `HTTP 400 Bad Request`**（见表 12）。

| 核心指标 | [Group A · 复现混布崩盘](./configs/lab_4node_320_groupA_mixed_crash/)<br>（控面混布 **Prefill** · 未开 Render · `lw=0.3`） | [Group C · 4 机实验二](./configs/lab_4node_320_groupC_isolated_exp2/)<br>（控面隔离 **Decode** · `load_balance` · 无 Render） | [Group B · 4 机实验三](./configs/lab_4node_320_groupB_isolated_exp3/)<br>（控面隔离 **Decode** · RBG · PyRender · 防排队） | [MultiDep + jemalloc · 纯 4 机实验三](./configs/lab_4node_320_multidep_jemalloc_exp3/)<br>（镜像原版 `multi_deployment` · **Decode 机同机压测** · 有 jemalloc） | Group B vs Group C |
| :--- | :---: | ---: | ---: | ---: | ---: |
| **部署模式 / 压测机位置** | RBG / 独立压测机 | RBG / 独立压测机 | RBG / 独立压测机 | **`multi_deployment` / Decode 机同机压测** | 同条件 |
| **`jemalloc` / 4K 页兜底** | 无 / `4K=1` | 无 / `4K=1` | 无 / `4K=1` | **`libjemalloc.so.2 (maps=4)` / 无 4K 兜底** | 同条件 |
| **完成请求数 / 报错率** | **预热阶段崩盘** | **`958`** / `0.00%` | `944` / `0.00%` | `938` / `0.00%` | `-1.5%` |
| **CircuitBreaker 熔断 / 重启** | **熔断触发 + Decode 死锁重启** | `0` / `0` | `0` / `0` | `0` / `0` | 均 `0` |
| **总 Token 吞吐 (tok/s)** | — | **`81,865.29`** | `80,026.51` | `79,375.53` | `-2.2%` |
| **输出 Token 吞吐 (tok/s)** | — | **`603.48`** | `581.78` | `569.59` | `-3.6%` |
| **单用户输出速率 (tok/s/user)** | — | `25.70` | `25.61` | **`26.18`** | `-0.4%` |
| **单用户端到端速率 (tok/s/user)** | — | **`18.73`** | `18.46` | `17.89` | `-1.4%` |
| **TTFT Avg (ms)** | — | **`3,695.38`** | `3,983.19` | `4,994.45` | `+7.8%` |
| **TTFT Min (ms)** | — | `911.11` | `904.81` | **`825.43`** | `-0.7%` |
| **TTFT P50 (ms)** | — | **`3,473.28`** | `3,587.77` | `3,835.98` | `+3.3%` |
| **TTFT P75 (ms)** | — | **`4,333.58`** | `4,855.48` | `5,828.68` | `+12.0%` |
| **TTFT P90 (ms)** | — | **`5,442.85`** | `6,444.96` | `9,753.07` | `+18.4%` |
| **TTFT P95 (ms)** | — | **`6,290.97`** | `7,671.30` | `12,946.01` | `+21.9%` |
| **TTFT P99 (ms)** | — | **`9,107.88`** | `10,909.05` | `19,657.23` | `+19.8%` |
| **TTFT Max (ms)** | — | `20,179.79` | **`17,345.44`** | `25,831.74` | `-14.0%` |
| **ITL Avg (ms)** | — | **`39.86`** | `40.21` | `40.77` | `+0.9%` |
| **ITL P50 (ms)** | — | `40.07` | `40.15` | **`38.27`** | `+0.2%` |
| **ITL P99 (ms)** | — | **`52.71`** | `62.92` | `86.03` | `+19.4%` |
| **E2EL Avg (ms)** | — | **`24,492.53`** | `24,637.66` | `25,329.71` | `+0.6%` |
| **E2EL P50 (ms)** | — | **`12,896.25`** | `13,213.29` | `14,484.24` | `+2.5%` |
| **E2EL P99 (ms)** | — | `196,393.05` | `197,159.70` | **`189,303.92`** | `+0.4%` |
| **Coordinator `dispatch_to_p` Avg / P50 / P99** | 飙升至 **`7,801.8 ms`** 熔断 | **`3.2 / 1.5 / 44.2 ms`** | `524.7 / 378.1 / 3,336.9 ms` | `533.7 / 376.3 / 3,651.7 ms` | `+521.5 ms` |
| **Python Render `Already borrowed` 回退** | 未开 Render | 未开 Render | `326 / 1,311 (24.8%)` | `143 / 1,308 (10.9%)`（第 5m59s 波峰 4s 连抛 18 次） | — |
| **Prefill 本地 HBM 命中率** | — | `14.45%` (`16.89M / 116.91M`) | **`17.21%`** (`19.81M / 115.12M`) | `16.64%` (`19.13M / 114.92M`) | **`+2.76 pp`** |
| **Prefill MemCache 条件命中率** | — | `86.63%` (`86.65M / 100.02M`) | `86.46%` (`82.41M / 95.31M`) | `86.55%` (`82.91M / 95.79M`) | `-0.17 pp` |
| **二级缓存综合覆盖率 (HBM+MMC)** | — | `88.56%` | **`88.79%`** | **`88.79%`** | `+0.23 pp` |

---

### 表 5A：客户 4 机环境（官方 `3.2.0` 镜像 · `910B4` · `HDK 25.5.2`）AgentX 256K 900s 三组全指标对比

> **说明**：客户 Exp 2 / Exp 3 均在 4 台算力机上部署且**未做 `node_selector` 隔离**（控制面 `coordinator / controller / kv-store / kv-conductor` 混布在 2 台 Prefill 物理机上）；Exp 3 中 RBG 拉起了 `2/2` Render sidecar，但 `3.2.0` 未显式配 `render_config.enable=true` 且采用 `lw=0.3`。

| 核心指标 | [客户 Exp 1 · 原生 Docker 直拉](./configs/field_4node_exp1_direct/)<br>（Standalone 400 GiB · 有 jemalloc） | [客户 Exp 2 · Motor 纯池化](./configs/field_4node_exp2_motor_lb/)<br>（`3.2.0` RBG · `load_balance` · **4 机混布 Prefill** · 缺 jemalloc） | [客户 Exp 3 · Motor + KV 亲和](./configs/field_4node_exp3_motor_kva/)<br>（`3.2.0` RBG · `lw=0.3` · **4 机混布 Prefill** · 缺 jemalloc） | Exp 2 vs Exp 1 | Exp 3 vs Exp 2 | Exp 3 vs Exp 1 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **完成请求数 / 报错率** | `882` / `0.00%` | **`890`** / `0.00%` | `879` / `0.00%` | `+0.9%` | `-1.2%` | `-0.3%` |
| **总 Token 吞吐 (tok/s)** | `72,260.56` | **`73,050.22`** | `72,758.06` | **`+1.1%`** | `-0.4%` | `+0.7%` |
| **输出 Token 吞吐 (tok/s)** | **`497.92`** | `489.55` | `~491`（实时日志） | `-1.7%` | — | — |
| **单用户输出速率 (tok/s/user)** | `21.07` | **`21.86`** | `~22`（P50 实时） | `+3.7%` | — | — |
| **单用户端到端速率 (tok/s/user)** | `15.61` | **`15.70`** | — | `+0.6%` | — | — |
| **TTFT Avg (ms)** | **`4,126.80`** | `4,593.73` | `5,017.50` | **`+11.3%`** | `+9.2%` | **`+21.6%`** |
| **TTFT Min (ms)** | **`887.30`** | `1,383.90` | `1,326.42` | `+56.0%` | `-4.2%` | `+49.5%` |
| **TTFT P50 (ms)** | **`3,751.80`** | `3,949.38` | `4,364.02` | `+5.3%` | `+10.5%` | `+16.3%` |
| **TTFT P75 (ms)** | — | — | `5,587.04` | — | — | — |
| **TTFT P90 (ms)** | **`5,946.35`** | `6,635.30` | `7,156.47` | `+11.6%` | `+7.9%` | `+20.4%` |
| **TTFT P95 (ms)** | — | — | `9,186.52` | — | — | — |
| **TTFT P99 (ms)** | **`11,479.86`** | `19,465.22` | `21,645.25` | **`+69.6%`** | `+11.2%` | **`+88.5%`** |
| **TTFT Max (ms)** | **`16,623.13`** | `19,578.17` | `21,849.02` | `+17.8%` | `+11.6%` | `+31.4%` |
| **TTST Avg / P50 (ms)** | `69.14` / `74.85` | `63.46` / `66.58` | **`60.40`** / **`59.19`** | `-8.2%` / `-11.0%` | **`-4.8%` / `-11.1%`** | **`-12.6%` / `-20.9%`** |
| **ITL Avg (ms)** | `48.51` | `48.12` | **`45.59`** | `-0.8%` | **`-5.3%`** | **`-6.0%`** |
| **ITL P50 (ms)** | `48.32` | `46.66` | **`45.33`** | `-3.4%` | **`-2.9%`** | **`-6.2%`** |
| **ITL P90 (ms)** | `56.49` | `54.79` | **`53.45`** | `-3.0%` | **`-2.4%`** | **`-5.4%`** |
| **ITL P99 (ms)** | `64.97` | `82.93` | **`63.03`** | **`+27.6%`** | **`-24.0%`** | **`-3.0%`** |
| **E2EL Avg (ms)** | `27,562.35` | **`26,818.21`** | `26,980.55` | **`-2.7%`** | `+0.6%` | `-2.1%` |
| **E2EL P50 (ms)** | `15,082.97` | **`14,934.84`** | `15,180.20` | `-1.0%` | `+1.6%` | `+0.6%` |
| **E2EL P90 (ms)** | `51,522.99` | **`51,378.29`** | `51,896.05` | `-0.3%` | `+1.0%` | `+0.7%` |
| **E2EL P99 (ms)** | `211,846.85` | **`201,038.46`** | `208,994.28` | **`-5.1%`** | `+4.0%` | `-1.3%` |
| **Prefill 本地 HBM 命中率** | `~13.6%`（P0 `13.9%` / P1 `13.2%`） | `14.44%`（`15.86M / 109.83M`） | **`20.65%`**（`22.52M / 109.03M`，P0 `17.4%` / P1 `24.0%`） | `+0.8 pp` | **`+6.21 pp` (+43.0%)** | **`+7.05 pp`** |
| **Prefill MemCache 条件命中率** | `86.2%` / `86.7%` | **`86.72%`**（`81.49M / 93.97M`） | `85.76%`（`74.20M / 86.52M`，P0 `86.1%` / P1 `85.4%`） | `+0.5 pp` | `-0.96 pp` | `-0.5 pp` |
| **二级缓存综合覆盖率 (HBM+MMC)** | `~88.2%`（P0 `88.11%`） | `88.64%` | **`88.70%`** | `+0.5 pp` | `+0.06 pp` | `+0.5 pp` |

### 表 5B：附 · 客户早期 1 小时真实业务 Trace（`12,696` 条请求，AISBench）历史对照

> 客户切换到 AgentX 之前，用自己高峰 1 小时真实业务数据（平均输入 `6,778` tokens、平均输出 `322` tokens，总输入 `86.06M` tokens）测得的历史对照，同样独立印证了 **MemCache 正常拉起 + KV 亲和真实提升 HBM 命中并降低 TTFT（`5.5s → 5.3s`）**。

| 实验组 | 总吞吐 (tok/s) | TTFT Avg (ms) | TTFT P50 (ms) | TTFT P90 (ms) | TTFT P99 (ms) | TPOT Avg (ms) | E2EL Avg (ms) | Prefill HBM 命中 | MemCache (EXT) 命中 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- | :--- |
| **原生 Docker 直拉 + Standalone MemCache** | `24,334.77` | **`2,903.8`** | **`2,560.0`** | **`4,159.8`** | **`9,218.2`** | **`25.7`** | **`14,193.9`** | P 日志 `26.5%` | P 日志 `37.2%` |
| **Motor 早期 · 仅开池化（12-17）** | `24,219.90` | `4,757.2` | `2,763.4` | `5,302.9` | `71,270.9` | `29.3` | `17,235.4` | `/metrics` `19.42%`（P0 `26.8%` / P1 `24.0%`） | `/metrics` `73.44%`（P 日志 `37.1%`） |
| **Motor 早期 · 池化 + KV 亲和（12-17）** | `24,262.10` | `4,731.3` | `2,763.1` | `5,162.9` | `70,313.9` | `28.2` | `16,796.4` | `/metrics` `25.64%`（P0 `29.6%` / P1 `31.0%`） | `/metrics` `72.94%`（P0 `31.9%` / P1 `36.4%`） |
| **客户新版对照 · 单 MemCache（12-21）** | — | `5,500`（`5.5s`） | — | — | — | — | — | P0 `24.6%` / P1 `25.0%` | P0 `36.0%` / P1 `38.0%` |
| **客户新版对照 · MemCache + KV 亲和（12-21）** | — | **`5,300`**（`5.3s`，`-3.6%`） | — | — | — | — | — | **P0 `35.2%` / P1 `39.3%`** | P0 `27.4%` / P1 `29.5%` |

#### 微信群沟通原图实证（表 5A 命中率与四机非共享盘 `libjemalloc.so.2`）

**原图 1：客户实验一 vs 实验三 vLLM 控制台命中率实测**（实锤 MemCache 正常提供 `85.4%~86.7%` 外部命中，同时 KV 亲和把 P1 HBM 命中率从 `13.2%` 真实拉高到 `24.0%`，与我方 5 机 `24.29%` 几乎一致）：

![客户实验一与实验三缓存命中率实证](./assets/wechat_01_hit_rate.jpg)

**原图 2：客户 4 台物理机非共享本地盘及 `libjemalloc.so.2` 分发确认**（说明为何实验二/三初期 `LD_PRELOAD` 在 `3.2.0` 镜像中未能在全部 4 机生效）：

![客户四机非共享盘与 libjemalloc 分发确认](./assets/wechat_03_nonshared_disk_jemalloc.png)

---

## 四、同实验跨环境横向对比（表 6 / 7 / 8：剥离硬件驱动底色差）

> 把同一个实验放到同一张表里横向并排，先用**表 6（实验一）**锚定纯硬件+驱动底色差，再用**表 7（实验二 3 列）**与**表 8（实验三 4 列）**精准剥离“拓扑混布 / Render / 压测落位 / `jemalloc`”各自贡献了多少毫秒。

### 表 6：实验一横向对比（原生 Docker 直拉 + Standalone 400 GiB · 锚定纯硬件/驱动底色差）

| 核心指标 | [我方 · 实验一](./configs/lab_5node_exp1_direct/)<br>（`910B3` · 驱动 `26.1.1` · 独立压测） | [客户 · 实验一](./configs/field_4node_exp1_direct/)<br>（`910B4` · 驱动 `25.5.2` · 独立压测） | 客户 vs 我方（纯底座差） |
| :--- | ---: | ---: | ---: |
| **完成请求数 / 报错率** | **`908`** / `0.00%` | `882` / `0.00%` | `-2.9%` |
| **总 Token 吞吐 (tok/s)** | **`74,764.06`** | `72,260.56` | `-3.3%` |
| **输出 Token 吞吐 (tok/s)** | **`508.71`** | `497.92` | `-2.1%` |
| **单用户输出 / 端到端速率 (tok/s/user)** | **`22.45`** / **`16.86`** | `21.07` / `15.61` | `-6.1%` / `-7.4%` |
| **TTFT Avg (ms)** | **`3,689.66`** | `4,126.80` | **`+11.8%`** |
| **TTFT Min / P50 / P90 / P99 / Max (ms)** | `1,037` / **`3,174`** / `6,158` / `12,852` / `19,628` | **`887`** / `3,752` / **`5,946`** / **`11,480`** / **`16,623`** | P50 `+18.2%` / P99 `-10.7%` |
| **ITL Avg / P50 / P99 (ms)** | **`46.14`** / **`46.16`** / `72.06` | `48.51` / `48.32` / **`64.97`** | Avg `+5.1%` |
| **E2EL Avg / P50 / P99 (ms)** | **`25,962`** / **`14,136`** / **`206,182`** | `27,562` / `15,083` / `211,847` | Avg `+6.2%` |
| **Prefill HBM / MemCache / 综合** | `15.04%` / `86.51%` / `88.54%` | `~13.6%` / `86.2%~86.7%` / `~88.2%` | 基本持平 |

> **表 6 结论**：即使完全不用 Motor、跑一模一样的原生直拉脚本，客户 `910B4 + HDK 25.5.2` 底座本身就比我方 `910B3 + HDK 26.1.1` 慢 **`+11.8%` TTFT Avg、`+5.1%` ITL、`-3.3%` 吞吐**。因此跨环境对比**绝不能直接减绝对毫秒，必须扣除该底色差看相对变化率**。

---

### 表 7：实验二横向对比（Motor + 纯 MemCache 池化 384 GiB · `load_balance` · 3 列对决）

| 核心指标 | [我方 5 机 · Exp 2](./configs/lab_5node_exp2_motor_lb/)<br>（`master` · **独立第 5 机控面** · 有 jemalloc） | [我方 4 机 · Group C](./configs/lab_4node_320_groupC_isolated_exp2/)<br>（`3.2.0` RBG · **4 机隔离 Decode** · 无 jemalloc） | [客户 4 机 · Exp 2](./configs/field_4node_exp2_motor_lb/)<br>（`3.2.0` RBG · **4 机混布 Prefill** · 缺 jemalloc） | 我方 4 机 vs 5 机 | 客户 4 机 vs 我方 4 机 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **完成请求数 / 报错率** | **`970`** / `0.00%` | `958` / `0.00%` | `890` / `0.00%` | `-1.2%` | `-7.1%` |
| **总 Token 吞吐 (tok/s)** | **`82,905.87`** | `81,865.29` | `73,050.22` | **`-1.3%`** | `-10.8%` |
| **输出 Token 吞吐 (tok/s)** | **`606.29`** | `603.48` | `489.55` | **`-0.5%`** | `-18.9%` |
| **单用户输出 / 端到端速率 (tok/s/user)** | **`27.21`** / **`19.46`** | `25.70` / `18.73` | `21.86` / `15.70` | `-5.5%` / `-3.8%` | `-14.9%` / `-16.2%` |
| **TTFT Avg (ms)** | `3,842.45` | **`3,695.38`** | `4,593.73` | **`-3.8%`** | **`+24.3%`** |
| **TTFT Min / P50 / P90 (ms)** | **`763`** / **`3,303`** / `5,836` | `911` / `3,473` / **`5,443`** | `1,384` / `3,949` / `6,635` | P90 **`-6.7%`** | P90 `+21.9%` |
| **TTFT P99 (ms)** | `15,010.57` | **`9,107.88`** | `19,465.22` | **`-39.3%`** | **`+113.7%`** |
| **ITL Avg / P50 (ms)** | **`37.91`** / **`37.17`** | `39.86` / `40.07` | `48.12` / `46.66` | `+5.1%` / `+7.8%` | `+20.7%` / `+16.4%` |
| **ITL P99 (ms)** | `66.83` | **`52.71`** | `82.93` | **`-21.1%`** | **`+57.3%`** |
| **E2EL Avg / P50 / P99 (ms)** | **`23,765`** / **`12,659`** / **`193,397`** | `24,493` / `12,896` / `196,393` | `26,818` / `14,935` / `201,038` | `+3.1% / +1.9% / +1.5%` | `+9.5% / +15.8% / +2.4%` |
| **Prefill HBM / MemCache / 综合** | `15.75%` / `86.65%` / **`88.75%`** | `14.45%` / `86.63%` / `88.56%` | `14.44%` / **`86.72%`** / `88.64%` | 基本一致 | 基本一致 |

---

### 表 8：实验三横向对比（Motor + MemCache + 纯 HBM KV 亲和 384 GiB · 4 列对决）

| 核心指标 | [我方 5 机 · Exp 3](./configs/lab_5node_exp3_motor_kva/)<br>（`master` · **Rust Render** · 独立 5 机 · 有 jemalloc） | [我方 4 机 · Group B](./configs/lab_4node_320_groupB_isolated_exp3/)<br>（`3.2.0` · **4 机隔离 Decode** · PyRender · 独立压测） | [我方纯 4 机 · MultiDep](./configs/lab_4node_320_multidep_jemalloc_exp3/)<br>（`3.2.0` · **Decode 机同机压测** · PyRender · 有 jemalloc） | [客户 4 机 · Exp 3](./configs/field_4node_exp3_motor_kva/)<br>（`3.2.0` · **4 机混布 Prefill** · `lw=0.3` · 独立压测） | 我方 4 机(B) vs 5 机 | 客户 4 机 vs 我方 4 机(B) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **完成请求数 / 报错率** | **`969`** / `0.00%` | `944` / `0.00%` | `938` / `0.00%` | `879` / `0.00%` | `-2.6%` | `-6.9%` |
| **总 Token 吞吐 (tok/s)** | **`83,151.81`** | `80,026.51` | `79,375.53` | `72,758.06` | `-3.8%` | `-9.1%` |
| **TTFT Avg (ms)** | **`3,561.39`** | `3,983.19` | `4,994.45` | `5,017.50` | `+11.8%` | **`+26.0%`** |
| **TTFT P50 (ms)** | **`2,958.68`** | `3,587.77` | `3,835.98` | `4,364.02` | `+21.3%` | `+21.6%` |
| **TTFT P75 (ms)** | **`4,216.88`** | `4,855.48` | `5,828.68` | `5,587.04` | `+15.1%` | `+15.1%` |
| **TTFT P90 (ms)** | **`5,587.08`** | `6,444.96` | `9,753.07` | `7,156.47` | `+15.4%` | `+11.0%` |
| **TTFT P95 (ms)** | **`7,328.78`** | `7,671.30` | `12,946.01` | `9,186.52` | `+4.7%` | `+19.8%` |
| **TTFT P99 (ms)** | `16,026.28` | **`10,909.05`** | `19,657.23` | `21,645.25` | **`-31.9%`** | **`+98.4%`** |
| **ITL Avg / P50 / P99 (ms)** | **`38.55`** / **`38.09`** / **`62.65`** | `40.21` / `40.15` / `62.92` | `40.77` / `38.27` / `86.03` | `45.59` / `45.33` / `63.03` | Avg `+4.3%` | Avg `+13.4%` |
| **E2EL Avg / P50 / P99 (ms)** | **`23,689`** / **`12,500`** / **`174,830`** | `24,638` / `13,213` / `197,160` | `25,330` / `14,484` / `189,304` | `26,981` / `15,180` / `208,994` | Avg `+4.0%` | Avg `+9.5%` |
| **Prefill 本地 HBM 命中率** | **`24.29%`** | `17.21%` | `16.64%` | `20.65%` | `-7.08 pp` | `+3.44 pp` |
| **MemCache 条件 / 综合覆盖** | `86.09%` / **`89.46%`** | `86.46%` / `88.79%` | `86.55%` / `88.79%` | `85.76%` / `88.70%` | `-0.67 pp` | `-0.09 pp` |

---

## 五、【核心证明】4 机控制面部署在 Prefill 机 vs Decode 机 vs 独立第 5 机（表 9 / 10）

> **透明声明数据边界（绝不把不同变量混为一谈）**：
> - **实验三（KV 亲和）**：我们在**同一套我方集群**实测了 **「4 机控制面在 Prefill（Group A）」 vs 「4 机控制面在 Decode（Group B / MultiDep）」 vs 「5 机独立控制面（Exp 3）」** 全部 3 种物理落位，外加客户 4 机放 Prefill（客户 Exp 3）作为稳态参照。
> - **实验二（纯 MemCache 池化 `load_balance`）**：我们在我方集群实测了 **「4 机控制面在 Decode（Group C）」 vs 「5 机独立控制面（Exp 2）」**，并以**客户实测 Exp 2** 作为 4 机放 Prefill 的对照（专门括注其相对**同机直拉 Exp 1** 的劣化百分比，彻底剥离硬件/驱动差异！）。

### 表 9（表 A）：实验二（纯池化 `load_balance` · 无 Render）—— 控制面放 Prefill 机 vs 放 Decode 机 vs 独立第 5 机

| 对比维度 | 4 机 · 控制面混布在 **Prefill 机**<br>（[客户 Exp 2](./configs/field_4node_exp2_motor_lb/) · `3.2.0` · 缺 jemalloc） | 4 机 · 控制面隔离在 **Decode 机**<br>（[我方 Group C](./configs/lab_4node_320_groupC_isolated_exp2/) · `3.2.0` · 无 jemalloc） | 5 机 · 控制面在 **独立第 5 机**<br>（[我方 5 机 Exp 2](./configs/lab_5node_exp2_motor_lb/) · `master` · 有 jemalloc） | 我方 4 机(放 Decode) vs 5 机 |
| :--- | :--- | :--- | :--- | ---: |
| **控制面物理落位** | `coordinator + controller` 落 P1，`kv-store` 落 P0（**2 台 Prefill 全被挤压**） | **全部挪到 2 台 Decode 机**（2 台 Prefill 100% 独占） | **全部在独立第 5 台机**（4 台算力机全独占） | Prefill 同等纯净 |
| **完成请求 / 报错率** | `890` / `0.00%` | `958` / `0.00%` | **`970`** / `0.00%` | `-1.2%` |
| **总 Token 吞吐 (tok/s)** | `73,050.22`（较同机直拉仅 `+1.1%`） | `81,865.29`（较同机直拉 **`+9.5%`**） | **`82,905.87`**（较同机直拉 `+10.9%`） | **`-1.3%`** |
| **输出 Token 吞吐 (tok/s)** | `489.55`（较同机直拉 `-1.7%`） | `603.48`（较同机直拉 **`+18.6%`**） | **`606.29`**（较同机直拉 `+19.2%`） | **`-0.5%`** |
| **TTFT Avg (ms)** | `4,593.73`（较同机直拉劣化 **`+11.3%`**） | **`3,695.38`**（较同机直拉 **`+0.1%` 拉平**） | `3,842.45`（较同机直拉 `+4.1%`） | **`-3.8%`（放 Decode 甚至更快）** |
| **TTFT Min (ms)** | `1,383.90`（较同机直拉劣化 **`+56.0%`**） | `911.11`（较同机直拉 **`-12.2%`**） | **`762.86`** | `+19.4%` |
| **TTFT P50 (ms)** | `3,949.38`（较同机直拉劣化 `+5.3%`） | `3,473.28`（较同机直拉 `+9.4%`） | **`3,302.95`** | `+5.2%` |
| **TTFT P90 (ms)** | `6,635.30`（较同机直拉劣化 **`+11.6%`**） | **`5,442.85`**（较同机直拉 **`-11.6%`**） | `5,836.04` | **`-6.7%`** |
| **TTFT P99 (ms)** | `19,465.22`（较同机直拉暴涨 **`+69.6%`**） | **`9,107.88`**（较同机直拉暴降 **`-29.1%`**） | `15,010.57` | **`-39.3%`** |
| **Decode ITL Avg (ms)** | `48.12` | `39.86`（无 jemalloc） | **`37.91`**（有 jemalloc） | `+5.1%`（仅 `+1.95 ms`） |
| **Decode ITL P50 (ms)** | `46.66` | `40.07` | **`37.17`** | `+7.8%`（含缺 jemalloc 差） |
| **Decode ITL P99 (ms)** | `82.93`（较同机直拉暴涨 **`+27.6%`**） | **`52.71`**（较同机直拉暴降 **`-26.9%`**） | `66.83` | **`-21.1%`** |
| **E2EL Avg / P50 / P99 (ms)** | `26,818` / `14,935` / `201,038` | `24,493` / `12,896` / `196,393` | **`23,765` / `12,659` / `193,397`** | `+3.1% / +1.9% / +1.5%` |

---

### 表 10（表 B）：实验三（MemCache + 纯 HBM KV 亲和）—— 控制面放 Prefill 机 vs 放 Decode 机 vs 独立第 5 机

| 对比维度 | 4 机 · 放 **Prefill 机**<br>（[我方 Group A](./configs/lab_4node_320_groupA_mixed_crash/) · 未开 Render · `lw=0.3`） | 4 机 · 放 **Prefill 机**<br>（[客户 Exp 3](./configs/field_4node_exp3_motor_kva/) · `lw=0.3` · 独立压测） | 4 机 · 放 **Decode 机**<br>（[我方 Group B](./configs/lab_4node_320_groupB_isolated_exp3/) · PyRender · 独立压测） | 4 机 · 控面+压测全放 **Decode 机**<br>（[我方 MultiDep](./configs/lab_4node_320_multidep_jemalloc_exp3/) · PyRender · 有 jemalloc） | 5 机 · 放 **独立第 5 机**<br>（[我方 5 机 Exp 3](./configs/lab_5node_exp3_motor_kva/) · **Rust Render** · 有 jemalloc） |
| :--- | :---: | ---: | ---: | ---: | ---: |
| **运行状态 / 报错率** | **预热熔断崩盘**（Decode 死锁重启） | `879` / `0.00%` | `944` / `0.00%` | `938` / `0.00%` | **`969`** / `0.00%` |
| **Coordinator `dispatch_to_p` Avg / P99** | 飙升至 **`7,801.8 ms`** 熔断 | — | `524.7 / 3,336.9 ms` | `533.7 / 3,651.7 ms` | **Rust Render `~67 ms`** |
| **总 Token 吞吐 (tok/s)** | — | `72,758.06` | `80,026.51` | `79,375.53` | **`83,151.81`** |
| **TTFT Avg (ms)** | — | `5,017.50`（较同机直拉 **`+21.6%`**） | `3,983.19`（较同机直拉 `+8.0%`） | `4,994.45`（压测同机拖累 `+1s`） | **`3,561.39`**（较直拉 **`-3.5%`**） |
| **TTFT Min (ms)** | — | `1,326.42` | `904.81` | **`825.43`** | `867.05` |
| **TTFT P50 (ms)** | — | `4,364.02` | `3,587.77` | `3,835.98` | **`2,958.68`** |
| **TTFT P90 (ms)** | — | `7,156.47` | `6,444.96` | `9,753.07` | **`5,587.08`** |
| **TTFT P99 (ms)** | — | `21,645.25`（较直拉 **`+88.5%`**） | **`10,909.05`**（较直拉 **`-15.1%`**） | `19,657.23` | `16,026.28` |
| **Decode ITL Avg (ms)** | — | `45.59` | `40.21` | `40.77` | **`38.55`** |
| **Decode ITL P50 (ms)** | — | `45.33` | `40.15` | `38.27`（有 jemalloc） | **`38.09`** |
| **Decode ITL P99 (ms)** | — | `63.03` | `62.92` | `86.03`（压测同机争核） | **`62.65`** |
| **E2EL Avg / P50 / P99 (ms)** | — | `26,981` / `15,180` / `208,994` | `24,638` / `13,213` / `197,160` | `25,330` / `14,484` / `189,304` | **`23,689` / `12,500` / `174,830`** |
| **Prefill HBM / MemCache / 综合** | `0.00%` | `20.65%` / `85.76%` / `88.70%` | `17.21%` / `86.46%` / `88.79%` | `16.64%` / `86.55%` / `88.79%` | **`24.29%`** / `86.09%` / **`89.46%`** |

### 为什么 4 机把控制面放 Decode 比放 Prefill 强这么多？（架构 + 实测双证明）

1. **Prefill 是重 CPU + 重内存带宽的“突发型瓶颈”，怕任何抢核**：2 台 Prefill 跑 `DP2×TP8`，每条请求输入 `64K–185K` tokens，除了 NPU 计算外还要做高频 Tokenizer / 块哈希 / MemCache 元数据查表与 `206 GiB` Engram 主机内存带宽搬运。一旦把 `coordinator`（4 个重分词/HTTP 进程）、`kv-conductor`、`kv-store`、`controller` 混布在 Prefill 机上，CPU 与内存总线立刻互相卡脖子——**不开 Render 时直接出现 `7,801.8 ms` 调度阻塞触发熔断死锁（Group A）；哪怕只跑纯池化（客户 Exp 2）也把 TTFT Avg 拖慢 `+11.3%`、TTFT P99 拖炸 `+69.6%`**。
2. **Decode 在 `c=32` 下 CPU 与算力高度富余，天然最适合承载控制面**：2 台 Decode 跑 `DP8×TP2`（共 8 个 DP 副本，每副本 `max-num-seqs=64`），`c=32` 实测有效 Decode 并发仅 `21~22`（每 DP 平均仅 `2.7` 条请求，连 20% 负载都不到），且开启 `FULL_DECODE_ONLY` NPU 图模式后 Host CPU 占用极低。表 9 实证：**把全部控制面挪到 Decode 机后，4 机实验二（Group C）TTFT Avg（`3,695 ms`）与 P99（`9,108 ms`）全面追平甚至超越 5 机，同时 Decode 自己的 ITL 几乎零代价（Avg 仅比 5 机高 `1.95 ms`、P99 反而低 `14 ms`）**。
3. **压测客户端千万别再塞进 Decode 机**：对比表 10 中第 3 列（Group B，独立压测机）与第 4 列（MultiDep，压测容器塞进 Decode 机）——一旦让 Decode 机同时承受 `Decode 8 Worker + 4 个控制面 Pod + 重 CPU 的 AgentX 压测容器` 三重挤压，TTFT Avg 立刻多 `+1,011 ms`（`3,983 → 4,994 ms`）、TTFT P99 涨 `+80.2%`（`10.91s → 19.66s`）、ITL P99 从 `62.92 ms` 涨到 `86.03 ms`。**结论：4 机最佳形态 = 6×`node_selector` 控制面放 Decode + 压测机放外部宿主机。**

---

## 六、五大关键变量逐项单变量证明矩阵（表 11 / 12 / 13 / 14）

### 证明 1（表 11）：`libjemalloc.so.2` 开 vs 关的真实收益证明

| 对比组 | 是否启用 `libjemalloc.so.2` | 4K 页兜底 | Decode ITL P50 | 单用户输出速率 | 较直拉 ITL P50 改善 | 关键结论 |
| :--- | :---: | :---: | ---: | ---: | ---: | :--- |
| **我方 4 机 Group C（实验二）** | ❌ 无 | `4K=1` | `40.07 ms` | `25.70 tok/s` | `-13.2%` | 无 jemalloc 基线 |
| **我方 4 机 Group B（实验三）** | ❌ 无 | `4K=1` | `40.15 ms` | `25.61 tok/s` | `-13.0%` | 同为 `3.2.0` PyRender，无 jemalloc |
| **我方纯 4 机 MultiDep（实验三）** | ✅ **`/root/.cache/libjemalloc.so.2` (`maps=4`)** | **无需 4K 兜底** | **`38.27 ms`**（较 Group B **`-4.7%`**） | **`26.18 tok/s`** | **`-17.1%`** | 即使 Decode 机同时扛压测容器，**中位逐 token 耗时仍比无 jemalloc 快 `-1.88 ms`**，且配合清页缓存可 100% 走 2MB 大页启动 |
| **我方 5 机 Exp 2 / Exp 3** | ✅ **镜像内置 `libjemalloc2 5.2.1`** | 无需 4K 兜底 | **`37.17 / 38.09 ms`** | **`27.21 / 26.67 tok/s`** | **`-19.5% / -17.5%`** | 去掉同机压测干扰后，`jemalloc` + 独立控面把 ITL P50 压到 `37~38 ms` |

> **为什么 MultiDep 开了 `jemalloc` 但 TTFT Avg (`4,994 ms`) 反而比 Group B (`3,983 ms`) 高？** 正如表 10 所证，MultiDep 同时把 AgentX 压测容器塞进了已承载控制面的 Decode 物理机（且第 5m59s 触发 Python Render 4 秒连抛 18 次 `Already borrowed` 波峰），把尾延迟拉高了；而直接反映内存分配器效率的 **`ITL P50`（`38.27 vs 40.15 ms`）与 `单用户输出速率`（`26.18 vs 25.61`）依然稳定胜出**。

---

### 证明 2（表 12）：Render 架构四态对比（彻底讲透为什么 `3.2.0` 实验三跑不过实验二，而 `master` 立刻反超）

| Render 形态 | 所属版本与部署方式 | `dispatch_to_p` 实测开销 | 高并发异常 / 报错 | 最终 TTFT 表现 | 结论 |
| :--- | :--- | ---: | :--- | :--- | :--- |
| **① 关 Render + 4 机混布**（Group A） | `3.2.0` RBG 未配 `render_config` | 飙升至 **`7,801.8 ms`** | `httpx` 超时 → `CircuitBreaker` 熔断 → Decode 死锁 | **预热即崩盘** | 4 机开 KV 亲和绝不能关 Render |
| **② `3.2.0` 旧版 Rust Render** | 新版 RBG + `3.2.0` 镜像省略 `backend` | —（请求直接拒收） | `vllm-rs` 将缺省采样参数序列化为 `null` → **`100% 返 HTTP 400`** | **完全不可用** | `3.2.0` 镜像下 Rust Render 有已知缺陷，必须显式切 `backend: "python"` |
| **③ `3.2.0` Python Render**（Group B / MultiDep） | `3.2.0` (`backend: "python"` 或 `multi_deployment`) | Avg **`524.7 ~ 533.7 ms`**<br>P99 **`3.34 ~ 3.65 s`** | 共享 HF `tokenizers` 抛 **`RuntimeError: Already borrowed`**（Group B `24.8%` / MultiDep `10.9%`），被迫回退双倍分词 | Group B `3,983 ms`（反慢于 Group C `3,695 ms` **`+288 ms`**） | 能稳定跑通 0 报错，但 **`525 ms` 门票费吃光了 HBM 亲和省下的 `~230 ms`** |
| **④ 修复版 Rust Render**（5 机 Exp 3） | `MindIE-Motor master`（`>= 3.3.0` 路线） | 仅 **`~67 ms`** | **`0` 次 `Already borrowed`，`0` 报错** | **`3,561 ms`**（比 Exp 2 **`-281 ms (-7.3%)`**，P50 **`-344 ms (-10.4%)`**） | **门票只要 `67 ms`，净赚 `~280 ms`，全面反超实验二与直拉！** |

---

### 证明 3（表 13）：KV 亲和「收益 vs 门票」定量算账 + 为什么 HBM 涨 `+8.54 pp` 而 MemCache 条件命中率没降？

#### 3A. 收益 vs 门票账本
$$\text{最终 TTFT 净变化} = \underbrace{\text{开启亲和新增的 Render / 调度 / 排队成本}}_{\text{门票费}} - \underbrace{\text{多命中 HBM 省下的 MemCache 读取与重算耗时}}_{\text{收益（约 230\textasciitilde260 ms）}}$$

| 场景 | HBM 命中率增量 | Prefill 侧真实省下时间 | 付出的门票费（Render + 排队） | 最终 TTFT 净结果 |
| :--- | :---: | :---: | :---: | :--- |
| **我方 5 机 `master` Exp 3（Rust Render）** | `15.75% → 24.29%` (`+8.54 pp`) | 约 **`260 ~ 350 ms`** | 约 **`67 ms`**（Rust Render 零报错） | **净赚 `-281 ms`（TTFT Avg `3,842 → 3,561 ms`）** |
| **我方 4 机 `3.2.0` Group B（PyRender + 防排队 `lw=1.5`）** | `14.45% → 17.21%` (`+2.76 pp`) | 约 **`230 ms`** | **`525 ms`**（PyRender `Already borrowed`） | **净亏 `+288 ms`（TTFT Avg `3,695 → 3,983 ms`）** |
| **客户 4 机 `3.2.0` Exp 3（混布 Prefill + 激进 `lw=0.3`）** | `14.44% → 20.65%` (`+6.21 pp`) | 约 **`240 ms`** | **混布 CPU 争抢 + `lw=0.3` 硬排队（`~660 ms`）** | **净亏 `+424 ms`（TTFT Avg `4,594 → 5,018 ms`）** |

#### 3B. 为什么本地 HBM 命中率涨了 `+8.54 pp`，外部 MemCache 条件命中率却几乎没降（`86.65% → 86.09%`）？
- 因为 vLLM 打印的 `External prefix cache hit rate` 是**条件概率**（分母是“**HBM 没命中后**才去查 MemCache 的那部分 token”，而不是总输入 token）：
  - **Exp 2**：总输入 `117.86M` → HBM 命中 `18.56M`（`15.75%`），剩下 `99.30M` 查 MemCache，命中 **`86.04M`**（占总输入 **`73.00%`**，条件命中率 `86.04 / 99.30 = 86.65%`）。
  - **Exp 3**：总输入 `117.97M` → HBM 命中飙升至 **`28.65M`（`24.29%`）**，剩下查 MemCache 的量明显变小为 **`89.32M`**（绝对查池量减少 **`-10.0%`**，直接省下 `~10M` tokens 的 RDMA 搬运！），其中命中 `76.89M`（占总输入 **`65.18%`**，条件命中率 `76.89 / 89.32 = 86.09%`）。
  - **综合二级缓存覆盖率**：从 `88.75%` 实打实提升到了 **`89.46%`**。

#### 微信群沟通原图 3：一线实测后对 KV 亲和静态参数敏感性的共识

![KV 亲和静态参数敏感性与自适应演进共识](./assets/wechat_02_kv_affinity_discussion.png)

---

### 证明 4（表 14）：客户侧已做对的 5 项 vs 尚未闭环的 5 项核查清单

| 分类 | 序号 | 核查项 | 状态与实证依据 |
| :--- | :-: | :--- | :--- |
| **客户已做对（5 项）** | 1 | **P/D 引擎与模型参数与直拉对齐** | `DP2×TP8 / DP8×TP2`、`enable_dsa_cp`、`dspark`、`engram`、`dshm_size=512Gi` 均已配齐 |
| | 2 | **4 机 6×`node_selector` 控制面隔离已落地** | 最新 8 个 Pod 分布证实：2 个 Prefill 独占 2 机，4 个控制面 Pod 全部落到 2 台 Decode 机 |
| | 3 | **切回 `3.2.0` 原版 Deployer + `multi_deployment` 并补全 `render_config.launch_args`** | 解决 `rbg` 不兼容与 `Unknown quantization method: ascend`，并改用防排队权重 `lw=1.5` |
| | 4 | **避开 `VLLM_USE_V2_MODEL_RUNNER=1` 冲突** | 保持 `VLLM_USE_V2_MODEL_RUNNER=0`，保住 `enable_dsa_cp` 长上下文加速 |
| | 5 | **旧混布态基线与命中率已完整落盘** | 跑完 256K 900s Exp 1/2/3 三组对照，实证 MemCache `85.8%~86.7%` 与 KV 亲和 `HBM 20.65%` |
| **尚未闭环（5 项）** | 1 | **新版 `multi_deployment` 的 `mmc-local-inprocess.conf` 未验真** | 切到新目录后易残留默认 `device_sdma` / `0GB`，或调参时把单 Worker 填成 `50GB/100GB` 导致 8 倍放大 |
| | 2 | **隔离后的新集群尚未跑通 `HTTP 200` 与 900s 复测** | 隔离后发单条请求卡 180s (`HTTP 499`) 且 `kubectl logs` 为空，未在宿主机抓 `docker logs` 即切换排查路径，**隔离版 Exp 2 至今未出过 900s 成绩** |
| | 3 | **4 机 `/root/.cache/libjemalloc.so.2` 尚未用 `/proc/<pid>/maps` 实装验真** | 四机非共享盘，需核验 4 台机均存在同 SHA-256 文件且 4 个引擎进程均已 `LD_PRELOAD` 生效 |
| | 4 | **`3.2.0` 路线未定（隔离 Exp 2 vs 升版 3.3.0+ 开 Rust Render Exp 3）** | 在 `3.2.0` 上隔离版 Exp 2 才是最低 TTFT 方案；要拿 KV 亲和净加速需升级 `>= 3.3.0` |
| | 5 | **驱动底座 (`25.5.2`) 与并发度 (`c=32`) 未拉满** | 驱动比我方低一版，且 `c=32` 仅用到 Decode `20%` 容量（冲高吞吐可压 `c=48/64`） |

---

## 七、客户侧其他支撑接手后「MemCache 初始化起不来 + core dump 为空」日志法医复盘

> 对应逐字还原配置目录：[`configs/field_other_support_decode_oom_50gb/`](./configs/field_other_support_decode_oom_50gb/)。

### 7.1 先纠正三个常见误判（基于 2,162 行 Decode 失败日志逐行实证）

| 常见猜测 | 原始日志逐行实证 | 判定 |
| :--- | :--- | :---: |
| 猜测 A：只有 Prefill 占 206 GiB Engram，Decode 内存宽裕 | **L582–L600 实锤**：故障 Pod 就是 **Decode Pod**（`kv_role='kv_consumer'`, `DP=8, TP=2`, 单机 8 Worker），且 Decode **同样注册了 `51.50 GiB × 2 layers × 2 TP = 206 GiB` Engram 锁页主机内存** | ❌ 已纠正 |
| 猜测 B：是不是 `mmc-local-inprocess.conf` 忘了改 `device_sdma` 或 `0GB` | **L1081–L1090 实锤**：`protocol = device_rdma` 配置正确，且 `ConfigStore (:50089)`、`smem_init`、`hybm_init`、`OpenDevice(rankId=8..15)` **全部成功** | ❌ 已纠正 |
| 猜测 C：是不是触发了 `halMemAlloc ret:6` 抛 Python 异常或 `WaitQpReady` 段错误 | 全篇 2,162 行日志 **0 条 `HYBM ERROR`**、**0 条 `AssertionError`**、**0 条 `Segfault`** | ❌ 已纠正 |

### 7.2 精确死亡时间线与头号根因：`dram.size = 50GB × 8 = 400 GiB/机` 撞上 `661.41 GiB` 可用内存触发 OOM `SIGKILL`

| 日志行号 / 时间 | 关键原始事实 | 工程含义 |
| :--- | :--- | :--- |
| **L28–L34** | `Found ulimit of 1024 and failed to automatically increase` | 额外隐患 1：`ulimit -n` 仅 `1024`（8 Worker + RDMA/ZMQ/HCCL 极易打满 fd） |
| **L582–L600** | Decode 注册 `51.50 GiB × 2 layers × 2 TP = 206 GiB` Engram host memory | Decode 与 Prefill 一样先吃掉 `206 GiB` 锁页主机内存 |
| **L609** | 加载 `727.68 GiB` 模型权重前打印 **`Available RAM: 661.41 GiB`** | 宿主机可用内存远非干净的 1.5 TiB，余量已亮红灯 |
| **L941–L943** | `HCCL_INTRA_ROCE_ENABLE=(unset)` → `roce_mode=false` | 额外隐患 2：A2 集群漏配 `HCCL_INTRA_ROCE_ENABLE=1` |
| **L1081–L1090** | `protocol = device_rdma`、**`dram.size = 50GB`**、`best_effort = true`、`OpenDevice` 全成功 | InProcess 模式下 8 个 Worker 各自锁 `50GB` = **单机强锁 `400 GiB` DRAM** |
| **08:25:00.518–0.648 → 08:25:01** | **第 1 波**：`DP4` & `DP7` 刚进入 `AllocDramMem(50GB)` → `DP4 VllmWorker-0 (pid=6135)` & `DP7 VllmWorker-0 (pid=6134)` 静默死亡（`exit code: None`） | 零报错、零 traceback、零 Segfault |
| **08:25:01.239–1.362 → 08:25:04** | **第 2 波**：`DP6` & `DP5` 刚进入 `AllocDramMem(50GB)` → `DP5 VllmWorker-1 (pid=6164)` & `DP6 VllmWorker-1 (pid=6171)` 静默死亡（`exit code: None`） | 两波精准卡在 `AllocDramMem(50GB)` 分配窗口；**内核/cgroup OOM Killer 发 `SIGKILL(9)` 强杀进程，完美解释零日志 + core dump 为空！** |

### 7.3 离线无外网、无 GDB 环境 1 分钟 3 条必查命令

```bash
# 1) 在失败的 Decode 宿主机上查内核 OOM 铁证（看到 Killed process / Out of memory 即 100% 实锤）
dmesg -T | grep -iE 'oom|killed process|out of memory|page allocation failure' | tail -n 30

# 2) 查剩余内存、连续 2MB 大页 (order9) 与 K8s Pod 退出码 (ExitCode=137 / OOMKilled)
free -h && awk '{s+=$14} END {print "order9_2MB_pages=" s+0}' /proc/buddyinfo
kubectl -n mindie-motor describe pod <FAILED_DECODE_POD> | grep -iE 'Reason|Exit Code|OOM|Limits|Requests'

# 3) 立即验证解法：把 mmc-local-inprocess.conf 的 dram.size 从 50GB 降回 12GB（单机 96 GiB），
#    补上 ulimit -n=65536 与 HCCL_INTRA_ROCE_ENABLE=1，清页缓存后再拉起
sync && echo 3 > /proc/sys/vm/drop_caches
```

> **为什么我方自测从未遇到此故障？** 我方全部 7 组 Motor 实验均严格设置 `dram.size = 12GB`（单机 96 GiB，4 机 384 GiB，对齐直拉 `400 GiB`），启动前清页缓存保证 `order9 >= 60,000`，同时配置 `ulimit -n=65536` 与 `HCCL_INTRA_ROCE_ENABLE=1`。

---

## 八、我方在 4 机 `3.2.0` 中亲手踩过并全部解决的 8 个工程坑

| # | 踩坑现象 | 真实根因 | 已验证解法 |
| :-: | :--- | :--- | :--- |
| **1** | **换 `3.2.0` 镜像自带 Deployer 后 MemCache 0 容量或首请求挂死 180s (`HTTP 499`)** | 镜像自带 `mmc-local-inprocess.conf` 默认写着 `protocol = device_sdma`（A3 专用）和 `dram.size = 0GB`，且 `common.sh` 不会为 A2 自动改写 | 修改当前 `deployer` 目录下的 `mmc-local-inprocess.conf`：`protocol = device_rdma`、`dram.size = 12GB`、`log_level = error` |
| **2** | **`initialize_from_config` 报 `halMemAlloc ret:6` / `VllmWorker died`** | 多轮加载 728 GiB 权重后 Linux 页缓存把连续 2MB 大页（`order9`）打碎归零；反汇编 `libmf_hybm_core.so` 实锤 `MF_HYBM_ENABLE_4K_PAGE` 默认 `0` | 拉起前在 4 台宿主机执行 `sync && echo 3 > /proc/sys/vm/drop_caches` 保证 `order9 >= 60,000`（无需退化 4K 页即可 100% 拉起；或配 `MF_HYBM_ENABLE_4K_PAGE=1` 兜底） |
| **3** | **把直拉 `100GB` 或 `50GB` 照搬进 Motor 导致启动 OOM / P99 飙升** | 直拉是 Standalone（每机 **1** 进程管 `100GB`），Motor 是 InProcess（每机 **8** Worker 各自锁内存，**8 倍放大**） | 对齐直拉填 **`12GB`**（`384 GiB`）；干净 1.5T 整机扩容甜点 **`32GB ~ 48GB`**，严禁在可用内存不足时硬填 `50GB / 100GB` |
| **4** | **`deploy.py` 报 `ValueError: deploy_mode must be one of [...], got: rbg`** | 从 `3.2.0` 镜像拷出的原版 `deployer` 尚不支持 `rbg` | 镜像原版 Deployer 下将 `deploy_mode` 设为 `"multi_deployment"`；用新版 RBG Deployer 时 4 机带 `node_selector` 务必设 `gang_scheduling: false` |
| **5** | **`vllm-render` 启动报 `Unknown quantization method: ascend`** | `multi_deployment` 纯 CPU Render 容器读 w8a8 权重触发量化校验失败 | 在 `render_config.launch_args` 显式加 `"hf_overrides": {"quantization_config": null}`（见 [MultiDep 配置](./configs/lab_4node_320_multidep_jemalloc_exp3/user_config.json)） |
| **6** | **新版 RBG Deployer 配 `render_config: {"enable": true}` 100% 返 `HTTP 400`** | 省略 `"backend"` 默认走 `3.2.0` Rust Render，把未传采样字段序列化成 `null` | 在 `3.2.0` 镜像上必须显式写 `"backend": "python"`；要享 Rust Render 加速需升 `MindIE-Motor >= 3.3.0` |
| **7** | **4 机混布 + 关 Render 触发 `dispatch_to_p` 飙到 `7.8s` → 熔断 → Decode 死锁** | 控制面抢 Prefill CPU 与 Engram 带宽，同步分词超时触发 `pd_hybrid` 降级打到 `FULL_DECODE_ONLY` Decode | 必须配置 6 个 `*_node_selector` 将控制面全挪到 Decode 机，Prefill 独占 2 台物理机 |
| **8** | **照抄新典配 `VLLM_USE_V2_MODEL_RUNNER=1` 报错 `DSA-CP is not supported by Model Runner V2`** | `DP2×TP8` 长上下文强依赖 `enable_dsa_cp: true`，与 Model Runner V2 互斥 | `env.json` 中必须保持 **`VLLM_USE_V2_MODEL_RUNNER=0`** |

---

## 九、压测数据集、统计口径与落地路线选型建议

### 9.1 数据集与工具链锁定
- **数据集**：`semianalysisai/cc-traces-weka-062126-256k`（Revision `8fecd2fc56694469f758f0afbbb6335ad3043740`，`traces.jsonl` `568,864,747 bytes`，SHA-256 `e39cd2ff3eba21d4a3664be51da743ac3d2149a1933898cafc7bfeac8147eeef`，拆分为 `393` 个独立 JSON；ISL `P50≈65K / P90≈137K / P99≈184K`，OSL `P50≈215 / P99≈4,200`，理论前缀缓存命中上限 `94.5%~95.1%`）。
- **工具链**：`AISBench/benchmark`（`ais_bench_benchmark==3.1.0`, `--mode agentx_raw`）+ `agentx-harness==1.0.13`（`aiperf==1.0.13`），封装为离线镜像 `dsv41-agentx-bench:v1`，统一 `--concurrency 32 --benchmark-duration 900.0 --endpoint /v1/chat/completions --model dsv41 --custom-dataset-type weka_trace`。

### 9.2 落地路线选型建议

| 业务目标 | 推荐落地方案 | 参考配置一键跳转 |
| :--- | :--- | :--- |
| **留在官方 `3.2.0` 镜像，追求 4 机最低 TTFT 与最高稳态吞吐** | **4 机控制面全放 Decode（6×`node_selector`）+ `load_balance`（关 KV 亲和与 Python Render）+ 4 机同 SHA-256 `libjemalloc.so.2` + `dram.size=12GB`（干净整机可扩 `32GB`）+ 外部独立压测机** | [Group C 配置](./configs/lab_4node_320_groupC_isolated_exp2/) 或将 [MultiDep 配置](./configs/lab_4node_320_multidep_jemalloc_exp3/) 切回 `load_balance` |
| **追求 KV 亲和净加速，TTFT 全面反超实验二与直拉** | 升级至包含修复版 Rust Render 的 **`MindIE-Motor >= 3.3.0`** 镜像，开启 `kv_cache_affinity` + Rust Render（`~67 ms`、0 报错）+ 4 机控制面放 Decode | [我方 5 机 Exp 3 配置](./configs/lab_5node_exp3_motor_kva/)（叠加 6×`node_selector`） |
| **立即修复客户侧 Decode `MemCache` 初始化静默失败** | 把 `dram.size` 从 `50GB` 降回 **`12GB`**（单机 96 GiB），清页缓存、提 `ulimit -n=65536`、补 `HCCL_INTRA_ROCE_ENABLE=1`，并执行第 7.3 节 `dmesg` 确认 OOM 记录 | [Decode 失败还原配置](./configs/field_other_support_decode_oom_50gb/) |
