# Nex API

Nex API 是一个面向 API 发布与调用的管理平台。Go 后端负责账户、API 网关、用量与订阅计费等服务，React 前端提供公开站点和管理控制台。

## 核心特性

- API 市场、接口文档和统一的 API Token 调用入口
- 用户、权限、登录会话和 OAuth 登录管理
- API 调用用量统计、积分余额与流水、订阅套餐和兑换码
- 支付订单、支付回调及后台管理能力
- 管理控制台，支持接口、用户、订单、系统设置和定时任务维护

## 技术栈与目录结构

- 后端：Go 1.26、Chi、Ent、SQLite、Redis
- 前端：React 19、TypeScript、Vite、Ant Design、Tailwind CSS

```text
cmd/server/       HTTP 服务入口
cmd/script-worker/脚本转换 worker 入口
internal/         后端业务、路由、中间件和基础设施
ent/              Ent 数据模型与生成代码
migrations/       数据库迁移文件
tools/            备份、迁移等运维工具
openapi/          OpenAPI 规范
frontend/         React + Vite 前端
docs/             后端架构和支付集成等专题文档
```

## 快速开始

### 前置环境

- Go 1.26 或更高版本
- Node.js 22.6 或更高版本
- npm
- Redis（开发环境可启动服务后再使用需要 Redis 的功能）

### 安装与配置

```bash
make doctor
cp .env.example .env
npm --prefix frontend ci
```

后端从启动目录的 `.env` 读取配置，进程环境变量优先，也可以通过 `-config /path/to/config.yaml` 指定 YAML 配置文件。请至少为生产环境设置 `SESSION_SECRET`，并根据实际部署修改 `APP_URL`、`SERVER_CORS_ORIGINS`、`DATABASE_URL` 和 Redis 配置。支付、OAuth、支付回调地址和充值定价由管理员在系统设置中维护并保存到数据库，不要将密钥放入前端 `VITE_` 变量。完整变量模板见 [.env.example](.env.example)，前端公开变量见 [frontend/.env.example](frontend/.env.example)。

### 启动开发服务

在项目根目录启动后端：

```bash
go run ./cmd/server
```

另开终端启动前端：

```bash
npm --prefix frontend run dev
```

默认地址：

- 前端：http://localhost:3000
- 后端：http://localhost:8080
- Vite 开发服务器会把 `/api/` 请求代理到后端

后端默认使用 `data/dev.db`，并在启动时自动执行数据库迁移（`DB_AUTO_MIGRATE=true`）。请在已有生产数据库升级前先备份并停止其他写入实例。

## 构建与部署

构建当前平台的后端和前端：

```bash
make build-current
```

构建默认支持的多平台产物：

```bash
make build
```

后端二进制输出到 `bin/<os>_<arch>/server` 和 `bin/<os>_<arch>/script-worker`，前端静态文件输出到 `frontend/dist/`。也可以只构建 Linux amd64：

```bash
make build-linux-amd64
```

仓库没有 Dockerfile 或 Compose 配置。部署时运行对应平台的 `server`，提供 `.env`、YAML 配置或进程环境变量，并将 `frontend/dist/` 交给现有静态文件服务器。生产环境需要配置可持久化的数据库、上传目录和 Redis，并将前端公开地址加入 `SERVER_CORS_ORIGINS`。

定时任务由 `CRON_ENABLED` 控制。支付过期检查和网关预扣恢复在关闭定时任务时仍会运行，其他定时任务需启用该开关。

## 测试与代码生成

```bash
make test
make generate
```

`make test` 运行 Go 测试、前端类型检查和前端单元测试。`make generate` 根据后端注释生成 OpenAPI 文件及前端 TypeScript 类型。

## 相关文档

- [后端架构](docs/backend-architecture.md)
- [易支付 V2 集成](docs/epay-integration.md)
- [OpenAPI 规范](openapi/openapi.yaml)

## License

MIT
