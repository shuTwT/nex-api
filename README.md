# Nex API

Nex API 是一个由 Go 后端和 Vite 前端组成的 API 管理平台。Go 服务提供认证、API 网关、支付、用量统计与管理 API；Vite 应用提供公开站点和管理控制台。

## 项目结构

```text
cmd/         Go 服务入口
ent/         Ent 数据模型
internal/    Go 应用代码
migrations/  数据库迁移
openapi/     OpenAPI 生成器与规范
frontend/    React + Vite 单页应用
```

项目根目录是 Go 模块目录；`internal` 采用五层目录（handler / infra / job / middleware / service），分层规则见 [docs/backend-architecture.md](docs/backend-architecture.md)。

## 本地开发

需要 Go 1.26+、Node.js 22+ 和 npm。

```bash
make doctor
cp .env.example .env
npm --prefix frontend ci
```

在一个终端启动后端。配置文件只是环境变量模板，启动前需要由 shell、进程管理器或容器导出：

```bash
go run ./cmd/server
```

在另一个终端启动前端：

```bash
npm --prefix frontend run dev
```

Vite 在 `http://localhost:3000` 运行，并将 `/api` 请求代理到 Go 后端的 `http://localhost:8080`。生产部署时使用 `VITE_API_BASE_URL` 指向公开 API 地址，并将该前端来源加入 `SERVER_CORS_ORIGINS`。

## 构建与验证

```bash
make generate  # 从 Swaggo 注释生成 OpenAPI 与前端 TypeScript 类型
make test      # Go 测试和 Vite 类型检查
make build     # 构建多平台 Go 二进制与 Vite 静态资源
```

`make build` 默认产出 Linux 和 macOS 的 amd64/arm64 后端二进制，保存到 `bin/<os>_<arch>/`。交叉编译使用 `CGO_ENABLED=0`，amd64 默认以 `GOAMD64=v1` 构建，以便在通用 x86-64 CPU 上运行。

```bash
make build-linux-amd64                         # 仅构建 Linux amd64 后端
make build-current                             # 仅构建当前平台后端和前端
make build-backend PLATFORMS="linux/amd64"    # 自定义后端构建矩阵
```

HTTP 文档源位于 `cmd/server/swagger.go` 的 Swaggo 注释。`make generate` 使用 Swaggo 生成 Swagger 2 文档，通过 `swagger2openapi` 转换为 `openapi/openapi.yaml`，再由 `openapi-typescript` 生成 `frontend/src/api/generated/schema.ts`；运行时使用 `openapi-fetch`。`test/contract/manifest.json` 仅用于回归校验已记录的接口覆盖范围。

## 网关鉴权与计费

通过 `/api/v1/{alias}` 调用接口时，将 `Authorization` 请求头设为 `Bearer`、一个空格和 API Token。请勿把令牌放入 URL。

网关先预扣积分，结算时在同一数据库事务中更新调用记录和接口的累计调用次数。收到上游 HTTP 响应并完成处理后会结算，包括上游返回 4xx 或 5xx 的情况。连接失败、超时或脚本处理失败会触发退款。

服务启动时及此后每分钟检查一次预扣记录。仍处于 `reserved` 状态且已满 5 分钟的记录会自动退款并标为 `failed`。该检查独立于 `CRON_ENABLED`。启用定时任务后，`stats_sync` 会按成功结算记录补齐偏低的累计调用次数，保留更高的历史计数。Redis 用于近期趋势，清空 Redis 不会覆盖数据库中的累计调用次数。

## 配置

后端配置模板在 `.env.example`。支付与 OAuth 提供商配置由管理员在系统设置中维护并保存到数据库；不要把这些凭据写入前端变量或提交到仓库。

## License

MIT
