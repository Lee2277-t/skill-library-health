# Changelog

本项目的版本记录遵循 Keep a Changelog 的基本格式，版本号遵循 SemVer。

## [Unreleased] - 2026-12-10

### 修复

- 索引路径归一不再依赖 `path.sep`：之前用 `split(path.sep).join('/')`，在 Linux 上 `path.sep === '/'`，索引里的反斜杠原样保留，导致索引目录与磁盘相对路径全部对不上（CI 上表现为 `missingSkillMd`/`orphanSkills` 虚高、健康分漂移）。
- SKILL.md 字符数改为先归一换行再计数：之前把 `\r` 也算进字符数，同一份技能库在 CRLF 检出的 Windows 上会多算「行数」个字符（真实库 79 vs 71 的偏差）。
- `test/fixtures/mini/skills/*/zeta/SKILL.md` 用 `.gitattributes` 固定 `eol=crlf`，它本来就是「BOM+CRLF 也能解析」的回归夹具，之前被 autocrlf 归一成 LF 后断言恒假。

### 变更

- 示例产物按当前技能库重算：203 个技能 / 15 个分类 / 1820 个 Markdown，健康分 100（A）。

## [1.0.0] - 2026-12-09

### 新增

- 只读技能库健康检查 CLI：`node scripts/health.mjs`，零第三方依赖，Node ≥ 20。
- 检查项：技能/分类分布、SKILL.md 缺失与过短、Markdown 相对引用断链、frontmatter 缺失/无效、名称与索引不一致、重复技能名、空分类、未入索引技能、索引计数不一致、链接大小写不一致、链接含本机绝对路径、链接越出技能库。
- 产物三件套：`skill-health-1` JSON、中文 Markdown 报告、单文件离线 HTML 看板（支持类型/分类/级别筛选与搜索，零外部请求）。
- 健康分启发式评分（权重与上限集中配置在 `src/checks.mjs`）。
- `--docs <目录>` 直接输出 GitHub Pages 静态站目录（含 `.nojekyll`）。
- `--now` 固定生成时间，保证产物可逐字节复现；`--short-threshold`、`--max-details` 可调口径。
- 合成 fixture 测试（`node --test`）：解析、断链、聚合、HTML 转义、只读保证、CLI 行为。
- 真实数据示例产物：179 个技能 / 14 个分类 / 1795 个 Markdown 文件，健康分 84.5（C）。

### 已知限制

- frontmatter 为浅层解析，不展开嵌套 YAML 与块标量。
- Markdown 仅解析行内链接与图片，不解析引用式链接、自动链接、裸 URL。
- 符号链接技能目录不跟随。
