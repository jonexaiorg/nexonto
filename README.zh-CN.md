<p align="center">
  <img src="apps/web/public/assets/Jonex-logo.svg" alt="NEXONTO" width="420" />
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

# NEXONTO

NEXONTO 是一个轻量级可视化本体建模工具。Web 端使用 React、React Flow 和 Vite，API 使用 Fastify；领域、本体模型、画布布局、修订版本和有限历史备份统一保存在 SQLite 单文件数据库中。

当前版本支持领域管理、严格的 Ontology Schema v1 YAML 导入与导出、实体/属性/关系/规则建模、Undo/Redo、自动布局、显式保存、中英文界面，以及可选的 AI 辅助候选生成与人工审阅。


<p align="center">
  <img src="apps\web\public\assets\ScreenShot_1.png" alt="NEXONTO" width="100%" />
</p>


## 快速开始

### 1. 环境要求

- Windows、Linux 或 macOS
- Node.js 24 或更高版本
- Node.js 安装附带的 npm

确认版本：

```powershell
node --version
npm --version
```

### 2. 安装依赖

在仓库根目录运行。仓库已提交 `package-lock.json`，推荐使用 `npm ci` 进行可复现安装：

```powershell
npm ci
```

只有在需要更新依赖或锁文件时才使用 `npm install`。

### 3. 启动开发环境

基础建模功能不依赖 AI 配置。打开两个终端，并确保当前目录都是仓库根目录。

终端 1——启动 Fastify API 和 SQLite 服务：

```powershell
npm run dev:server
```

终端 2——启动 Vite Web 应用：

```powershell
npm run dev:web
```

打开：

- Web 应用：<http://127.0.0.1:5173>
- API 健康检查：<http://127.0.0.1:3000/api/health>

也可以在 PowerShell 中检查 API：

```powershell
(Invoke-RestMethod "http://127.0.0.1:3000/api/health").status
```

预期输出为 `ok`。开发模式下 Vite 会把 `/api` 代理到 `http://127.0.0.1:3000`。

### 4. 运行生产构建

先构建 Web 和 Server：

```powershell
npm run build
```

再启动编译后的服务：

```powershell
npm start
```

打开 <http://127.0.0.1:3000>。生产模式下 Fastify 同时提供 Web 构建产物和 API，因此不需要单独运行 Vite，也不需要部署独立数据库服务。

> `npm start` 不会构建应用。首次生产启动和代码更新后必须先运行 `npm run build`。

## 首次使用

1. 打开领域管理页。
2. 选择 **Create domain** 新建领域，或导入已有 NEXONTO Ontology Schema v1 YAML 文件。
3. 进入模型编辑器，添加实体、属性、关系和规则。
4. 手动调整画布或使用自动布局；需要持久化工作副本时选择 **Save**。
5. 选择 **Export YAML** 执行导出检查；解决阻断问题，或确认非阻断提示后下载文件。
6. 如已配置 AI，打开 **AI Assist**，确认上下文并生成候选，审阅后再选择要应用的项目。

界面默认使用英文，可从右上角语言控件切换为简体中文。

## 核心能力

- 创建、编辑、复制、删除、搜索和排序领域
- 建模实体、属性、有向关系和四类规则
- 属性类型：`string`、`number`、`integer`、`boolean`、`date`、`datetime` 和 `enum`
- 规则类型：`required_attribute`、`unique_attribute`、`value_range` 和 `relation_cardinality`
- React Flow 画布和 Dagre 自动布局
- 显式 Save、50 步 Undo/Redo 和 revision 冲突检测
- 严格 Ontology Schema v1 YAML 导入和检查后导出
- SQLite 持久化和每领域有限文档备份
- 英文和简体中文界面
- 可选 AI Assist：生成本体候选、人工选择，并原子应用到工作副本

## YAML 导入与导出

NEXONTO 支持的交换格式是 **Ontology Schema v1 YAML**（`.yaml` 或 `.yml`）。JSON 导入/导出目前不属于产品契约。

导入采用严格校验，包括：

- 最大输入大小为 1 MiB
- 每个顶层集合最多 2,000 项
- 拒绝未知字段、重复 YAML Key、重复名称、悬空引用和非法规则组合
- 主键属性必须同时为必填属性
- 枚举值和取值范围规则必须匹配兼容的属性类型
- 导入后重新生成内部 ID 和默认画布位置

可移植 YAML 包含 `version`、领域技术 ID、实体类型、关系类型、规则和消歧配置。它有意不包含领域显示名称和描述、内部 ID、revision、保存时间、画布位置和 viewport。导入后，领域显示名称最初使用领域技术 ID。

导出会先执行确定性检查。阻断级 `mustFix` 问题会阻止导出；非阻断 `confirm` 问题需要用户显式确认。

## AI Assist（可选）

AI Assist 默认关闭。没有 AI Provider 时，领域管理、编辑、保存和 YAML 导入/导出仍可正常使用。

