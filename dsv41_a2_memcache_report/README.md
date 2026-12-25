# DeepSeek-V4.1-Flash（Atlas 800I A2 · 4 机 32 卡）MindIE-Motor + MemCache + KV 亲和复现复盘、证据边界与故障排查报告

- **报告时间**：`2026-12-25 00:52 PST`（美国旧金山时间）
- **修订说明（红队审查全量整改版）**：本版本已全量吸收红队审查意见（`P0-01` ~ `P0-16` 及关键 `P1/P2`），重点完成：披露评测框架 `benchmark_valid=false` 状态、拆分镜像/源码/横幅三重版本链、将方案级对比从“严格单变量”降级、披露 351 条预热混入缓存计数与取消请求截尾偏差、修正 133 项复算中的 9 处舍入与公式残差错误、重写 Decode 失败多假设故障树，并撤下公开仓库中的未打码微信原图与具体客户名称。
- **配置查看方式**：全部 12 组实验配置文件（3 件套或直拉脚本）归档在 [`configs/`](./configs/README.md)，正文通过相对链接一键跳转。

---

## 目录导航

- [首页直答：决策者与研发最易追问的 6 个尖锐问题](#首页直答决策者与研发最易追问的-6-个尖锐问题)
- [表 0：全篇论断证据等级与红队诚实审计表](#表-0全篇论断证据等级与红队诚实审计表)
- [一、环境与完整版本链核验（表 1：不宣称“100% 一致”）](#一环境与完整版本链核验表-1不宣称100-一致)
- [二、全量 12 组实验配置索引与关键差异核查（表 2A / 2B）](#二全量-12-组实验配置索引与关键差异核查表-2a--2b)
- [三、三套环境各自独立实测结果（表 3 / 4 / 5A / 5B：补齐取消数与口径拆分）](#三三套环境各自独立实测结果表-3--4--5a--5b补齐取消数与口径拆分)
- [四、跨环境相对变化总览（表 6 / 7：附直拉脚本 `--profiler-config` 差异声明）](#四跨环境相对变化总览表-6--7附直拉脚本---profiler-config-差异声明)
- [五、正在补跑的 4 机严格单变量实验（Run 1 / 2 / 3）设计与验收表（表 8 / 9）](#五正在补跑的-4-机严格单变量实验run-1--2--3设计与验收表表-8--9)
- [六、机制观察与未消融边界：Group B vs MultiDep、Render 兼容性、残差分解与竞争假说（表 10 / 11 / 12）](#六机制观察与未消融边界group-b-vs-multideprender-兼容性残差分解与竞争假说表-10--11--12)
- [七、客户 A 环境其他支撑接手后「MemCache 初始化失败」日志复盘与多假设故障树](#七客户-a-环境其他支撑接手后memcache-初始化失败日志复盘与多假设故障树)
- [八、我方在 4 机 `3.2.0` 中遇到的工程问题与当前边界（表 14）](#八我方在-4-机-320-中遇到的工程问题与当前边界表-14)
- [九、分档落地建议（严格区分已测候选、待验证候选与升级验证路线）](#九分档落地建议严格区分已测候选待验证候选与升级验证路线)

---

## 首页直答：决策者与研发最易追问的 6 个尖锐问题

| 尖锐追问 | 坦诚直答（不回避任何缺陷） |
| :--- | :--- |
| **1. 为什么五机三组原始 `manifest.json` 都被框架判为 `invalid`？** | `scripts/run_exp_and_collect.sh` 第 137 行硬编码了 `--unsafe-override`，且三个 `manifest.json` 的 `benchmark_valid=false`、`comparison_scope="invalid"`、`submission_valid=false`，数据集 revision / expected_sha256 / actual_sha256 字段均为空（`dataset_provenance_unverified`）。因此当前结果**仅可用于内部工程趋势分析，不能宣称为通过 AgentX 合规校验的标准化提交**。正在补跑的 Run 1/2/3 先保持同一压测入口确保内部可比，后续另安排去除 override 并落盘完整文件哈希清单的合规复测。 |
| **2. 你们五机实际跑的到底是 `v3.1.0`、`3.2.0` 还是 `master`？** | 存在**三重版本标识冲突，目前尚未完全闭环**：归档 `user_config.json` 写的是官方 `3.2.0` tag；历史记录说明五机实际构建了叠加 `master (d9183c8f)` 源码的派生 `jemalloc` 镜像；而原始日志 `vllm-coordinator-0_excerpt.log` 第 17 行打印的启动横幅却是 `MindIE-Motor - v3.1.0`（可能是分支版本常量未升级，但在核查源码常量与运行态 `imageID` 前不能断言）。新补跑的 Run 1/2/3 已实采全量 7 容器统一不可变 `imageID`（`sha256:b77ce11d...`）及 `MindIE-Motor - v3.2.0 - Coordinator` 横幅。 |
| **3. 为什么五机开启 KV 亲和后 TTFT Avg 降了 7.3%，但 TTFT P99 反而劣化 +6.8%？** | 事实必须正面承认：五机 Exp 3 相对 Exp 2 虽然 TTFT Avg 降 `-7.3%`、P50 降 `-10.4%`，但 **TTFT P99 劣化 `+6.8%`（相对直拉劣化 `+24.7%`）**、ITL Avg `+1.7%`、TTST Avg `+24.3%`、输出吞吐 `-0.6%`。在未按同 `request_id` 采集每秒双 DP 队列长度前，不能断言是否由热点排队或样本截尾引起，故**严禁宣称“TTFT 全面反超”**。 |
| **4. 怎么证明四机 Group B 慢 287.8 ms 一定是 Python Render 造成的？** | **目前不能证明**。Group C → Group B 同时改变了 17 个配置叶子字段（调度策略、Render、ZMQ 事件、KV-Conductor、权重参数、`token-only` 请求路径），`+521.5 ms` 的 dispatch 增量和 `−233.69 ms` 的未解释残差均未做同 `request_id` 消融。只能客观陈述「本轮完整方案对比中，Group B 慢于 Group C」。 |
| **5. 没有 OOM 记录，为什么怀疑客户侧 Decode 启动失败是 OOM？** | **目前仅是高优先级待验证假设，绝非定案**。原日志中 `exit code: None` 并不能独立证明 `SIGKILL`，空 core dump 也不能排除 `SIGSEGV/SIGABRT`，且缺少宿主机 `cgroup memory.events` 与 `dmesg`。第七章已重写为 9 项多假设故障树，并将「紧急恢复」与「单变量根因定位（先只改 `dram.size`）」彻底拆开。 |
| **6. 报告推荐的 `Group C + jemalloc` 实际跑过吗？** | **尚未跑完**。此前四机 `jemalloc` 仅在 MultiDep（混入 31 个配置差异 + 同机压测）中跑过。目前正在同 4 台 `910B3` 上紧急补跑严格单变量 **Run 1（控面放 Prefill）→ Run 2（控面放 Decode）→ Run 3（加 `jemalloc`）**，跑完前该组合仅列为「待验证候选」。 |

---

## 表 0：全篇论断证据等级与红队诚实审计表

> 彻底弃用“严格单变量实锤 / 100% 一致 / 已闭环”等越级表述，逐条标明合理证据等级与仍缺失的证据。

| 论断 / 关注项 | 当前合理证据等级 | 关键事实与混杂边界 | 仍缺失的证据 / 闭环动作 |
| :--- | :---: | :--- | :--- |
| **评测框架合规有效性** | **❌ 历史五机均为 `invalid`** | 仓库 `results/exp1~3/manifest.json` 均为 `benchmark_valid=false`、`comparison_scope="invalid"`、`submission_valid=false`（硬编码 `--unsafe-override` + 数据集哈希字段为空）。 | 去 override 合规复测 + 落盘原始 JSONL 与 393 文件哈希清单。 |
| **五机 KV 亲和完整方案降低平均 TTFT** | **同环境完整方案单次观察** | Exp 2 → Exp 3 变更 11 个配置字段，且运行态 Coordinator 从 `1/1` 变为 `2/2`（含 Rust Render）、新增 KV-Conductor、Decode engine-0/1 物理节点互换；本轮 TTFT Avg `-7.3%`、P50 `-10.4%`，**但 TTFT P99 `+6.8%`**；另有 351 条预热混入缓存计数、13 条请求超时取消。 | 独立重复试验、版本链核实、分离 `T0/T1/T2/T3` 缓存窗口与组件消融。 |
| **四机 `3.2.0` Group C 优于 Group B** | **同平台完整方案单次观察** | Group C → Group B 变更 17 个配置字段 + `token-only` 路径；本轮 Group C 在 TTFT Avg（`3,695` vs `3,983 ms`）、P99（`9,108` vs `10,909 ms`）与总吞吐上优于 Group B。 | 组件消融、重复试验、明确四机原始日志及回退分母去重。 |
| **Python Render 是四机劣化的主要瓶颈** | **有定量线索（未消融）** | 本轮 Group B `dispatch_to_p` 均值 `524.7 ms`（较 Group C 高 `521.5 ms`），且观测到 `326/1,311 (24.9%)` 回退日志；但分母 `1,311` 明显高于完成数 `944`，且未做同 `request_id` 关键路径拆解。 | 同 `request_id` 关键路径时间戳 + LB/KV × Render 消融矩阵。 |
| **Rust Render 必然优于 Python Render** | **尚未同镜像同机验证** | 跨版本对比（五机 `master` 派生镜像 vs 四机官方 `3.2.0`）；且官方 `3.2.0` RBG 省略 `backend` 走 Rust Render 返 `HTTP 400` 属于**兼容性故障**，不属于同功能性能对比。 | 在同一修复版镜像、同一集群做仅切 Render 后端的 A/B 实测。 |
| **客户 A 环境此前 MemCache 已参与工作** | **有支持证据** | 客户 A 环境实验一/二/三均观测到 `~85.4%~86.7%` 外部前缀缓存命中（表 5A 及脱敏摘录 A），且 2 台 Decode 就绪时 MetaService 上报 `192 GiB` 注册容量。 | 完整 4 机就绪时 MetaService 注册容量与原始 `/metrics` 文件归档。 |
| **客户 A 环境实验三 KV 路由生效** | **间接支持** | 客户 Exp 3 Prefill HBM 命中率由 `14.44%` 升至 `20.65%`（P0 `17.4%` / P1 `24.0%`）；但综合覆盖率仅增 `+0.06 pp`（大量命中可能仅在 HBM/MMC 层级间转移）。 | 客户侧 Coordinator 实际路由策略占比（亲和 vs 回退 LB）、预测与实际命中误差。 |
| **4 机控制面放 Decode 优于放 Prefill** | **🔄 正在同机单变量验证** | 此前无同卡同配置单变量对照；**Run 1（控面放 Prefill）正于同 4 台 `910B3` 上运行中**，完成后无缝切 **Run 2（仅移 3 个控制面 selector 到 Decode）**。 | 完成 Run 1 vs Run 2（及后续多轮重复 + KV 场景交互验证）。 |
| **`libjemalloc.so.2` 能优化 TTFT / ITL** | **🔄 正在同机单变量验证** | 此前 Group B vs MultiDep 混入 31 个配置差异与同机压测，不能归功于 `jemalloc`；**Run 3（相对 Run 2 仅加 P+D `LD_PRELOAD`）待接续跑完**。 | 完成 Run 2 vs Run 3（逐 Worker `/proc/$pid/maps` 核验）。 |
| **客户 A 环境 Decode 启动失败由 OOM 导致** | **待验证假设（故障树最高优先级之一）** | 日志 L1086 确认 `dram.size=50GB`（单机 8 Worker 申请上限 `400 GiB`）、L609 权重前快照 `Available RAM=661.41 GiB`、0 报错退出；但无宿主机 `cgroup memory.events` / `dmesg`，且未公开完整 2,162 行原件。 | 故障宿主机执行第七章 `cgroup v2` + `dmesg` + 单变量降 `dram.size` 诊断。 |
| **`>= 3.3.0` 可解决当前问题 / `12GB` 最优** | **升级候选 / 未做容量扫描** | 尚未提供正式 `3.3.0` 镜像 digest 同机 A/B 实测，也未做 `12GB / 24GB / 32GB / 48GB` 容量扫描。 | 指定发布 digest 复测 + 容量扫描实验。 |

---

## 一、环境与完整版本链核验（表 1：不宣称“100% 一致”）

> 遵循不可变镜像 digest 与运行时取证原则：将「配置声明 tag」「实际运行 `imageID`」「启动横幅」「源码/派生镜像」「逐机硬件/驱动」全部拆列，**彻底删除所有未经逐项 digest 核验的“100% 一致”表述**。

| 核验维度 | 我方 5 机实验组（Exp 1/2/3） | 我方 4 机旧复现组（Group A/B/C & MultiDep） | 我方新补跑组（Run 1 / 2 / 3 · 进行中） | 客户 A 环境（4 机） |
| :--- | :--- | :--- | :--- | :--- |
| **归档配置声明镜像 tag** | Exp 1：`vllm-ascend:v0.30.0`；Exp 2/3：`mindie-motor:3.2.0-vllm_ascend0.30.0-...` | `mindie-motor:3.2.0-vllm_ascend0.30.0-a2-ubuntu22.04-py3.12` | 同左（官方 `3.2.0` 镜像） | Exp 1：`vllm-ascend:v0.30.0`；Exp 2/3/MultiDep：官方 `3.2.0` tag |
| **实际运行不可变 `imageID` / 派生说明** | **⚠️ 与配置 tag 不符**：历史记录载明构建了 `v0.30.0-jemalloc` 与叠加 `master (d9183c8f)` 的 `d9183c8f-jemalloc` 派生镜像，缺完整运行时 `imageID` 清单 | 正文曾记截断 digest `sha256:3bbd0d99...`，缺逐容器运行时 `imageID` 快照 | **✅ 已实采全部 7 容器统一 `imageID`**：`sha256:b77ce11d4b1eb3e89c39077edde4ec07e690300c2275a853177b12eb87e5c2b1` | **⚠️ 缺运行时 `imageID` 清单**；历史报告另有 Exp 2/3 叠加 12 月初 master 源码的记载，待逐容器核验 |
| **Coordinator 启动横幅版本** | **⚠️ 存在冲突**：Exp 2/3 原始日志第 17 行打印 `MindIE-Motor - v3.1.0`（与 `3.2.0` tag / `master` 源码形成三重标识，待核查源码常量） | 未公开完整日志原件 | **✅ 已实采**：`MindIE-Motor - v3.2.0 - Coordinator`（`load_balance`, Render disabled） | 缺完整 Coordinator 启动横幅日志 |
| **Deployer 模式与来源** | Exp 1：Docker 直拉；Exp 2/3：RBG `v0.8.0` | Group A/B/C：新版 RBG Deployer；MultiDep：镜像拷出 `deployer_320` (`multi_deployment`) | 统一使用镜像拷出 `deployer_320` (`multi_deployment`，`dshm_size=512Gi`) | Exp 1：Docker 直拉；Exp 2/3：RBG；后期隔离版：镜像拷出 `multi_deployment` |
| **芯片子型号与 HDK 驱动** | 4 台算力机 `910B3` · HDK `26.1.1` | 4 台算力机 `910B3` · HDK `26.1.1` | 4 台算力机 `910B3` · HDK `26.1.1`（独立第 5 机压测） | 现场反馈为 **`910B4` · HDK `25.5.2`**（注：历史页面 `kv-affinity.html` 曾记为 `910B3`，尚未拿到 4 台逐机 `npu-smi` 实采表） |
| **MindCluster / K8s / 容器运行时** | `volcano-npu_v26.3.0` · K8s `v1.28.15` · `containerd 2.2.1` | 同左 | 同左 | MindCluster `v26.0.0` · 离线 K8s（无 GDB，`kubectl logs` 受限，四机非共享本地盘） |
| **CANN / vLLM / MMC（声明版本）** | CANN `9.2.1` · `vllm/vllm-ascend 0.30.0` · `memcache_hybrid 1.3.0` · `memfabric_hybrid 1.3.0` | 同左 | 同左 | 同左（Decode 失败日志实证 `vllm 0.30.0`、`memfabric_hybrid 1.3.0` commit `9dc22e2a`） |
| **`libjemalloc.so.2` 与验证状态** | 派生镜像内置 `/usr/lib/aarch64-linux-gnu/libjemalloc.so.2`（脚本仅探针检查 Prefill 系统路径，未逐 Worker 验 `/proc/$pid/maps`） | Group A/B/C 无；MultiDep 挂载 `/root/.cache/libjemalloc.so.2`（`sha256:6fa9db2a...`，此前仅记 `maps=4`，未逐 Worker PID 统计） | Run 1/2 已逐进程实采 4 引擎 Pod（14+14+11+11 PID）`jemalloc=0`；Run 3 将逐 PID 实采全量加载 | Exp 1 直拉镜像内置；Exp 2/3 归档 `env.json` 无 `LD_PRELOAD`（后期补拷至 4 机 `/root/.cache/`，尚未逐进程验真） |
| **控制面 selector 数量** | 未配置 selector（独立第 5 机承载控制面） | Group A：`0`；Group C：**5 个**（其中 **3 个**为控制面）；Group B / MultiDep：**6 个**（其中 **4 个**为控制面） | 统一 **5 个** selector（**固定 P/D 2 个，仅移动 3 个控制面**：`controller / coordinator / kv_pool`） | Exp 2/3：`0`；隔离版 MultiDep：**6 个**（4 个控制面） |

---

## 二、全量 12 组实验配置索引与关键差异核查（表 2A / 2B）

> 所有归档文件仅表示**静态配置声明**，运行时是否生效以实际 Pod 渲染配置、容器 `imageID` 与进程状态为准。完整索引与逐目录说明见 [`configs/README.md`](./configs/README.md)。

### 表 2A：我方自测环境归档配置（7 组）

| 实验组 | 调度 / Render | Selector 数量 | `LD_PRELOAD` / `4K` / `dshm_size` | `mmc` 申请上限 | 配置文件一键跳转 |
| :--- | :--- | :-: | :--- | :--- | :--- |
| **我方 5 机 · 实验一（直拉）** | 外部 Proxy / — | — | 系统路径 / 未设 / Docker 参数（未归档 `docker run`） | `100GB` (Standalone) + `0GB` (vLLM) | [说明](./configs/lab_5node_exp1_direct/README.md) · [Prefill](./configs/lab_5node_exp1_direct/run_dp_template_prefill.sh) · [Decode](./configs/lab_5node_exp1_direct/run_dp_template_decode.sh) · [mmc-standalone](./configs/lab_5node_exp1_direct/mmc-local-standalone.conf) · [mmc-local](./configs/lab_5node_exp1_direct/mmc-local.conf) |
| **我方 5 机 · 实验二（LB）** | `load_balance` / 未配置 | 0 | 系统路径 / 未设 / 未显式配 | `12GB` × 32 = `384 GiB` | [说明](./configs/lab_5node_exp2_motor_lb/README.md) · [user_config.json](./configs/lab_5node_exp2_motor_lb/user_config.json) · [env.json](./configs/lab_5node_exp2_motor_lb/env.json) · [mmc-local-inprocess.conf](./configs/lab_5node_exp2_motor_lb/mmc-local-inprocess.conf) |
| **我方 5 机 · 实验三（KV）** | `kv_cache_affinity (0.3)` / 未配置（运行态有 Rust 日志） | 0 | 系统路径 / 未设 / 未显式配 | `12GB` × 32 = `384 GiB` | [说明](./configs/lab_5node_exp3_motor_kva/README.md) · [user_config.json](./configs/lab_5node_exp3_motor_kva/user_config.json) · [env.json](./configs/lab_5node_exp3_motor_kva/env.json) · [mmc-local-inprocess.conf](./configs/lab_5node_exp3_motor_kva/mmc-local-inprocess.conf) |
| **我方 4 机 · Group A** | `kv_cache_affinity (0.3)` / 未配置 | 0 | 无 / `4K=1` / 未显式配 | `12GB` × 32 = `384 GiB` | [说明](./configs/lab_4node_320_groupA_mixed_crash/README.md) · [user_config.json](./configs/lab_4node_320_groupA_mixed_crash/user_config.json) · [env.json](./configs/lab_4node_320_groupA_mixed_crash/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_groupA_mixed_crash/mmc-local-inprocess.conf) |
| **我方 4 机 · Group C** | `load_balance` / 未配置 | **5**（3 控面） | 无 / `4K=1` / 未显式配 | `12GB` × 32 = `384 GiB` | [说明](./configs/lab_4node_320_groupC_isolated_exp2/README.md) · [user_config.json](./configs/lab_4node_320_groupC_isolated_exp2/user_config.json) · [env.json](./configs/lab_4node_320_groupC_isolated_exp2/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_groupC_isolated_exp2/mmc-local-inprocess.conf) |
| **我方 4 机 · Group B** | `kv_cache_affinity (1.5)` / Python | **6**（4 控面） | 无 / `4K=1` / 未显式配 | `12GB` × 32 = `384 GiB` | [说明](./configs/lab_4node_320_groupB_isolated_exp3/README.md) · [user_config.json](./configs/lab_4node_320_groupB_isolated_exp3/user_config.json) · [env.json](./configs/lab_4node_320_groupB_isolated_exp3/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_groupB_isolated_exp3/mmc-local-inprocess.conf) |
| **我方纯 4 机 · MultiDep** | `kv_cache_affinity (1.5)` / `launch_args` | **6**（4 控面） | Cache 路径 / 未设 / `512Gi`（+11 项 env 差异） | `12GB` × 32 = `384 GiB` | [说明](./configs/lab_4node_320_multidep_jemalloc_exp3/README.md) · [user_config.json](./configs/lab_4node_320_multidep_jemalloc_exp3/user_config.json) · [env.json](./configs/lab_4node_320_multidep_jemalloc_exp3/env.json) · [mmc-local-inprocess.conf](./configs/lab_4node_320_multidep_jemalloc_exp3/mmc-local-inprocess.conf) |

### 表 2B：客户 A 环境归档配置（5 组）

| 实验组 | 调度 / Render | Selector 数量 | `LD_PRELOAD` / `4K` / `dshm_size` | `mmc` 申请上限 | 配置文件一键跳转 |
| :--- | :--- | :-: | :--- | :--- | :--- |
| **客户 A · 实验一（直拉）** | 外部 Proxy / — | — | 系统路径 / 未设 / **模板额外含 `--profiler-config`** | `100GB` (Standalone) + `0GB` (vLLM) | [说明](./configs/field_4node_exp1_direct/README.md) · [Prefill](./configs/field_4node_exp1_direct/run_dp_template_prefill.sh) · [Decode](./configs/field_4node_exp1_direct/run_dp_template_decode.sh) · [mmc-standalone](./configs/field_4node_exp1_direct/mmc-local-standalone.conf) · [mmc-local](./configs/field_4node_exp1_direct/mmc-local.conf) |
| **客户 A · 实验二（LB）** | `load_balance` / 未配置 | 0（未约束落位） | 无（归档 `env.json` 无 `LD_PRELOAD`）/ 未设 / 未显式配 | `12GB` × 32（实测 2D 注册 `192 GiB`） | [说明](./configs/field_4node_exp2_motor_lb/README.md) · [user_config.json](./configs/field_4node_exp2_motor_lb/user_config.json) · [env.json](./configs/field_4node_exp2_motor_lb/env.json) · [mmc-local-inprocess.conf](./configs/field_4node_exp2_motor_lb/mmc-local-inprocess.conf) |
| **客户 A · 实验三（KV）** | `kv_cache_affinity (0.3)` / 未配置 | 0（未约束落位） | 无 / 未设 / 未显式配 | `12GB` × 32（申请上限 `384 GiB`） | [说明](./configs/field_4node_exp3_motor_kva/README.md) · [user_config.json](./configs/field_4node_exp3_motor_kva/user_config.json) · [env.json](./configs/field_4node_exp3_motor_kva/env.json) · [mmc-local-inprocess.conf](./configs/field_4node_exp3_motor_kva/mmc-local-inprocess.conf) |
| **客户 A · 隔离 MultiDep** | `kv_cache_affinity (1.5)` / `launch_args` | **6**（4 控面） | Cache 路径 / 未设 / `512Gi`（**客户端尚未完成压测验收**） | `12GB` × 32 | [说明](./configs/field_4node_exp3_isolated_multidep/README.md) · [user_config.json](./configs/field_4node_exp3_isolated_multidep/user_config.json) · [env.json](./configs/field_4node_exp3_isolated_multidep/env.json) · [mmc-local-inprocess.conf](./configs/field_4node_exp3_isolated_multidep/mmc-local-inprocess.conf) |
| **客户 A · Decode 失败观察还原** | 未知 | 未知 | 日志观察 `ulimit -n=1024`, `HCCL_INTRA_ROCE_ENABLE=(unset)` | **`50GB`** (`best_effort=true`, 8 Worker 申请上限 `400 GiB/机`) | [说明](./configs/field_other_support_decode_oom_50gb/README.md) · [mmc.observed.conf](./configs/field_other_support_decode_oom_50gb/mmc-local-inprocess.observed.conf) · [decode_args.observed.json](./configs/field_other_support_decode_oom_50gb/decode_args.observed.json) · [env.observed.json](./configs/field_other_support_decode_oom_50gb/env.observed.json) |

---

## 三、三套环境各自独立实测结果（表 3 / 4 / 5A / 5B：补齐取消数与口径拆分）

> **重要方法论披露（P0-01 / P0-05 / P0-06）**：
> 1. **框架有效性**：表 3 三组原始 `manifest.json` 均标记 `benchmark_valid=false / comparison_scope=invalid`（因硬编码 `--unsafe-override` 与未记录数据集哈希）。
> 2. **取消请求与截尾偏差**：发压目标时长为 `900s`，三组均触发 `grace_period_timeout=True`（实际统计时长 `940s / 930s / 930s`），存在 **`17 / 13 / 13` 条被取消的在途长请求**（取消率 `1.84% / 1.32% / 1.32%`）；客户端 `0.00%` 仅指 `Request Error Rate`，**不代表全部已发请求成功**，且完成请求上的尾延迟存在截尾偏差。
> 3. **预热流量污染缓存计数**：五机每轮正式发压前均执行 **351 条预热请求**（输入 `39.44M / 39.55M / 39.37M` tokens），而采集脚本的 `t0→t1` 跨越预热+正式+收尾全流程，因此表 3/4 中的缓存命中率均属于**「全流程累计增量（含预热）」**，**不得直接用来归因正式发压窗口的 TTFT 收益**。
> 4. **数值精度**：以下全部百分比均已按 133 项复算明细逐一校正至全精度四舍五入结果。

### 表 3：我方 5 机环境（同环境完整方案级 A/B 单次观察 · `910B3` · `HDK 26.1.1`）

| 核心指标 | [Exp 1 · 原生直拉](./configs/lab_5node_exp1_direct/) | [Exp 2 · Motor LB 方案](./configs/lab_5node_exp2_motor_lb/) | [Exp 3 · Motor KV+Rust 完整方案](./configs/lab_5node_exp3_motor_kva/) | Exp 3 vs Exp 2（方案级单次观察） | Exp 3 vs Exp 1 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **框架校验状态 (`benchmark_valid`)** | `false` (`invalid`) | `false` (`invalid`) | `false` (`invalid`) | 均含 `--unsafe-override` | 同左 |
| **900s 时已发 / 已完成 / 在途** | `925` / `893` / `32` | `983` / `958` / `25` | `982` / `958` / `24` | 900s 完成数均为 `958` | — |
| **最终完成 / 取消 (取消率) / 客户端报错** | `908` / `17 (1.84%)` / `0` | `970` / `13 (1.32%)` / `0` | `969` / `13 (1.32%)` / `0` | 完成 `-0.1%` | 完成 `+6.7%` |
| **实际 profiling 统计时长（吞吐分母）** | `940.0s` (`grace_timeout`) | `930.0s` (`grace_timeout`) | `930.0s` (`grace_timeout`) | 同为 `930s` | `-10s` |
| **正式完成输入 Token / 预热输入 Token** | `69.80M` / `39.44M` | `76.54M` / `39.55M` | `76.77M` / `39.37M` | `+0.3%` | `+10.0%` |
| **请求吞吐 (req/s)** | `0.97` (`0.9660`) | `1.04` (`1.0430`) | `1.04` (`1.0419`) | **`-0.1%`** | **`+7.9%`** |
| **总 Token 吞吐 (tok/s)** | `74,764.06` | `82,905.87` | **`83,151.81`** | `+0.3%` | `+11.2%` |
| **输出 Token 吞吐 (tok/s)** | `508.71` | **`606.29`** | `602.87` | `-0.6%` | `+18.5%` |
| **单用户输出 / 端到端速率 (tok/s/user)** | `22.45` / `16.86` | **`27.21`** / `19.46` | `26.67` / **`19.66`** | `-2.0%` / `+1.0%` | `+18.8%` / `+16.6%` |
| **TTFT Avg (ms)** | `3,689.66` | `3,842.45` | **`3,561.39`** | **`-7.3%`** | **`-3.5%`** |
| **TTFT Min / P50 / P75 (ms)** | `1,037` / `3,174` / `4,391` | **`763`** / `3,303` / `4,387` | `867` / **`2,959`** / **`4,217`** | P50 **`-10.4%`** | P50 `-6.8%` |
| **TTFT P90 / P95 (ms)** | `6,158` / **`7,279`** | `5,836` / `8,222` | **`5,587`** / `7,329` | `-4.3%` / `-10.9%` | `-9.3%` / `+0.7%` |
| **TTFT P99 / Max (ms)** | **`12,852`** / `19,628` | `15,011` / `18,383` | `16,026` / **`17,575`** | **P99 `+6.8%`（劣化）** | **P99 `+24.7%`（劣化）** |
| **TTST Avg / P50 (ms)** | `76.05` / `71.23` | **`50.68`** / `54.52` | `62.97` / **`53.46`** | `+24.3%` / `-1.9%` | `-17.2%` / **`-25.0%`** |
| **ITL Avg / P50 / P99 (ms)** | `46.14` / `46.16` / `72.06` | **`37.91`** / **`37.17`** / `66.83` | `38.55` / `38.09` / **`62.65`** | `+1.7%` / `+2.5%` / `-6.3%` | `-16.4%` / `-17.5%` / `-13.1%` |
| **E2EL Avg / P50 / P99 (ms)** | `25,962` / `14,136` / `206,182` | `23,765` / `12,659` / `193,397` | **`23,689`** / **`12,500`** / **`174,830`** | `-0.3%` / `-1.3%` / `-9.6%` | `-8.8%` / `-11.6%` / `-15.2%` |
| **全流程 HBM 命中率（含预热）** | `15.04%` (`16.74M / 111.29M`) | `15.75%` (`18.56M / 117.86M`) | `24.29%` (`28.65M / 117.97M`) | `+8.54 pp` | `+9.25 pp` |
| **全流程 EXT 条件命中率（含预热）** | `86.51%` (`81.80M / 94.56M`) | `86.65%` (`86.04M / 99.30M`) | `86.09%` (`76.89M / 89.32M`) | `-0.56 pp` | **`-0.43 pp`** |
| **全流程三级拆解：HBM / MMC 占全量 / 两级未命中** | `15.04%` / `73.50%` / `11.46%` | `15.75%` / `73.00%` / `11.25%` | `24.29%` / `65.18%` / `10.54%` | 综合覆盖 `+0.71 pp` (`89.46%`) | 综合覆盖 `+0.92 pp` |
| **MetaService 注册容量 / `alloc_failures_total`** | `400.0 GiB` (4 段) / **`0 → 179`**（`batch: 0→27`） | `384.0 GiB` (32 段) / `0` | `384.0 GiB` (32 段) / `0` | 池注册差 `-4%` vs 直拉 | 注：直拉存在 179 次分配失败待查 |

> **五机运行态差异补充（P0-03 / P1-05）**：除 11 项配置变更外，Exp 3 相对 Exp 2 运行态还新增了 `KV-Conductor`、Coordinator 从 `1/1` 变为 `2/2`（含 Rust Render）、且 Decode `engine-0 / engine-1` 物理落位在 `node-03` 与 `node-04` 间互换。另外，Exp 3 原始日志观测到两项待排查线索：① `vllm-kv-conductor-0` 第 15–16 行出现 `replay: bad seq len 0` 与正式窗口内 `kv_event apply_error ... parent block not found`；② Coordinator 尾段 26 条不重复调度日志中 17 条走 `kv_cache_affinity`、9 条回退 `load_balance`（部分 `repicked=True`），证明并非 100% 请求都走亲和路径。

---

### 表 4：我方 4 机 `3.2.0` 旧复现组（同平台完整方案级单次观察 · `910B3`）

> ⚠️ **边界声明（P0-04 / P0-08 / P1-06）**：
> - **Group C vs Group B** 有 17 个配置叶子字段变化及 `token-only` 路径差异，属于**同平台完整方案单次观察**，不直接归因单个子组件；
> - **Group B vs MultiDep** 存在 **`20` 项 `user_config.json` + `11` 项 `env.json` 共 31 项配置差异**（见表 10）且压测机位置不同，MultiDep 数据不能归因于 `jemalloc`；
> - Group B / MultiDep 的 `Already borrowed` 分母（`1,311 / 1,308`）明显大于完成请求数（`944 / 938`），差额（`367 / 370`）接近 351 条预热请求，尚未按 `request_id` 去重分离正式窗口。

| 核心指标 | [Group A](./configs/lab_4node_320_groupA_mixed_crash/)<br>（0 selector · 未配 Render · `lw=0.3`） | [Group C · LB 完整方案](./configs/lab_4node_320_groupC_isolated_exp2/)<br>（5 selector · 3 控面在 Decode） | [Group B · KV+PyRender 完整方案](./configs/lab_4node_320_groupB_isolated_exp3/)<br>（6 selector · 4 控面在 Decode） | [MultiDep · 多变量对照](./configs/lab_4node_320_multidep_jemalloc_exp3/)<br>（`multi_deployment` · Decode 同机压测 · 31 项配置差异） | Group B vs Group C（方案级单次观察） |
| :--- | :---: | ---: | ---: | ---: | ---: |
| **完成请求数 / 客户端报错率** | 预热熔断中止 | **`958`** / `0.00%` | `944` / `0.00%` | `938` / `0.00%` | `-1.5%` |
| **总 Token 吞吐 / 输出吞吐 (tok/s)** | — | **`81,865.29`** / **`603.48`** | `80,026.51` / `581.78` | `79,375.53` / `569.59` | `-2.2%` / `-3.6%` |
| **单用户输出 / 端到端速率 (tok/s/user)** | — | `25.70` / **`18.73`** | `25.61` / `18.46` | **`26.18`** / `17.89` | `-0.4%` / `-1.4%` |
| **TTFT Avg (ms)** | — | **`3,695.38`** | `3,983.19` | `4,994.45` | **`+7.8%` (`+287.81 ms`)** |
| **TTFT Min / P50 / P75 (ms)** | — | `911` / **`3,473`** / **`4,334`** | `905` / `3,588` / `4,855` | **`825`** / `3,836` / `5,829` | P50 `+3.3%` / P75 `+12.0%` |
| **TTFT P90 / P95 / P99 / Max (ms)** | — | **`5,443`** / **`6,291`** / **`9,108`** / `20,180` | `6,445` / `7,671` / `10,909` / **`17,345`** | `9,753` / `12,946` / `19,657` / `25,832` | P99 **`+19.8%`** |
| **ITL Avg / P50 / P99 (ms)** | — | **`39.86`** / `40.07` / **`52.71`** | `40.21` / `40.15` / `62.92` | `40.77` / **`38.27`** / `86.03` | `+0.9%` / `+0.2%` / `+19.4%` |
| **E2EL Avg / P50 / P99 (ms)** | — | **`24,493`** / **`12,896`** / `196,393` | `24,638` / `13,213` / `197,160` | `25,330` / `14,484` / **`189,304`** | `+0.6%` / `+2.5%` / `+0.4%` |
| **`dispatch_to_p` Avg / P50 / P99** | 异常峰值 `7,801.8 ms` | **`3.2 / 1.5 / 44.2 ms`** | `524.7 / 378.1 / 3,336.9 ms` | `533.7 / 376.3 / 3,651.7 ms` | Avg **`+521.5 ms`** |
| **Render `Already borrowed` 计数（未去重/含预热疑点）** | 未开 | 未开 | `326 / 1,311` (**`24.9%`**) | `143 / 1,308` (`10.9%`) | 分母口径待按 `request_id` 核实 |
| **全流程 HBM / EXT / 综合（含预热）** | — | `14.45%` / `86.63%` / `88.56%` | `17.21%` / `86.46%` / `88.79%` | `16.64%` / `86.55%` / `88.79%` | HBM `+2.76 pp` / 综合 `+0.23 pp` |

---

### 表 5A：客户 A 环境 4 机实测（AgentX 256K，发压目标 900s，`c=32`）

> 客户 A 环境未归档原始 `manifest.json` / `aiperf.log` 及完整 Pod 落位快照；归档 `env.json` 中 Exp 2/3 均无 `LD_PRELOAD`；Exp 1 缓存仅有 P0/P1 控制台独立百分比，缺 token 权重故不强行合并全局均值。

| 核心指标 | [客户 A · Exp 1 直拉](./configs/field_4node_exp1_direct/) | [客户 A · Exp 2 Motor LB](./configs/field_4node_exp2_motor_lb/) | [客户 A · Exp 3 Motor KV](./configs/field_4node_exp3_motor_kva/) | Exp 2 vs Exp 1 | Exp 3 vs Exp 2 | Exp 3 vs Exp 1 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **完成请求数 / 客户端报错率** | `882` / `0.00%` | **`890`** / `0.00%` | `879` / `0.00%` | `+0.9%` | `-1.2%` | `-0.3%` |
| **总 Token 吞吐 (tok/s)** | `72,260.56` | **`73,050.22`** | `72,758.06` | `+1.1%` | `-0.4%` | `+0.7%` |
| **输出 Token 吞吐 (tok/s)** | **`497.92`** | `489.55` | `~491`（实时日志） | `-1.7%` | — | — |
| **TTFT Avg (ms)** | **`4,126.80`** | `4,593.73` | `5,017.50` | `+11.3%` | `+9.2%` | `+21.6%` |
| **TTFT Min / P50 (ms)** | **`887`** / **`3,752`** | `1,384` / `3,949` | `1,326` / `4,364` | `+56.0%` / `+5.3%` | `-4.2%` / `+10.5%` | `+49.5%` / `+16.3%` |
| **TTFT P75 / P90 / P95 (ms)** | — / **`5,946`** / — | — / `6,635` / — | `5,587` / `7,156` / `9,187` | P90 `+11.6%` | P90 `+7.9%` | P90 **`+20.3%`**（展示整数复算） |
| **TTFT P99 / Max (ms)** | **`11,480`** / **`16,623`** | `19,465` / `19,578` | `21,645` / `21,849` | `+69.6%` / `+17.8%` | `+11.2%` / `+11.6%` | `+88.5%` / `+31.4%` |
| **TTST Avg / P50 (ms)** | `69.14` / `74.85` | `63.46` / `66.58` | **`60.40`** / **`59.19`** | `-8.2%` / `-11.0%` | `-4.8%` / `-11.1%` | `-12.6%` / `-20.9%` |
| **ITL Avg / P50 / P90 / P99 (ms)** | `48.51` / `48.32` / `56.49` / `64.97` | `48.12` / `46.66` / `54.79` / `82.93` | **`45.59`** / **`45.33`** / **`53.45`** / **`63.03`** | Avg `-0.8%` / P99 `+27.6%` | Avg `-5.3%` / P99 `-24.0%` | Avg `-6.0%` / P99 `-3.0%` |
| **E2EL Avg / P50 / P99 (ms)** | `27,562` / `15,083` / `211,847` | **`26,818`** / **`14,935`** / **`201,038`** | `26,981` / `15,180` / `208,994` | `-2.7%` / `-1.0%` / `-5.1%` | `+0.6%` / `+1.6%` / `+4.0%` | `-2.1%` / `+0.6%` / `-1.3%` |
| **Prefill 本地 HBM 命中率** | P0 `13.9%` / P1 `13.2%`（缺权重） | `14.44%` (`15.86M / 109.83M`) | `20.65%` (`22.52M / 109.03M`; P0 `17.4%` / P1 `24.0%`) | — | `+6.21 pp` (`+43.0%`) | — |
| **Prefill MemCache 条件命中率** | P0 `86.2%` / P1 `86.7%`（缺权重） | `86.72%` (`81.49M / 93.97M`) | `85.76%` (`74.20M / 86.52M`; P0 `86.1%` / P1 `85.4%`) | — | `-0.96 pp` | — |
| **二级缓存综合覆盖率** | P0 独立 `88.12%` / P1 独立 `88.46%` | `88.64%` | `88.70%` | — | `+0.06 pp` | — |

#### 脱敏现场沟通技术摘录（P0-16：公开仓库已撤下微信原图，仅保留可复核技术事实）

> - **摘录 A（12-22 客户 A 环境控制台命中率实测）**：
>   - 实验一：`P0 Prefix cache hit rate: 13.9%, External prefix cache hit rate: 86.2%`；`P1 Prefix cache hit rate: 13.2%, External prefix cache hit rate: 86.7%`。
>   - 实验三（MemCache + KV 亲和）：`P0 Prefix cache hit rate: 17.4%, External prefix cache hit rate: 86.1%`；`P1 Prefix cache hit rate: 24.0%, External prefix cache hit rate: 85.4%`。
> - **摘录 B（存储拓扑确认）**：客户 A 环境 4 台机器**无共享盘、各自独立本地盘**，若通过 `/root/.cache/libjemalloc.so.2` 启用 `LD_PRELOAD`，需分别拷贝至全部 4 台宿主机。
> - **摘录 C（KV 亲和静态参数讨论共识）**：双方均观察到当前静态亲和参数对集群规模、硬件算力与业务波峰波谷敏感，缺乏自适应机制时在不同负载下易出现优化反变劣化。

---

### 表 5B：附 · 客户 A 环境早期 1 小时业务 Trace（`12,696` 请求，AISBench）—— 严格拆分三类口径（P0-13）

> ⚠️ **严禁与表 3/4/5A（AgentX 256K）跨数据集直比**：以下历史回放平均输入仅 `6,778` tokens（总输入约 `86.06M`），且历史 `/metrics` 的 EXT 总查询量约 `155M` 已明显超过总输入量（含 P+D 聚合或其他计数范围），同时 12-17 两组 `/metrics` HBM 均低于 P0/P1 控制台日志最小值，说明两者来自不同时间窗口或不同 DP 集合，必须严格分栏展示：

| 历史实验组（1h 业务 Trace） | 客户端性能：吞吐 / TTFT Avg / P50 / P90 / P99 / TPOT / E2EL Avg | Prefill 控制台日志（节点口径） | Prometheus `/metrics`（含不同聚合口径，不可与日志直比） |
| :--- | :--- | :--- | :--- |
| **原生直拉 + Standalone** | `24,334.8 tok/s` · TTFT `2,904 / 2,560 / 4,160 / 9,218 ms` · TPOT `25.7 ms` · E2EL `14,194 ms` | HBM `26.5%` · EXT `37.2%` | 未归档 |
| **Motor 早期 · LB（12-17）** | `24,219.9 tok/s` · TTFT `4,757 / 2,763 / 5,303 / 71,271 ms` · TPOT `29.3 ms` · E2EL `17,235 ms` | P0 HBM `26.8%` / P1 `24.0%` · EXT `37.1%` | 脚本 HBM `19.42%` · P+D 聚合 EXT `73.44%` |
| **Motor 早期 · KV（12-17）** | `24,262.1 tok/s` · TTFT `4,731 / 2,763 / 5,163 / 70,314 ms` · TPOT `28.2 ms` · E2EL `16,796 ms` | P0 HBM `29.6%` / P1 `31.0%` · P0 EXT `31.9%` / P1 `36.4%` | 脚本 HBM **`25.65%`** · P+D 聚合 EXT `72.94%` |
| **12-21 对照 · LB vs KV** | LB TTFT Avg `5,500 ms` vs KV **`5,300 ms` (`-3.6%`)** | LB：P0 `24.6%/36.0%`, P1 `25.0%/38.0%`<br>KV：P0 `35.2%/27.4%`, P1 `39.3%/29.5%` | 未归档 |

---

## 四、跨环境相对变化总览（表 6 / 7：附直拉脚本 `--profiler-config` 差异声明）

### 表 6：两套环境原生直拉基线的总体差异（P1-02：非纯硬件/驱动差）

> ⚠️ **未排除变量声明**：逐行比对归档直拉脚本发现，**客户 A 环境 Prefill/Decode 模板额外配置了 `--profiler-config`（torch profiler）**，而我方直拉脚本已剔除该参数（虽未证实采样被实际触发，但已否定“参数完全一致”）。此外，两套环境还存在芯片（910B3 vs 910B4）、驱动（26.1.1 vs 25.5.2）、CPU/NUMA、RoCE、Proxy 实际宿主机（我方原始 Proxy 日志监听 `<P0_DATA_IP>:18020`，需核对宿主机映射）、直拉镜像 digest、以及模板模型路径后缀差异等多项未控因素，因此下表仅记录**两套直拉基线的总体差异**，不归因为纯硬件/驱动差。

| 指标 | 我方直拉 Exp 1 | 客户 A 直拉 Exp 1 | 总体差异（客户 A vs 我方） |
| :--- | ---: | ---: | ---: |
| **完成请求数 / 总吞吐 / 输出吞吐** | `908` / `74,764` / `508.7` | `882` / `72,261` / `497.9` | `-2.9%` / `-3.3%` / `-2.1%` |
| **TTFT Avg / P50 / P90 / P99 (ms)** | `3,690` / `3,174` / `6,158` / `12,852` | `4,127` / `3,752` / `5,946` / `11,480` | Avg `+11.8%` / P50 `+18.2%` / P99 `-10.7%` |
| **ITL Avg / P50 / P99 (ms)** | `46.14` / `46.16` / `72.06` | `48.51` / `48.32` / `64.97` | Avg `+5.1%` / P99 `-9.8%` |
| **E2EL Avg / P50 / P99 (ms)** | `25,962` / `14,136` / `206,182` | `27,562` / `15,083` / `211,847` | Avg `+6.2%` |

### 表 7：跨环境相对各自直拉基线的变化率汇总（避免绝对值跨卡误读）

| 实验组 | 相对各自直拉的总吞吐变化 | 相对各自直拉的 TTFT Avg 变化 | 相对各自直拉的 TTFT P99 变化 | 相对各自直拉的 ITL P99 变化 | 备注（混杂因素） |
| :--- | ---: | ---: | ---: | ---: | :--- |
| **我方 5 机 · Exp 2 (LB)** | `+10.9%` | `+4.1%` | `+16.8%` | `-7.3%` | 派生镜像、独立第 5 机、有 `jemalloc` |
| **我方 5 机 · Exp 3 (KV+Rust)** | `+11.2%` | `-3.5%` | **`+24.7%`** | `-13.1%` | 同上 + Rust Render + 11 配置差 |
| **我方 4 机 · Group C (LB, 控面 Decode)** | `+9.5%` | **`+0.2%`**（复算 `+0.155%`） | `-29.1%` | `-26.9%` | 官方 `3.2.0`、无 `jemalloc`、`4K=1` |
| **我方 4 机 · Group B (KV+PyRender)** | `+7.0%` | `+8.0%` | `-15.1%` | `-12.7%` | 同上 + 17 配置差 |
| **客户 A 4 机 · Exp 2 (LB, 无 selector)** | `+1.1%` | `+11.3%` | `+69.6%` | `+27.6%` | 无 selector 混布 + 归档无 `jemalloc` |
| **客户 A 4 机 · Exp 3 (KV, 无 selector)** | `+0.7%` | `+21.6%` | `+88.5%` | `-3.0%` | 同上 + `lw=0.3` + 未显式开 Render |

---

## 五、正在补跑的 4 机严格单变量实验（Run 1 / 2 / 3）设计与验收表（表 8 / 9）

> 针对此前缺失的两个核心单变量证明（**① 4 机控制面放 Prefill vs 放 Decode 的纯差值**、**② 引擎启用 `libjemalloc.so.2` 的纯差值**），我方正在同一套 4 台空载 `910B3`（独立第 5 机压测、统一 `deployer_320` `multi_deployment`、统一官方 `3.2.0` 不可变 `imageID = sha256:b77ce11d...`、统一冷启动清页缓存与预热流程）上执行三组严格单变量补测。

### 表 8：Run 1 / 2 / 3 严格单变量控制矩阵（仅允许两组局部因果对比）

| 控制项 | Run 1 (`sv1_ctrl_on_prefill`) | Run 2 (`sv2_ctrl_on_decode`) | Run 3 (`sv3_ctrl_on_decode_jemalloc`) |
| :--- | :---: | :---: | :---: |
| **物理算力机（P 固定 2 台 / D 固定 2 台）** | 固定同 4 台 `910B3` | 固定同 4 台 `910B3` | 固定同 4 台 `910B3` |
| **镜像 `imageID` / Deployer / 模式 / `dshm_size`** | `sha256:b77ce11d...` / `deployer_320` / `multi_deployment` / `512Gi` | 100% 相同 | 100% 相同 |
| **Prefill / Decode 调度 / Render / KV 事件** | `load_balance` / 关闭 / 关闭 | 100% 相同 | 100% 相同 |
| **可移动的 3 个控制面 selector**（`controller / coordinator / kv_pool`） | **Prefill 节点**（`controller+coordinator` 落 P1，`kv_pool` 落 P0） | **Decode 节点**（`controller+coordinator` 落 D1，`kv_pool` 落 D0） | **Decode 节点**（与 Run 2 相同） |
| **引擎 `LD_PRELOAD`（P+D 联合启用）** | 关闭（已逐 PID 实测 `jemalloc=0`） | 关闭（逐 PID 核验 `jemalloc=0`） | **开启 `/root/.cache/libjemalloc.so.2`**（逐 PID 核验） |
| **`MF_HYBM_ENABLE_4K_PAGE` / `dram.size` / 压测机** | `1` / `12GB` / 独立第 5 机 | 100% 相同 | 100% 相同 |

> **因果解读边界**：
> - `Run 2 − Run 1`：仅回答 **LB、无 Render、无 `jemalloc` 条件下**，3 个控制面 Pod 整体从 Prefill 迁往 Decode 的纯影响（不可直接外推至开 KV 亲和+Render 场景，后续如需验证交互效应将补跑 `Run 4/5`）；
> - `Run 3 − Run 2`：仅回答 **LB、控面放 Decode 条件下**，P+D 联合启用 `libjemalloc.so.2` 的纯影响；
> - 另已增加每 30 秒后台时间序列采样（记录 `T0/T1/T2/T3` 缓存增量与双 Prefill `Running/Waiting` 队列），单轮完成后视窗口补独立重复以评估波动。

### 表 9：Run 1 / 2 / 3 实测验收回填表（Run 1 进行中，完成后回填）

| 验收指标 | Run 1 (`sv1_ctrl_on_prefill`) | Run 2 (`sv2_ctrl_on_decode`) | Run 3 (`sv3_ctrl_on_decode_jemalloc`) |
| :--- | :---: | :---: | :---: |
| **全容器不可变 `imageID` 一致性** | ✅ `sha256:b77ce11d...`（7/7 一致） | 待测 | 待测 |
| **全量引擎 Worker `jemalloc` `/proc/$pid/maps`** | ✅ `0 / (14+14+11+11)`（待再核） | 待测 | 待测 |
| **`benchmark_valid` / 配置 Diff 校验** | 待回填（Diff 已验仅 3 selector） | 待测 | 待测 |
| **正式完成 / 取消 / 报错 / 实际 profiling 时长** | 🔄 运行中 | 待测 | 待测 |
| **输入 / 输出 Token & 总吞吐 / 输出吞吐** | 🔄 运行中 | 待测 | 待测 |
| **TTFT Avg / P50 / P95 / P99 (ms)** | 🔄 运行中 | 待测 | 待测 |
| **ITL Avg / P50 / P99 & TTST P99 (ms)** | 🔄 运行中 | 待测 | 待测 |
| **正式窗口（`T1→T2`，剔除预热）HBM / EXT** | 🔄 30s 采样中 | 待测 | 待测 |
| **`dispatch_to_p` Avg / P99 & 双 DP 队列均衡度** | 🔄 30s 采样中 | 待测 | 待测 |

---

## 六、机制观察与未消融边界：Group B vs MultiDep、Render 兼容性、残差分解与竞争假说（表 10 / 11 / 12）

### 表 10：Group B vs MultiDep 完整 31 项配置差异（P0-08：不得归功于 `jemalloc`）

| 差异类别 | 变化叶子项数 | 关键差异明细（Group B → MultiDep） |
| :--- | :-: | :--- |
| **`user_config.json`** | **20 项** | `deploy_mode` (`rbg → multi_deployment`)、`rbg_config` 7 项移除、`dshm_size` (`∅ → 512Gi`)、Render 从 `backend=python + endpoint` 改为 `launch_args`（新增 `renderer_num_workers=4`、`hf_overrides.quantization_config=null` 等 8 项） |
| **`env.json`** | **11 项** | P+D 同时变更：`LD_PRELOAD`、`MF_HYBM_ENABLE_4K_PAGE` (`1 → ∅`)、`VLLM_EXECUTE_MODEL_TIMEOUT_SECONDS` (`∅ → 30000`)、`HCCL_EXEC_TIMEOUT` (`∅ → 204`)；Prefill 新增 `TASK_QUEUE_ENABLE=1`；**Decode 新增 `OMP_PROC_BIND="false"`、`OMP_NUM_THREADS=10`** |
| **压测机与拓扑** | 1 项 | 独立压测机 → Decode 机同机压测 |

> **结论**：`OMP_NUM_THREADS=10`、`OMP_PROC_BIND=false` 本身即可直接影响 Decode CPU 调度与 ITL，因此 MultiDep 相比 Group B 的 `ITL P50` 下降（`40.15 → 38.27 ms`）**不能归因于 `jemalloc`**，需以表 9 的单变量 `Run 3 − Run 2` 为准。

### 表 11：兼容性故障 vs 稳态运行记录拆分（P0-10 / P2-02：不把故障与性能混排名）

| 观察场景 | 事件类型 | 关键事实（严禁过度外推） |
| :--- | :---: | :--- |
| **官方 `3.2.0` + 新版 RBG 省略 `backend`（默认 Rust Render）** | **兼容性故障** | `vllm-rs` 将缺省采样字段序列化为 `null`，发往 `vllm 0.30.0` 100% 返 `HTTP 400`。 |
| **三份字节完全一致的 `user_config.json`（SHA-256 `b32dd6f3...`）出现三种截然不同结果** | **运行时环境敏感性证据** | 客户 A Exp 3（879 请求客户端 0 报错稳跑）、我方 Group A（预热熔断重启，异常峰值 `dispatch_to_p=7,801.8 ms`）、我方五机 Exp 3（含 Rust Render 日志，TTFT Avg `3,561 ms`）使用**字节完全相同的 `user_config.json`**。且五机 Exp 3 Coordinator 日志第 6 行显示因 Decode 开启 `recompute_scheduler` 已自动关闭 `PD hybrid fallback`。因此**撤回“混布+关 Render 必崩”表述**，仅记录 Group A 出现过一次预热熔断与重启，具体触发边界与保护逻辑差异尚未隔离。 |

### 表 12：TTFT 差值与 `dispatch_to_p` 残差客观分解（P0-09 / P1-03 / P1-05）

| 对比组 | 观察到的 $\Delta\text{TTFT}$ | 观察到的 $\Delta\text{Dispatch}$ | 未解释剩余项 ($\Delta\text{TTFT} - \Delta\text{Dispatch}$) | 说明（严禁循环归因） |
| :--- | ---: | ---: | ---: | :--- |
| **四机 Group B − Group C** | **`+287.81 ms`** | **`+521.50 ms`** | **`−233.69 ms`** | 剩余项混杂分词位置变化、Prefill 排队/计算、缓存读取、PD 传输、Decode 首步与请求样本差异，且两项计时尚未逐 `request_id` 对齐。 |
| **五机 Exp 3 − Exp 2** | **`−281.06 ms`** | 缺同口径完整 `dispatch` 基线 | **暂不可分解** | 此前引用的 `~67 ms` 缺少计时起止点、样本数与原始日志统计，不直接与完整 dispatch 相减。 |

- **缓存层级变化（P1-03 精确措辞）**：五机 Exp 2 → Exp 3（全流程含预热），HBM 命中 Token 由 `18.559M` 增至 `28.651M`（`+10.092M`），**EXT 查询 Token 减少 `10.1%`（精确 `-10.05%`，`99.299M → 89.316M`），EXT 命中 Token 减少 `10.64%`（`86.040M → 76.888M`）**，两级均未命中 Token 减少 `6.26%`（`13.258M → 12.428M`）。因存在本机 DRAM 命中、块对齐与预取等因素，**查询 Token 减少不等价于跨机 RDMA 传输字节等比例下降**。
- **尚未排除的 5 项竞争解释（P1-05）**：除 Render 耗时外，仍需后续排查 ① ZMQ 事件与 `kv-conductor` 索引不一致（已在五机 Exp 3 观测到 `parent block not found`）；② 非 100% 请求命中亲和路由（尾段样本 `17/26`）；③ 仅 2 个 Prefill DP 下的瞬时排队热点倾斜；④ `token-only` 执行路径改变；⑤ 闭环 Agent 压测下两轮实际请求组合不同（`76.54M` vs `76.77M`）。

---

## 七、客户 A 环境其他支撑接手后「MemCache 初始化失败」日志复盘与多假设故障树

> 对应纯观察还原目录：[`configs/field_other_support_decode_oom_50gb/`](./configs/field_other_support_decode_oom_50gb/)。**透明声明**：仓库未公开 2,162 行原始失败日志全文，第三方暂无法直接复核原始行号。

### 7.1 客观观察事实（与分析推断严格分离）
1. 故障发生在 **Decode Pod**（`kv_role=kv_consumer`, `DP=8, TP=2`, 单机 8 Worker），L582–L600 打印 Engram 注册了 `206 GiB` 主机内存；
2. L1081–L1090 显示 `protocol = device_rdma`、`dram.size = 50GB`（`best_effort = true`，单机 8 Worker 申请上限 `400 GiB`，但尚无证据证明 8 个 Worker 全部完成了 50 GiB 锁页分配），且 `ConfigStore (:50089)`、`smem_init`、`hybm_init`、`OpenDevice` 均通过；
3. L609（加载权重前快照）打印 `Checkpoint size: 727.68 GiB. Available RAM: 661.41 GiB`——**注**：`661.41 GiB` 仅是权重加载前的瞬时快照（不是进入 `AllocDramMem` 时的剩余内存），`727.68 GiB` 是磁盘权重体积（不是同时驻留的额外主机内存），且若 Engram `206 GiB` 已在 L609 前占用了物理页，再从 `661.41 GiB` 中扣减 `206 GiB` 会造成重复扣减；
4. 随后在 `08:25:01` 与 `08:25:04` 分两波有 4 个 Worker 退出（日志打印 `exit code: None`，0 条 ERROR/Segfault，现场反馈 core dump 为空）；日志另暴露 `ulimit -n = 1024`（L28–L34）与 `HCCL_INTRA_ROCE_ENABLE=(unset)`（L941–L943）。

### 7.2 纠正两处技术表述并建立 9 项多假设故障树（P0-14 / P1-07）
- **纠偏 1**：Python `multiprocessing` 中 `exit code: None` **不能证明 `SIGKILL`**（子进程退出状态尚未被回收时也返回 `None`；收到 `SIGKILL` 正常回收后应为 `-9`）。
- **纠偏 2**：**没有 core 文件不能排除 `SIGSEGV / SIGABRT`**，还必须核查 `RLIMIT_CORE`、`core_pattern`、目录权限与转储服务。

| 优先级 | 候选假设 | 决定性验证证据（缺一不可） |
| :-: | :--- | :--- |
| **高** | **① cgroup OOM**（容器限额触发杀进程） | 故障容器对应 `cgroup`（及父 Pod cgroup）的 `memory.events` 中 `oom_kill` 增量 + 时间戳对齐 |
| **高** | **② 宿主机全局 OOM** | 宿主机 `dmesg -T` 中与 `08:25:01 / 08:25:04` 及故障宿主机 PID 对齐的 `Killed process` |
| **高** | **③ 首个 Worker 失败引发父进程级联清理** | 父进程（`EngineCore` / `multiproc_executor`）退出处理日志与 `waitpid` 真实返回码 |
| **中高** | **④ 驱动锁页或内存注册上限失败** | 昇腾驱动日志（plog）、`/proc/$PID/limits` (`Max locked memory`)、注册返回码 |
| **中高** | **⑤ NUMA 局部内存不足 / 高阶页分配失败** | 分 NUMA 节点的 `/proc/buddyinfo`、`memory.numa_stat`、内核页分配失败日志 |
| **中** | **⑥ 文件描述符耗尽**（日志观察 `nofile=1024`） | 进程 `/proc/$PID/fd` 峰值、日志或系统调用 `EMFILE / ENFILE` |
| **中** | **⑦ K8s 探针 / 驱逐 / 运行时终止** | `kubectl describe pod` Events、`kubelet` 与 `containerd` 日志 |
| **中** | **⑧ 原生库崩溃但 core 未落盘** | 检查 `ulimit -c`、`/proc/sys/kernel/core_pattern` 与内核 `segfault` 记录 |
| **中** | **⑨ `os._exit` / `abort` / 外部显式信号** | 父进程状态与信号追踪 |

### 7.3 严格拆分「根因单变量定位」与「紧急恢复」（P0-15）

**路径 A（单变量根因定位——先不混改多个参数）**：
1. 在故障宿主机使用目标容器进程宿主机 `$PID`，在启动前与分配窗口采集决定性证据：
```bash
# 基础进程限额、锁页与 core 配置
cat /proc/$PID/cgroup && cat /proc/$PID/limits
grep -E 'VmRSS|VmLck|VmPin|Mems_allowed_list' /proc/$PID/status
ls /proc/$PID/fd | wc -l && getconf PAGESIZE
cat /proc/buddyinfo && cat /proc/sys/kernel/core_pattern

# cgroup v2 内存事件（含父级 Pod cgroup，启动前后各采一次）
CG=$(awk -F: '$1=="0"{print $3}' /proc/$PID/cgroup)
for f in memory.current memory.max memory.high memory.peak memory.events memory.events.local memory.stat memory.numa_stat; do
  [ -r "/sys/fs/cgroup${CG}/${f}" ] && echo "=== $f ===" && cat "/sys/fs/cgroup${CG}/${f}"
done
dmesg -T | grep -iE 'oom|killed process|segfault|page allocation failure' | tail -n 30
```
2. **第一步仅修改 `ock.mmc.local_service.dram.size = 12GB`**（其余 `nofile`、`HCCL`、`drop_caches` 均先不动），观察是否直接通过 `AllocDramMem`。

**路径 B（仅在以拉起服务为首要目标时的紧急恢复组合）**：
- 同步将 `dram.size` 降至 `12GB`、将容器 `ulimit -n` 提至 `65536`、补设 `HCCL_INTRA_ROCE_ENABLE=1`；注意 `drop_caches` 仅作临时实验排查手段（Linux 内核文档不建议日常生产使用，且不保证恢复特定数量连续大页）。

---

## 八、我方在 4 机 `3.2.0` 中遇到的工程问题与当前边界（表 14）

| # | 工程问题 | 观察到的原因 | 处理方式与边界说明 |
| :-: | :--- | :--- | :--- |
| **1** | 切换 `deployer_320` 后 MemCache 0 容量或协议失配 | 镜像默认模板为 `device_sdma` + `0GB`，`common.sh` 不为 A2 自动改写 | 修改当前 `deployer` 下的 `mmc-local-inprocess.conf` 为 `device_rdma`、`12GB`、`error`（注：`12GB` 仅是对齐直拉容量的参考值，**未经容量扫描，不宣称最优**） |
| **2** | 权重 Page Cache 碎片化导致 `halMemAlloc` 失败 | 反汇编 `libmf_hybm_core.so` 发现 `MF_HYBM_ENABLE_4K_PAGE` 默认 `0` | 可配 `MF_HYBM_ENABLE_4K_PAGE=1` 兜底，或在隔离实验环境统一重启/清缓存（删除未经验证的 `order9 >= 60,000` 阈值宣称） |
| **3** | InProcess 8 倍乘数误填大 `dram.size` | Standalone 每机 1 进程 vs InProcess 每机 8 Worker | 配置容量时区分「单 Worker 申请值 / 注册总量 / 已用值 / 锁页驻留值」，避免照搬 Standalone 数值（删除未经容量扫描的 `32~48GB 甜点` 宣称） |
| **4** | `deployer_320` 报不支持 `rbg` | `3.2.0` 镜像内原版 `deployer` 仅支持 `multi_deployment / infer_service_set / single_container` | 原版 `deployer` 使用 `multi_deployment`；新版 RBG Deployer 下带异构 `node_selector` 设 `gang_scheduling: false` |
| **5** | `vllm-render` 报 `Unknown quantization method: ascend` | `multi_deployment` 纯 CPU Render 容器读 w8a8 配置触发量化校验 | 在 `render_config.launch_args` 显式加 `"hf_overrides": {"quantization_config": null}` |
| **6** | `3.2.0` + 新版 RBG 省略 `backend` 100% 返 `HTTP 400` | `3.2.0` `vllm-rs` 将缺省采样字段序列化为 `null` | `3.2.0` RBG 下显式写 `"backend": "python"` |
| **7** | `VLLM_USE_V2_MODEL_RUNNER=1` 与 `enable_dsa_cp` 冲突 | Model Runner V2 校验明确不支持 DSA-CP | 使用 `enable_dsa_cp: true` 时保持 `VLLM_USE_V2_MODEL_RUNNER=0` |
| **8** | 公开采集脚本存在证据完整性隐患（P1-09） | `run_exp_and_collect.sh` 含 `--unsafe-override` 与多处 `|| true`；旧 `metrics_t1.json` 两个 endpoint 均脱敏为同名 `<POD_IP>` 键导致 JSON 键冲突 | 后续采集脚本须固定映射 `<P0_IP>` / `<P1_IP>`，区分压测成功 / 评测有效 / 证据完整三项状态，禁止 `max(queries, 1)` 掩盖零分母 |

---

## 九、分档落地建议（严格区分已测候选、待验证候选与升级验证路线）

> 遵守红队 P0-11 约束：**不把未经实测的组合推荐为最优，不把 `master` 单次观察泛化到全部 `>= 3.3.0` 版本**。

| 档位 | 适用定位 | 方案内容 | 当前验证状态 |
| :--- | :--- | :--- | :--- |
| **档位 1 · 已测候选方案** | 官方 `3.2.0` 镜像当前稳态基线 | **[Group C 原配置](./configs/lab_4node_320_groupC_isolated_exp2/)**：`load_balance`（关闭 KV 亲和与 Render）、5 个 selector（3 个控制面放 Decode）、`MF_HYBM_ENABLE_4K_PAGE=1`、`dram.size=12GB`（不含 `jemalloc`） | 已完成 1 轮 900s 实测（本轮指标优于 Group B），待补重复轮次与框架合规校验 |
| **档位 2 · 待验证候选方案** | 验证控制面落位与 `jemalloc` 独立增益 | **正在补跑的 Run 1 / Run 2 / Run 3**（官方 `3.2.0` `multi_deployment` + 3 控制面 selector 迁移 + P/D `libjemalloc.so.2`） | 🔄 正在同 4 台 `910B3` 执行，完成后以实测数据决定是否升级为推荐方案 |
| **档位 3 · 升级验证路线** | 评估 KV 亲和 + Rust Render 净收益 | 锁定包含目标 Rust Render 修复的**指定发布镜像 digest**，在同机执行 `LB` vs `KV+Rust` 的同口径 A/B（分离 `T0/T1/T2/T3` 缓存窗口、关注 TTFT P99 变化与多轮重复）后再决策是否上线 | 待指定镜像发布并完成同机 A/B 实测 |
| **客户 A 环境 Decode 故障排查** | 定位并恢复 `dram.size=50GB` 启动退出 | 先按第 7.3 节路径 A 采齐 `cgroup v2 memory.events` / `dmesg` 并单变量降 `dram.size=12GB` 定位根因；若需紧急拉起则走路径 B | 待客户宿主机执行采集命令 |

### 附录：数据集与压测参数（已标注验证缺口）
- **数据集**：`semianalysisai/cc-traces-weka-062126-256k`（目标 Revision `8fecd2fc56694469f758f0afbbb6335ad3043740`，原始 `traces.jsonl` `568,864,747 bytes`，预期 SHA-256 `e39cd2ff3eba21d4a3664be51da743ac3d2149a1933898cafc7bfeac8147eeef`，拆分为 `393` 个 JSON 文件；注：历史五机 `manifest.json` 未自动记录该哈希校验链，后续跑测须随单次 run 落盘原始文件与 393 拆分文件哈希清单）。
- **工具链**：`AISBench/benchmark`（`ais_bench_benchmark==3.1.0`, `--mode agentx_raw`）+ `agentx-harness==1.0.13`（`aiperf==1.0.13`），目标并发 `c=32`，发压目标时长 `900.0s`（注意记录实际 profiling 时长、取消请求数与 `benchmark_valid` 状态）。
