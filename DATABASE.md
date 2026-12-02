# 账号、英语练习与教材词表数据和接口

用户私有记录通过 `user_id` 外键关联 `users`；英语练习步骤通过 `run_id` 关联用户拥有的会话。SQL 查询检查当前会话用户条件，用户 ID 不从请求参数读取。数据库初始化脚本始于 `server/migrations/001_init.sql`，英语和教材由后续迁移补充；执行入口：`npm run db:init`。脚本只补齐表和基础种子，不重置用户。

| 表 | 内容 |
| --- | --- |
| users / user_settings | 用户名、私有邮箱、Argon2id 哈希、年级、邮件状态；风格和明暗偏好 |
| sessions / login_failures | 会话令牌哈希、用户、CSRF 令牌、过期时间；15 分钟窗口登录失败计数 |
| subjects / textbook_versions / chapters / knowledge_points | 五大学科及可扩充的教材知识层级；本阶段不虚构教材目录 |
| learning_records | 用户、学科、活动类型与业务键、结果、可选得分、日期、时间；当前记录场馆探索，后续承接练习与实验 |
| questions / answer_attempts | 题目、标准答案、解析；用户提交和确定判分结果。当前只有结构，学科题库尚未填充 |
| words / word_memory_records | 词卡基础字段；认识、回忆、拼写、语境使用四项掌握、下次复习时间和等级 |
| review_plans | 用户单词复习计划及完成时间 |
| experiments / experiment_completions | 实验定义与用户完成记录 |
| achievements / user_achievements / point_entries | 成就定义、用户获得记录、可去重的积分流水 |
| email_verification_tokens / password_reset_tokens | 后续邮件验证与重置流程的令牌哈希及有效期预留 |

当前积分规则：首次进入每个学科 5 分，每个学科同一天只写一条访问记录；五大学科全部探索后奖励 20 分与“学科探索者”成就。探索积分不等同于答题成绩，不代表知识掌握。注册授予“初次启航”成就，初始积分为 0。分数由 Rust 服务固定规则计算，客户端不能提交分数。

| 接口 | 访问与行为 |
| --- | --- |
| POST /api/auth/register | 校验用户名、邮箱、密码、确认密码、年级、主题；注册并建立会话 |
| POST /api/auth/login | 用户名或邮箱登录；每个标识 15 分钟最多 10 次失败 |
| GET /api/auth/me | 会话恢复与个人中心数据 |
| POST /api/auth/logout | 需登录和 CSRF，删除会话并清 Cookie |
| PATCH /api/me/grade / /api/me/theme | 需登录和 CSRF，只改本人资料 |
| POST /api/learning/visits | 需登录和 CSRF，记录指定合法学科探索，固定积分去重 |
| GET /api/learning/records | 本人最近 50 条活动 |
| GET /api/learning/wrong-answers | 本人最近 50 次错答，当前无学科答题入口 |
| GET /api/learning/word-progress | 本人最近 100 条单词进度；第三阶段练习结算写入 |
| POST /api/auth/request-email-verification / /api/auth/request-password-reset | 返回 501，邮件服务尚未接入，无假成功状态 |

会话 Cookie 为 HttpOnly、SameSite=Strict、Path=/、七天有效。SQLite 保存随机 256 位会话令牌的 SHA-256，退出立即失效。私人修改需要会话绑定的 `X-CSRF-Token`，API 不开放跨域；非受信任 Origin 和跨站请求被拒绝。所有 API 响应设置 `Cache-Control: no-store`。本机 HTTP 不设 Secure；未来 HTTPS 配置 `SCIVERSE_COOKIE_SECURE=1`。

服务端测试在临时数据库写入测试错答和词条，验证持久化和用户隔离；这些样本不作为正式题库或词库。源码交付不包含用户数据库、会话、密码或工具链缓存。

## 第三阶段：英语练习

迁移 `002_english.sql` 由 `schema_migrations` 版本 2 守护，版本 3 对应教材迁移。初始化可重复执行，旧账号、词条维护内容与学习进度保留。

| 表 | 内容 |
| --- | --- |
| english_word_details / english_word_tags | 完整学习卡的教材元数据、记忆方法、例句、语境、来源及标签 |
| english_levels / english_level_words | 示例五区域、每区域两个关卡及关卡词条 |
| english_runs / english_attempts | 用户拥有的 24 小时学习会话；四项客观练习；步骤去重 |
| english_word_stars / english_level_progress | 每词最高星级、各关解锁及完成状态 |
| word_memory_records | 认识、回忆、拼写、语境；学习及全对次数、拼写分子分母、连续正确、最近学习、自评、下次复习 |
| review_plans / learning_records / point_entries | 待复习安排、每词练习结果、服务端去重积分 |