NEXONTO 使用 OpenAI-compatible Chat Completions 接口。接口地址必须是完整 URL；模型 ID 以及响应格式、思考模式支持情况取决于具体 Provider。

### OpenAI-compatible Provider 示例

在启动 Server 的同一个 PowerShell 终端中设置环境变量：

```powershell
$env:AI_ENABLED = "true"
$env:AI_ENDPOINT = "<完整的 OpenAI-compatible chat-completions URL>"
$env:AI_MODEL = "<Provider 模型 ID>"
$env:AI_API_KEY = "<Provider API Key>"
$env:AI_RESPONSE_FORMAT = "json-object"
$env:AI_THINKING_MODE = "disabled"
$env:AI_MAX_OUTPUT_TOKENS = "4096"
$env:AI_TIMEOUT_MS = "180000"

npm run dev:server
```

使用腾讯云 TokenHub 时，请以账号控制台或[官方 TokenHub 语言模型文档](https://cloud.tencent.com/document/product/1823/130079)中的当前 Chat Completions 地址和模型 ID 为准。Provider 地址和模型 ID 可能变化，因此本文不将其固定写死。

不要把真实 API Key 提交到 Git。PowerShell 环境变量只对当前进程及其子进程生效；修改配置后需要重启 Server。

检查运行时状态：

```powershell
Invoke-RestMethod "http://127.0.0.1:3000/api/ai/status"
```

对于以上示例，请确认：

- `enabled` 为 `true`
- `configured` 为 `true`
- `providerModel` 与配置模型一致
- `limits.requestTimeoutMs` 为 `180000`

真实 Provider 请求可能产生费用。自动化测试使用 Stub Provider，不会访问 TokenHub 或其他外部模型服务。

### AI 数据与应用边界

- 生成前必须由用户确认领域显示名称和描述。
- 可附加一个非空纯文本 `.txt` 文件作为临时参考上下文。
- TXT 内容、Provider 原始响应和未应用候选不会写入 SQLite。
- 候选只有通过严格 Schema 校验后才会展示；Provider 返回非法结构时可执行一次结构修复请求。
- 应用所选项目是工作副本中的一次原子 `proposal.apply` 编辑。
- Apply 可以 Undo，且不会持久化模型；用户仍必须选择 **Save**。
- 上下文版本检查、请求取消、每会话限流、同会话同领域单飞和全局并发限制共同保护生成流程。
- `json-schema` 需要 Provider 支持严格结构化输出；Provider 仅支持 JSON 模式而不支持严格 JSON Schema 响应格式时，应使用 `json-object`。

## 配置

### Server 环境变量

所有变量均为可选项。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Server 监听地址 |
| `PORT` | `3000` | Server 监听端口 |
| `DATA_DIR` | `<仓库>/data` | SQLite 数据目录 |
| `WEB_DIST` | `<仓库>/apps/web/dist` | Web 构建产物目录 |
| `BACKUP_LIMIT` | `5` | 每个领域保留的历史文档数量 |
| `LOG_LEVEL` | `info` | Fastify 日志级别 |

PowerShell 示例：

```powershell
$env:PORT = "3100"
$env:DATA_DIR = "C:\nexonto-data"
$env:LOG_LEVEL = "info"
npm start
```

Server 默认只监听 localhost。只有在可信网络中才应监听所有网络接口：

```powershell
$env:HOST = "0.0.0.0"
npm start
```

当前版本没有账号和权限系统，请勿直接暴露到不可信公网。

### AI 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `AI_ENABLED` | `false` | 仅当值严格等于 `true` 时启用 AI |
| `AI_ENDPOINT` | 空 | OpenAI-compatible Chat Completions 完整地址 |
| `AI_MODEL` | 空 | Provider 模型 ID |
| `AI_API_KEY` | 空 | Provider API Key |
| `AI_RESPONSE_FORMAT` | `json-schema` | `json-schema` 或 `json-object` |
| `AI_THINKING_MODE` | `default` | `default`、`disabled` 或 `enabled`；非默认值会发送 Provider `thinking` 参数 |
| `AI_TIMEOUT_MS` | `60000` | 单次候选请求的 Server 总截止时间，单位为毫秒 |
| `AI_MAX_OUTPUT_TOKENS` | `4096` | 主生成和可选修复请求的输出 token 上限 |
| `AI_MAX_TXT_BYTES` | `1048576` | 临时 TXT 上下文最大大小 |
| `AI_MAX_OUTPUT_BYTES` | `2097152` | Provider 响应体最大大小 |
| `AI_MAX_ENTITIES` | `50` | 单次请求最大候选实体数 |
| `AI_MAX_ATTRIBUTES_PER_ENTITY` | `30` | 每个候选实体最大属性数 |
| `AI_MAX_RELATIONS` | `100` | 单次请求最大候选关系数 |
| `AI_MAX_CONSTRAINTS` | `100` | 单次请求最大候选规则数 |
| `AI_MAX_REQUESTS_PER_MINUTE` | `10` | 每会话每分钟最大生成请求数 |
| `AI_MAX_CONCURRENT_REQUESTS` | `4` | Server 全局最大并发生成请求数 |

除 `AI_ENABLED=true` 外，`AI_ENDPOINT`、`AI_MODEL` 和 `AI_API_KEY` 也必须全部非空，`/api/ai/status` 才会返回 `configured: true`。

TXT 和候选结构变量可以收紧请求限制。即使把它们调高，也不会突破 API 契约的硬上限：1 MiB TXT、50 个实体、每实体 30 个属性、100 个关系和 100 个规则。

## 数据存储与备份

默认数据库路径：

```text
data/nexonto.db
```

SQLite 还可能生成：

```text
data/nexonto.db-wal
data/nexonto.db-shm
```

本体文档、领域摘要、画布布局、revision 和有限备份保存在服务端 SQLite 中。浏览器存储仅包含语言和列表视图等非业务偏好；AI TXT 上下文和候选不会持久化。

进行简单备份时，先停止应用，再复制整个 `data` 目录：

```powershell
New-Item -ItemType Directory -Force -Path .\backup | Out-Null
Copy-Item -Recurse -Force .\data .\backup\data
```

恢复前应停止应用，并用备份替换 `data` 目录。应用仍在写入时不要只复制 `nexonto.db`，否则可能遗漏 WAL 中已提交的数据。

## 验证与测试

提交或发布前运行：

```powershell
npm run typecheck
npm test
npm run build
```

运行端到端测试：

```powershell
npm run test:e2e
```

E2E 配置会构建应用，并使用临时数据库和 Stub AI Provider 在 `127.0.0.1:3100` 启动隔离服务。它不需要 API Key，也不会访问真实模型。Playwright 项目使用本机已安装的 Microsoft Edge。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `npm ci` | 按 lockfile 可复现安装依赖 |
| `npm run dev:web` | 在 5173 端口启动 Vite 开发服务 |
| `npm run dev:server` | 在默认 3000 端口启动 Fastify 开发服务 |
| `npm run typecheck` | 检查所有提供 typecheck 脚本的 workspace |
| `npm test` | 单次运行 Vitest 测试 |
| `npm run test:e2e` | 使用 Microsoft Edge 运行 Playwright E2E |
| `npm run build` | 构建 Web 和 Server 生产产物 |
| `npm start` | 启动已构建的生产服务 |
| `npm audit` | 使用 npm 检查已安装依赖的安全公告 |

## 项目结构

```text
apps/
  web/                 React + Vite Web 应用
  server/              Fastify + SQLite Server
packages/
  domain/              共享领域模型、命令、检查器和 YAML 映射
  contracts/           API 请求和响应契约
e2e/                    Playwright 端到端测试
design/                 需求、设计、任务和原型参考
data/                   默认 SQLite 数据目录
```

## 常见问题

### `/api/*` 返回 `502 Bad Gateway`

Vite 正在运行，但无法连接 Fastify。请在另一个终端启动 Server：

```powershell
npm run dev:server
```

然后打开 <http://127.0.0.1:3000/api/health>。开发模式下两个进程都必须保持运行。

### 修改开发 API 端口后 Web 无法连接

Vite 开发代理固定指向 `127.0.0.1:3000`。如果修改开发 Server 的 `PORT`，还需要同步修改 `apps/web/vite.config.ts` 中的代理目标。

### AI 显示未启用或未配置

在启动 `npm run dev:server` 的同一个终端中设置全部 AI 变量，重启 Server 后检查：

```powershell
Invoke-RestMethod "http://127.0.0.1:3000/api/ai/status"
```

### AI 生成超时

对于速度较慢的推理模型，可以尝试：

```powershell
$env:AI_THINKING_MODE = "disabled"
$env:AI_MAX_OUTPUT_TOKENS = "4096"
$env:AI_TIMEOUT_MS = "180000"
```

修改后需要重启 Server。Web 会读取 Server 返回的超时，并额外保留 5 秒，而不是使用固定 65 秒提前取消。

### 生产页面无法打开

确认启动前已经完成构建：

```powershell
npm run build
npm start
```

并确认已经生成 `apps/web/dist/index.html`。

### `better-sqlite3` 无法加载

使用 Node.js 24 或更高版本，并在当前机器重新安装依赖：

```powershell
node --version
npm ci
```

不要从其他操作系统或不同 Node.js 主版本复制 `node_modules`。

## 当前范围

NEXONTO 当前支持领域管理、严格 YAML 导入/导出、实体/属性/关系/四类规则建模、Undo/Redo、自动布局、显式 Save、revision 冲突处理、中英文界面和可选 AI Assist。

当前不包含账号权限、实时协作、自动保存、移动端优先建模或多服务实例共享 SQLite。AI 候选始终需要人工审阅和应用，不会直接保存模型。

## 许可证

NEXONTO 使用 [Apache License 2.0](LICENSE) 授权。
