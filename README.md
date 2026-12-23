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

需要 Go 1.26+、Node.js 22.6+ 和 npm。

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
make test      # Go 测试、前端类型检查和前端单元测试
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

网关先预扣积分，结算时在同一数据库事务中更新调用记录和接口的累计调用次数。仅 HTTP 2xx 响应结算，按调用时的积分单价扣费。非 2xx 响应保留原状态并退回预扣积分，连接失败、超时或脚本处理失败也会触发退款。免费接口计入成功调用次数，消耗为零。用量统计按服务端自然日汇总已结算的积分。

付费订阅和订阅兑换码每次开通都独立生效，积分一次性发放。按到期时间、开始时间、创建时间、订阅 ID 升序扣除，单次请求可以跨订阅，最后使用通用积分。有效期为左闭右开区间，退款按原扣费明细退回，不延长有效期。免费套餐在同一计划有效期间不能重复领取。

充值金额以元传入，最多两位小数。积分按金额除以单价向下取整，支持低于 0.01 元的积分单价。付费订阅以订单创建时的名称、价格、积分、QPS 和有效期为准，付款成功时起算。删除套餐后订单仍保留原套餐 ID，已删除套餐对应的订阅外键为空。旧未结订单会在后台修改或删除套餐前补存当时可用的权益。订阅兑换码按发码时的套餐名称、积分、QPS 和有效期兑现，即使套餐已被删除也可使用。

旧库需先迁移到 `20261223100000`。迁移保留未使用兑换码的原名称，以仍存在的套餐补全其他权益。已删除且没有快照的旧套餐无法恢复，兑换失败会回滚，兑换码仍未使用。新订单固定支付配置版本，旧订单会在管理员更改支付设置前保存当时可用的渠道配置。`PaymentProfile` 包含历史支付凭据，与当前配置一样需要保护数据库和备份，轮换后的旧凭据会保留供存量订单使用。

管理员通过 PUT /api/users/{id} 编辑资料时省略 credits 和 expectedCredits。调整通用积分时同时提交目标值 credits 和读取时的通用积分 expectedCredits，余额已变化时返回 409，需刷新后重新确认。创建用户时显式提交 0 会保留零余额。

已有数据库升级前请停写并备份，在副本上执行下方的迁移命令。迁移会删除未独立记账的旧订阅，保留通用余额和已独立记账的订阅。GET /api/membership/subscriptions 返回各订阅余额、通用余额、可用总额及最高套餐 QPS。QPS 为开通时的快照，积分耗尽后仍计入最高值，0 表示默认。网关在预扣前按用户执行 Redis 一秒滑动窗口限流，同一用户的密钥共享最高有效套餐 QPS。没有正数权益时使用 defaultQps（初始 0 表示不限速）。超限返回 429，Redis 不可用时有限额的请求返回 503，无限额的请求继续放行。用量页展示最近一秒放行数和 UTC 当日限流次数。

账户停用需要迁移到 20261223070000，停用会清理登录会话并暂停密钥使用。维护模式保留管理、登录、初始化及支付回调入口。平台概览缓存 10 秒。

钱包从独立的 `CreditLedger` 表分页读取积分流水。余额和流水在同一事务中更新，预扣结算只更新类型，失败时按来源记录退回。订阅到期流水在发放时预排，随剩余额度更新，只有 `atMicros` 不晚于当前时间的记录才计入流水。到期后退款会同时记录退回和失效。

旧库需执行 `20261223080000` 迁移。迁移从订单、兑换、订阅、调用分摊和调整审计回填历史流水，保留现有余额。缺少时间的历史退款采用原请求时间并标记估算，无法还原的余额差异单列为“迁移差额”。

取消和自动过期前会先查单，关单失败时再查一次。已取消、已过期或失败的真实支付订单收到成功通知后，系统会向原渠道类型核实支付状态、交易号、金额和币种，确认后在同一事务内更新订单并发放权益。迟到付款在远程核实前会持久化交易号，查单失败或结果不一致时保留原状态。后台会重试，后续通知或重新打开支付结果页也会再次核实。过期订单在主动查单时即可关单。关闭调度器时，服务启动时及此后每 10 分钟仍会运行过期和付款复核检查。易支付查单只将 `status=1` 视为付款成功，`status=0` 视为待支付，其他值需要核对服务商定义。

服务启动时及此后每分钟检查一次预扣记录。仍处于 `reserved` 状态且已满 5 分钟的记录会自动退款并标为 `failed`。单条退款异常会记录请求 ID 并继续处理其他预扣。旧库没有分摊明细时，仅在迁移生成的通用积分预扣流水与用户、请求和金额完全一致时补齐分摊。无法核实的预扣保留原状，等待排查和重试。该检查独立于 `CRON_ENABLED`。启用定时任务后，`stats_sync` 会按成功结算记录补齐偏低的累计调用次数，保留更高的历史计数。Redis 用于近期趋势，清空 Redis 不会覆盖数据库中的累计调用次数。

启用 `CRON_ENABLED=true` 后，内置的 `credit_reconcile` 默认每 24 小时执行一次，也可在控制台「定时任务」手动执行。它只读核对通用余额、订阅积分与到期流水、充值和订阅发放、调用分摊、扣费及退款。发现差异时任务标为失败，最近错误中包含差异总数和最多 20 条关联编号、预期值与实际值。请先核对原始凭证再处理。

GitHub Actions 在推送和拉取请求时执行迁移测试、Ent 生成一致性检查、Go 竞态测试、前端类型和单元测试、静态检查及构建。

## 数据库升级与 HTTP 接口文档迁移

新库首次启动时自动建表并记录 Atlas 基线。迁移工具可以识别此前由 Ent 自动创建且结构对应 20261223040000、20261223050000、20261223060000、20261223070000、20261223080000 或 20261223100000 的无版本库，已完成的迁移可重复执行。历史迁移会移除 MCP 表和未独立记账的订阅，请停写并保留原库。

可用以下命令演练备份、迁移与回滚，三个输出目录均须为新目录。

~~~sh
go run ./tools/cmd pipeline --database /path/to/source.db --uploads data/upload --backup backup --migrated migrated --rollback rollback
~~~

backup 存放原始备份，只有 migrated/database.sqlite 会执行迁移，rollback 从原始备份恢复并核对结构和数据。省略 --migrated 时默认使用备份目录名加 -migrated。命令不会切换服务数据库。若使用此流程，直接对迁移副本执行下方第二条命令即可。

也可以另行备份后，在独立工作副本上按顺序运行以下命令。

~~~sh
go run ./tools/cmd migrate --database /path/to/copy.db
go run ./tools/importdocs --database /path/to/copy.db
~~~

第二条命令转换包含「查询参数」和 JSON「响应示例」的旧版导入描述，跳过已有结构化文档的接口。响应字段从示例推断，数组参考首个元素。核对接口数量、字段与示例后再切换数据库。控制台在「HTTP 接口管理 → 编辑」维护参数。更新接口时省略 parameters 或 responses 会保留对应列表，传入空数组会清空该列表。

## 配置

易支付仅支持 [V2 接入](docs/epay-integration.md)。切换前先核对旧网关未结订单，备份并在副本上执行 `20261223090000` 迁移。迁移会移除旧版密钥和版本选项，保留明确选择 V2 的商户开关，其余易支付配置需核对 RSA 密钥后重新启用。

后端配置模板在 `.env.example`。支付与 OAuth 提供商配置由管理员在系统设置中维护并保存到数据库；不要把这些凭据写入前端变量或提交到仓库。

## License

MIT
