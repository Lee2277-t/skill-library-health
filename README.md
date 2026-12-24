# skill-library-health — 技能库只读健康看板

**中文** · [English](README.en.md)

只读扫描本地技能库（`SKILL.md` + Markdown 相对引用），输出 **JSON 健康数据 + 中文 Markdown 报告 + 单文件离线 HTML 看板**。
零第三方依赖，只用 Node 内置模块；运行时不联网、不写被扫描目录。

> 本仓库同时是「产物示例」：`report/` 与 `docs/` 里的真实数据来自一个 203 个技能的本地技能库，只保留聚合数字与相对路径，不含技能正文、描述原文与本机绝对路径。
>
> 在线看板：本仓库的 GitHub Pages 站点（`docs/` 目录、`main` 分支），浏览器里可直接看筛选版看板；页面自身零外部请求，也可把 `docs/index.html` 下载到本地离线打开。

## 这是什么

技能库长期迭代后容易出现「只增不修」的问题：索引里的记录指向了已删除的目录、上游戏 README 引用的文件没有一起搬进来、frontmatter 悄悄缺字段、多个技能撞名、分类目录空了却没人发现。这个工具用一次只读扫描把这些健康度问题量化出来，并把结果做成可以离线打开的看板，方便定期体检、发版前把关。

它**不是**技能运行器，也不修改技能库：没有任何写入被扫描目录的代码路径，测试里还用目录哈希验证了「分析前后逐字节一致」。

## 特性

- **只读**：扫描不写任何文件；索引里的本机路径字段被主动丢弃。
- **零依赖**：仅 Node ≥ 20 内置模块，不需要 npm/npx。
- **三种产物**：机器可读 JSON（schema `skill-health-1`）、中文 Markdown 报告、单文件 HTML 看板。
- **离线看板**：样式、脚本、数据全部内联，零外部请求，可直接双击本地 HTML 打开（不需要本地服务器）；支持按类型、分类、级别筛选和关键字搜索。
- **可复现**：同一输入重复运行，聚合数字、健康分、明细完全一致（生成时间除外；`--now` 可固定时间让 JSON/HTML 逐字节一致）。
- **合成 fixture 测试**：解析、断链、聚合、HTML 转义、只读保证、CLI 行为均有回归测试。

## 快速开始

环境要求：Node.js ≥ 20（无 npm 依赖，无需安装任何东西）。

```bash
# 完整模式：索引 + 目录双向核对
node scripts/health.mjs --skills <技能库根目录> --index <技能索引.json> --out report --docs docs

# 纯扫描模式：没有索引时只做目录检查
node scripts/health.mjs --skills <技能库根目录> --out report

# 帮助与版本
node scripts/health.mjs --help
node scripts/health.mjs --version
```

Windows 下路径含空格/中文时给参数加引号；命令用 `node scripts/health.mjs` 直接运行即可，不需要 `npm run`。

一次真实运行的控制台输出：

```text
[skill-library-health] 模式 index+scan · 技能 203 个 · 分类 15 个 · Markdown 1820 个
健康分 100 / 100（A）
断链 0 · 过短 0 · 缺失 0 · frontmatter 0 · 重名 0 · 空分类 0 · 未入索引 0
写入 report/skill-health.json
写入 report/report.md
写入 report/index.html
写入 docs/index.html
写入 docs/.nojekyll
```

## 输出物

### 1. `report/skill-health.json`（schema `skill-health-1`）

| 字段 | 说明 |
| --- | --- |
| `schema` / `tool` / `generatedAt` | 数据格式版本、工具名与版本、生成时间（UTC） |
| `mode` | `index+scan`（给了索引）或 `scan-only`（只扫目录） |
| `options` | 过短阈值、每类明细上限、是否发生截断 |
| `source` | 索引版本/生成时间/记录数、与磁盘的差集数量 |
| `health` | 健康分、等级、扣分明细与公式 |
| `aggregates` | 所有聚合数字：技能/分类/Markdown 数、链接分类统计、SKILL.md 字符统计、各检查项数量 |
| `categories` | 每个分类的技能数、占比、过短/断链/frontmatter 问题数 |
| `issueTypes` | 固定检查项列表：类型、级别、数量、扣分、口径说明 |
| `findings` | 每类问题的明细（受 `--max-details` 截断），含 `file`、`line`、`target`、`note` |
| `truncated` | 每类被截掉的条数 |
| `issues` | 给看板用的扁平明细（字段裁剪过，便于前端筛选） |

### 2. `report/report.md`