| 接口 | 行为 |
| --- | --- |
| GET /api/english/catalog | 公共完整练习卡；当前 30 张原创示例 |
| GET /api/english/state | 本人四项掌握、关卡、统计及未完成会话 |
| POST /api/english/runs | 登录和 CSRF；检查关卡解锁，建立本人学习／复习会话 |
| GET /api/english/runs/{id} | 本人未过期会话及当前步骤；拒绝他人会话 |
| POST /api/english/runs/{id}/answer | 登录和 CSRF；严格按步骤判分、反馈与结算；事务防并发重复奖励 |

学习顺序：观察 → 词义辨认 → 回忆及自评 → 拼写 → 语境填空 → 结果。英文答案做首尾空格、大小写、连续空格与弯引号规范化，不采用模糊拼写匹配。四项判分由服务端计算，自评“记住了”不能替代客观正确。

四项全对且自评记住获 3 星，3 项正确获 2 星，2 项正确获 1 星。上一关每个词至少 1 星后解锁下一关。首次有效完成（至少 2 项正确）10 分，首次满星加 5 分；到期复习至少 3 项正确同词同北京时间日期奖励 3 分。积分有业务键去重，客户端不能指定分数。

错答或自评不会：10 分钟；全对且模糊：4 小时；全对且记住：连续正确依次 1、3、7、14、30 天。连续两次四项全对且记住到掌握级别；未强制跨日，不能保证长期记忆。今日复习按北京时间包含逾期及当天稍后到期项目；同词仅保留一个未完成复习计划。

## 教材词表

迁移 `003_textbooks.sql`：

| 表 | 内容 |
| --- | --- |
| english_textbooks | 册次 ID、出版社、年级、上下册、册名、身份核对状态、ISBN、来源页范围、单元目录及转录说明；不含整册词目数组 |
| english_textbook_entries | 独立词目 ID、册次外键、单元、排序及词目字段；英文、可空音标、词性、中文释义、课文页、词表页、黑体样式、专名分类及词形备注 |

`GET /api/english/textbooks` 是公共词表接口，不返回用户、邮箱、会话或个人进度。当前八上 555 个词目；用户已确认册次，`identityStatus=user_confirmed_book`，ISBN 为 null。`confirmed` 状态须提供 ISBN。其他册次待取得；不自动推断出版状态。

教材词表与完整学习卡分开保存。查词、搜索和朗读不会写入学习、积分或掌握记录。八上照片首轮转录说明及维护命令见 `VOCABULARY.md`。教材 JSON 导入先验证所有册次、单元、来源页、重复词目和字段，再在事务中更新；失败回滚。默认初始化只补缺失册次，不覆盖人工维护，不改动既有用户学习记录。

## 理化生基础模型（迁移 004）

`science_reports` 保存用户、实验外键、提交业务编号、受限的观察请求快照、服务端计算结果及时间。同一用户的提交编号唯一；相同请求重试返回原结果，编号用于不同请求时返回 409。事务使用 Immediate，完成记录和积分同时结算。观察最多 12 组；参数键、选项、范围、步长与控制变量均检查。

现有 `experiments` 写入 9 个原创基础实验；`experiment_completions` 记录首次通过；`point_entries` 按 `(user_id, science_experiment, experiment_id)` 去重，首次通过固定 10 分。报告错答也保存，不产生通过记录或积分。个人中心统一 `learning_records.activity_kind=experiment_practice`，新增 `activityTitle` 显示名称。

| 接口 | 行为 |
| --- | --- |
| GET /api/science/catalog | 公共 9 个原创模型定义，不返回结论题答案／解析 |
| POST /api/science/experiments/{id}/observe | 公共无写入计算器，验证参数后计算指标；游客可用 |
| POST /api/science/experiments/{id}/report | 登录与 CSRF；重新计算观察、判结论、事务保存与去重奖励 |
| GET /api/science/state | 本人已通过实验及最近 100 份报告，含观察与结论恢复数据 |

NOBOOK 在线入口、物理目录页面及 `/api/science/nobook-catalog` 已移除；旧目录接口返回 404。

## 自由实验方案（迁移 005）

`lab_workspaces` 按 `(user_id, subject_id)` 保存每科一份最新方案，包含名称、类型化场景 JSON、手记、递增版本和更新时间。用户外键级联删除。该表与课程报告独立，自由探索不生成通过记录或积分。

| 接口 | 行为 |
| --- | --- |
| GET /api/science/workspaces/{subject} | 需登录，返回本人该科最新方案；首次为 null |
| POST /api/science/workspaces/{subject} | 需登录和 CSRF；验证场景、版本后事务保存，返回 revision 与 updatedAt |

`subject` 只接受 physics、chemistry、biology，场景类型分别为 circuit、chemistry、microscopy。服务端拒绝多余字段、跨科场景、非法数值和悬空接线；电路最多 20 件器材／40 根线／一个电源，化学最多 6 个 500 mL 烧杯，名称最多 80 字、手记最多 1500 字。请求上限仍为 16 KB。旧版本提交返回 409，避免覆盖另一设备的新方案；用户可先导出本地方案再读取服务器版本。
