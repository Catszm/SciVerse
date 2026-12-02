# 英语词库来源与维护

更新日期：2026-11-20。第三阶段仍在进行，未开始第四阶段。

## 用户确定的教材范围

人教版初中英语，2024 年起启用的新版，按已正式出版的七至九年级各册整理。未取得原书正文的册次不以旧版词表、网络汇总或原创样例替代。九年级下册的出版及来源状态仍待确认，不据此断言未出版。

## 当前覆盖

| 册次 | 原书词表 | 完整冒险词卡 |
| --- | --- | --- |
| 七年级上册 | 待提供并核对 | 待制作 |
| 七年级下册 | 待提供并核对 | 待制作 |
| 八年级上册（用户已确认册次） | 用户照片 p.111—122；Unit 1—8，555 个词目已转录 | 待制作及正式单元关卡映射 |
| 八年级下册 | 待提供并核对 | 待制作 |
| 九年级上册 | 待提供并核对 | 待制作 |
| 九年级下册 | 待确认出版及取得来源 | 待制作 |

555 个词目包含 521 个单词与短语、34 个专名。按原书词目计数；过去式、复数、异体拼写保存在词形备注，不重复计数。各单元数量（含专名）：77、62、75、70、68、60、73、70。`mm` 的语气词义和毫米义分属 Unit 2、Unit 3，分别保留；跨页释义归入词目起始页。专名不等于所有首字母大写的词：例如 Christmas 是原书正文词目。

这次为人工首轮转录，仍需第二人逐项校对。用户已确认“八上”；封面、版权页、ISBN 尚未提供，数据库标记 `user_confirmed_book`，具体版次信息待补全，不能视作全套官方词库验收完成。

## 照片与转录文件

- 原照片由用户提供，原文件在本机 Downloads；不把带有个人环境和手写笔记的整张照片放入网站公开资源。
- `server/data/pep-2024-g8-upper.txt`：可直接维护的逐行转录稿。`*` 记录印刷黑体，`@` 标记专名；黑体只表示印刷样式。排除所有手写增补。
- `server/data/pep-2024-g8-upper.json`：编译后的教材包，字段包含单元、英文、音标、词性、中文释义、课文页码、词表页码、词形备注及来源状态。
- `server/data/pep-2024-g8-upper.sources.json`：原图文件名、对应词表页及 SHA-256，便于在本机追溯；不含照片本体和用户目录。
- `scripts/compile-textbook.mjs`：将转录稿编译为教材 JSON；检查字段、同单元重复词目和生成文件一致性，不补写缺失教学内容。

原书未给音标的短语保存为 `null`。专名或词组只注了局部音标时仍保留局部，不自行补全；重音、长音符号统一为 Unicode。多词性释义顺序沿用原书。`separate`、`transport` 的不同词性读音在备注中说明。

## 已有原创练习卡

`server/data/english-sample.json` 的 30 张完整卡用于验证学习机制，七至九年级各 10 张。年级是示例难度分组，单元为示例单元；**不计入教材收录完成量**。

每张卡包含词义、音标、例句及翻译、原创 SVG、场景／合理构词／故事联想、四项练习及词典核对说明。词典链接用于核对普通词义，不能证明教材单元归属。插图脚本为 `scripts/create-word-art.mjs`，示例数据脚本为 `scripts/create-english-samples.mjs`。

教材词表和完整练习卡分开保存；当前没有为 555 个教材词目虚构完整词卡、例句、关卡、练习积分或掌握记录。网站“教材词表”支持查询和本机语音，完整冒险仍使用 30 张原创示例。

## 维护命令

在项目根目录运行：

```powershell
npm run textbook:compile
npm run textbook:check
npm run vocab -- -Operation validate-textbook -VocabPath server/data/pep-2024-g8-upper.json
npm run vocab -- -Operation import-textbook -VocabPath server/data/pep-2024-g8-upper.json
npm run vocab -- -Operation export-textbook -VocabPath work/textbook-export.json
```

数据库由 `SCIVERSE_DATABASE_PATH` 选择，默认 `data/sciverse.db`；当前用户测试服务使用 `work/phase3-browser.db`。导入前先确认终端环境变量指向目标数据库。导出拒绝覆盖已有目标。教材包为 `schemaVersion: 1`、`books` 数组。每个册次的来源、单元和条目有独立结构，条目在 SQLite 单独存储，不写入用户 JSON。

初始化仅补入缺失册次，保留已维护的现有册次。明确执行教材导入时，在事务内更新该册词表，任何校验或主键冲突使整个事务回滚；不更新已有原创卡、用户资料、学习记录、会话、积分。不能复用一个词目的 ID 表示另一个词；将来接入学习卡前应固定教材词目 ID。

完整练习卡使用原有命令：

```powershell
npm run vocab -- -Operation validate -VocabPath server/data/english-sample.json
npm run vocab -- -Operation export -VocabPath work/practice-export.json
npm run vocab -- -Operation import -VocabPath work/practice-export.json
```

练习卡导入必须提供所有教学字段、合法本地 SVG、年级、示例区域及关卡；不能把只有词义的教材词目当作完整学习卡导入。已有练习卡 ID 不能跨年级或移动关卡，以保护学习记录。

## 第三阶段剩余验收

- 提供并确认本册封面、版权页及 ISBN，逐项复核照片转录。
- 补齐其他已出版册次的原书词表，按相同标准录入，维护逐册覆盖状态。
- 为教材词目制作并核对完整学习卡；扩展正式教材单元关卡，保留已有用户记录。
- 全套词表覆盖、课程关卡、练习判分、复习、手机、隔离和迁移验收通过后，才能完成第三阶段。