中文报告：总览 → 健康分与扣分构成 → 分类分布 → 问题类型统计 → 逐类明细（带 `file:line` 与目标）→ 口径与边界 → 复现命令。

### 3. `report/index.html` + `docs/index.html`

同一个单文件看板：顶部关键指标卡、分类分布条形图、问题类型统计、可筛选的问题明细表、口径说明。数据以 `<script type="application/json">` 内联，页面不加载任何外部资源。

`--docs <目录>` 额外写出静态站目录（`index.html` + `.nojekyll`），可直接作为 GitHub Pages 的发布目录。

## 检查项与判定口径

| 检查项 | 级别 | 判定规则 |
| --- | --- | --- |
| `missing-skill-md` SKILL.md 缺失 | 错误 | 索引里有记录，但磁盘上找不到对应技能目录/SKILL.md |
| `dead-link` 相对引用断链 | 错误 | Markdown 行内链接或图片按相对/根路径解析后目标不存在 |
| `short-skill-md` SKILL.md 过短 | 警告 | SKILL.md 字符数低于阈值（默认 500，`--short-threshold` 可调） |
| `frontmatter-missing` frontmatter 缺失 | 错误 | SKILL.md 开头没有 `---` 包围块 |
| `frontmatter-invalid` frontmatter 无效 | 错误 | 未闭合，或缺少 `name` / `description` |
| `name-mismatch` 名称与索引不一致 | 警告 | frontmatter `name` 与索引记录 `name` 不同 |
| `duplicate-name` 重复技能名 | 错误 | 多个技能/索引记录使用同一 `name`（大小写不敏感） |
| `empty-category` 空分类 | 警告 | 顶层分类目录下没有技能，或索引声明的分类在磁盘上没有技能 |
| `orphan-skill` 未入索引技能 | 警告 | 磁盘上有 SKILL.md，索引里没有对应记录 |
| `index-count-mismatch` 索引计数不一致 | 警告 | 索引 `skillCount` 与 `skills` 数组条数不一致 |
| `case-mismatch-link` 链接大小写不一致 | 警告 | 目标仅大小写不敏感匹配存在（Windows 能开、Linux/Pages 会断） |
| `absolute-path-link` 链接含本机绝对路径 | 错误 | 目标为盘符路径、UNC 路径或 `file:` 链接 |
| `outside-library-link` 链接越出技能库 | 提示 | 相对链接经 `..` 解析后越出技能库根目录 |

链接检查范围：Markdown 行内链接与图片；**跳过**围栏代码块、行内代码、HTML 注释；**不检查**外部链接与纯锚点。目前不解析引用式链接定义（`[ref]: target`）、自动链接（尖括号包住的绝对 URL）、裸 URL 和 HTML `<img src>`。

## 健康分算法

```text
score = max(0, 100 − Σ min(cap, per × 该检查项数量))
```

| 检查项 | 单条扣分 per | 单类上限 cap |
| --- | ---: | ---: |
| SKILL.md 缺失 | 5 | 20 |
| 相对引用断链 | 0.5 | 20 |
| SKILL.md 过短 | 1 | 10 |
| frontmatter 缺失 / 无效 | 2 / 2 | 10 / 10 |
| 名称与索引不一致 | 1 | 5 |
| 重复技能名 | 2 | 10 |
| 空分类 | 1 | 5 |
| 未入索引技能 | 1 | 5 |
| 索引计数不一致 | 2 | 5 |
| 链接大小写不一致 | 0.25 | 5 |
| 链接含绝对路径 | 1 | 10 |
| 链接越出技能库 | 0.25 | 5 |

单类扣分保留 2 位小数，总分保留 1 位小数；等级：A ≥ 95，B ≥ 85，C ≥ 70，D < 70。权重集中定义在 `src/checks.mjs` 的 `ISSUE_TYPES`，调整口径只需改这一处。

健康分是**启发式体检分**，用于横向比较与趋势观察，不代表技能内容质量；真实小问题（如少量上游 README 断链）会让分数落在 C 档。

## 只读与公开边界

- **只读**：扫描只调用 `readdir/stat/readFile`，不写被扫描目录；索引 json 也只读。测试 `扫描是只读的：分析前后 fixture 目录哈希一致` 会验证这一点。
- **索引字段最小化**：只读取 `name` / `folder` / `category` / `dir` 等相对字段；索引里的 `path`、`root` 等本机绝对路径字段不进入内部数据模型，也不会出现在产物里。
- **公开产物**：只含聚合数字、相对路径/文件名、技能 `name`；不含技能正文、`description` 原文，不含任何本机绝对路径。仓库里的 `report/`、`docs/` 就是用真实数据跑出来的公开版本，可直接用 `node scripts/health.mjs` 复跑核对。
- **扫描范围**：技能库根目录下所有含 `SKILL.md` 的目录（支持多层嵌套）；跳过 `.git` / `.github` / `node_modules` / `_备份` / `_整理记录` / `.cache-upstream`，不跟随符号链接（跳过的链接与目录数记录在 `aggregates.scanSkipped`），目录深度上限 12 层。

## 已知限制

- frontmatter 只做一层 `key: value` 粗解析：不展开嵌套 YAML、块标量（`>` / `|`）按原始字符串处理；对 `name` / `description` 的存在性判断足够，但不保证语义完整。
- Markdown 解析是轻量实现：不处理引用式链接、自动链接、裸 URL、HTML 标签内链接；链接目标里含未转义 `)` 的极端写法会解析失败。
- 断链检查区分「目标不存在」与「仅大小写不一致」；大小写判定按 Windows 磁盘行为模拟 Linux 视角，目标所在目录不可读时按不存在处理。
- 符号链接技能目录不跟随：若技能库用 junction 把外部目录挂进来，这些目录不会被扫描，请把它们纳入索引或改用实体目录。
- 健康分权重是经验值，不是行业标准。

## 目录结构

```text
skill-library-health/
├── scripts/
│   └── health.mjs          # CLI 入口（--help / 参数校验 / 写产物）
├── src/
│   ├── parse.mjs           # frontmatter、Markdown 链接提取、目标分类与路径解析
│   ├── scan.mjs            # 只读扫描：技能单元、Markdown 文件、索引读取
│   ├── checks.mjs          # 检查项、聚合、健康分、明细排序与截断
│   ├── report.mjs          # 中文 Markdown 报告渲染
│   ├── html.mjs            # 单文件离线看板渲染（含 HTML 转义）
│   └── version.mjs
├── test/
│   ├── parse.test.mjs      # 解析、链接提取、目标分类
│   ├── analyze.test.mjs    # 聚合、断链、只读、可复现、截断、绝对路径
│   ├── render.test.mjs     # Markdown/HTML 渲染、HTML 转义、零外部请求
│   ├── cli.test.mjs        # --help、参数错误、真实运行、可复现
│   └── fixtures/mini/      # 合成技能库 fixture（含各种坏样本）
├── report/                 # 真实数据产物（JSON / Markdown / HTML）
├── docs/                   # GitHub Pages 静态站（index.html + .nojekyll）
├── README.md
├── CHANGELOG.md
├── LICENSE
└── package.json
```

## 测试

```bash
node --test
```

覆盖：frontmatter（LF/CRLF/BOM/引号/未闭合）、链接提取（行号、图片、跳过代码块与注释）、目标分类（外部/锚点/根路径/相对/Windows 绝对路径）、断链与越界、聚合数字、健康分、明细截断、只读（目录哈希不变）、可复现（两次结果一致）、HTML 转义（恶意技能名/分类不产生原始标签）、看板零外部请求、CLI `--help` 与参数错误退出码。

## 真实数据结果（2026-12-10 重算）

| 指标 | 数值 |
| --- | --- |
| 技能总数 / 分类数 | 203 / 15 |
| Markdown 文件数 | 1820 |
| 链接（总/本地/外部/锚点/图片） | 2513 / 1695 / 691 / 127 / 25 |
| 健康分 / 等级 | 100 / 100（A） |
| 相对引用断链 | 0 |
| SKILL.md 过短 | 0 |
| SKILL.md 缺失 / frontmatter / 重名 / 空分类 / 未入索引 | 0 / 0 / 0 / 0 / 0 |
| 有问题的技能 / 干净技能 | 0 / 203 |

数字取自 `report/skill-health.json`（`generatedAt` 2026-12-10T00:00:00Z）。上一版 README 里那 29 条断链、1 个过短技能是技能库自身修掉之后没有跟着重算的旧数；本轮按新口径（字符数先归一换行再数）重算，公开版本只保留聚合数字与相对路径，不含正文。

## 可复现性

同一输入重复运行，`aggregates`、`health`、`categories`、`issueTypes`、`findings` 完全一致：

```bash
node scripts/health.mjs --skills <技能库根目录> --index <技能索引.json> --out a
node scripts/health.mjs --skills <技能库根目录> --index <技能索引.json> --out b
# 比较 a/skill-health.json 与 b/skill-health.json 的 aggregates/health/findings
```

加 `--now 2026-01-01T00:00:00Z` 固定生成时间后，两次产物的 JSON 与 HTML 逐字节一致。

## License

[MIT](LICENSE)
