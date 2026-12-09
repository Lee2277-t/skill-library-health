# 技能库健康报告

> 生成时间：2026-12-09T00:00:00.000Z（UTC） · 工具：skill-library-health v1.0.0 · schema：skill-health-1
> 数据源：索引 v1.0.0（203 条记录，生成于 2026-12-09T20:18:47）+ 目录只读扫描（索引生成时间按 UTC 计）
> 模式：index+scan · 过短阈值：500 字符 · 每类明细上限：100 条
>
> 公开说明：本报告只含聚合数字与相对路径/文件名，不含技能正文、描述原文，也不含本机绝对路径。

## 1. 总览

| 指标 | 数值 |
| --- | ---: |
| 技能总数 | 203 |
| 分类数 | 15 |
| Markdown 文件数 | 1820 |
| 链接总数 | 2516 |
| 本地相对链接 | 1724 |
| 外部链接（不检查） | 665 |
| 锚点链接（不检查） | 127 |
| 绝对路径链接 | 0 |
| SKILL.md 字符数（总/均值/中位/最小/最大） | 1429763 / 7043 / 5317 / 397 / 36574 |
| 有问题的技能 | 9 |
| 干净技能 | 194 |

## 2. 健康分

**84.5 / 100（等级 C）**

算法：score = max(0, 100 - Σ min(cap, per × issueCount))；单类扣分保留 2 位小数，总分保留 1 位小数；A≥95，B≥85，C≥70，D<70

| 检查项 | 数量 | 扣分 |
| --- | ---: | ---: |
| 相对引用断链 | 29 | -14.5 |
| SKILL.md 过短 | 1 | -1 |
| **合计** | | **-15.5** |

## 3. 分类分布

| 分类 | 技能数 | 占比 | SKILL.md 过短 | 断链 | frontmatter 问题 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 00-通用技能 | 38 | 19% | 1 | 2 | 0 |
| 01-图片与游戏素材 | 7 | 3% | 0 | 0 | 0 |
| 02-微信小程序 | 4 | 2% | 0 | 0 | 0 |
| 03-桌面应用与桌宠 | 5 | 2% | 0 | 0 | 0 |
| 04-本地网页工具交付 | 6 | 3% | 0 | 0 | 0 |
| 05-Windows桌面工具 | 2 | 1% | 0 | 0 | 0 |
| 06-翻译与双语文档 | 4 | 2% | 0 | 0 | 0 |
| 07-游戏开发 | 1 | 0% | 0 | 0 | 0 |
| 08-办公文档 | 29 | 14% | 0 | 2 | 0 |
| 09-设计与创意 | 32 | 16% | 0 | 8 | 0 |
| 10-网站与部署 | 32 | 16% | 0 | 16 | 0 |
| 11-开发辅助 | 9 | 4% | 0 | 1 | 0 |
| 12-平台集成 | 9 | 4% | 0 | 0 | 0 |
| 13-外部开源资源 | 1 | 0% | 0 | 0 | 0 |
| 14-本机项目 | 24 | 12% | 0 | 0 | 0 |

## 4. 问题类型统计

| 级别 | 检查项 | 数量 | 扣分 | 口径 |
| --- | --- | ---: | ---: | --- |
| 错误 | SKILL.md 缺失 | 0 | 0 | 索引里有记录，但磁盘上找不到该技能目录或 SKILL.md。 |
| 错误 | 相对引用断链 | 29 | -14.5 | Markdown 相对链接/图片在技能库内找不到目标文件。 |
| 警告 | SKILL.md 过短 | 1 | -1 | SKILL.md 字符数低于阈值，可能缺少适用边界或操作步骤。 |
| 错误 | frontmatter 缺失 | 0 | 0 | SKILL.md 顶部没有 `---` 包围的 YAML frontmatter。 |
| 错误 | frontmatter 无效 | 0 | 0 | frontmatter 未闭合，或缺少 name / description。 |
| 警告 | 名称与索引不一致 | 0 | 0 | frontmatter name 与索引记录 name 不同，可能导致按名检索失效。 |
| 错误 | 重复技能名 | 0 | 0 | 多个技能使用同一 name（大小写不敏感）。 |
| 警告 | 空分类 | 0 | 0 | 分类目录或索引声明的分类下没有任何技能。 |
| 警告 | 未入索引技能 | 0 | 0 | 磁盘上存在 SKILL.md，但索引里没有对应记录。 |
| 警告 | 索引计数不一致 | 0 | 0 | 索引的 skillCount 字段与 skills 数组实际条数不一致。 |
| 警告 | 链接大小写不一致 | 0 | 0 | 目标在 Windows 上存在，但大小写与磁盘不一致；推到 Linux/Pages 会断链。 |
| 错误 | 链接含本机绝对路径 | 0 | 0 | 链接目标是本机绝对路径（盘符 / UNC / file:），换机器即失效。 |
| 提示 | 链接越出技能库 | 0 | 0 | 相对链接经 `..` 解析后越出技能库根目录。 |

## 5. 问题明细

### 5.1 相对引用断链（共 29 条）

| 分类 | 技能 | 位置 | 目标 | 说明 |
| --- | --- | --- | --- | --- |
| 00-通用技能 | 00-通用技能/Superpowers 开发流程 | `00-通用技能/Superpowers 开发流程/上游README.md:222` | `docs/README.kimi.md` | 目标不存在 |
| 00-通用技能 | 00-通用技能/Superpowers 开发流程 | `00-通用技能/Superpowers 开发流程/上游README.md:235` | `docs/README.opencode.md` | 目标不存在 |
| 08-办公文档 | 08-办公文档/PPT原生生成与改稿 | `08-办公文档/PPT原生生成与改稿/SKILL.md:44` | `upstream/skills/ppt-master/SKILL.md` | 目标不存在 |
| 08-办公文档 | 08-办公文档/PPT原生生成与改稿 | `08-办公文档/PPT原生生成与改稿/SKILL.md:46` | `upstream/skills/ppt-master/requirements.txt` | 目标不存在 |
| 09-设计与创意 | 09-设计与创意/Hallmark 页面设计 | `09-设计与创意/Hallmark 页面设计/上游README.md:59` | `skills/hallmark/references/themes/` | 目标不存在 |
| 09-设计与创意 | 09-设计与创意/Impeccable 界面打磨 | `09-设计与创意/Impeccable 界面打磨/上游README.md:109` | `docs/VSCODE-EXTENSION.md` | 目标不存在 |
| 09-设计与创意 | 09-设计与创意/Impeccable 界面打磨 | `09-设计与创意/Impeccable 界面打磨/上游README.md:213` | `docs/DEVELOP.md` | 目标不存在 |
| 09-设计与创意 | 09-设计与创意/Impeccable 界面打磨 | `09-设计与创意/Impeccable 界面打磨/上游README.md:219` | `LICENSE` | 目标不存在 |
| 09-设计与创意 | 09-设计与创意/Taste 网页美术方向 | `09-设计与创意/Taste 网页美术方向/上游README.md:76` | `examples/v2/CREDITS.md` | 目标不存在 |
| 09-设计与创意 | 09-设计与创意/Taste 网页美术方向 | `09-设计与创意/Taste 网页美术方向/上游README.md:134` | `CHANGELOG.md` | 目标不存在 |
| 09-设计与创意 | 09-设计与创意/Taste 网页美术方向 | `09-设计与创意/Taste 网页美术方向/上游README.md:234` | `LICENSE` | 目标不存在 |
| 09-设计与创意 | 09-设计与创意/交互式可视化画布 | `09-设计与创意/交互式可视化画布/references/artifact.md:25` | `/absolute/path/to/my-canvas.canvas.tsx` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:56` | `screenshots/seo-command-demo.gif` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:60` | `screenshots/seo-audit-demo.gif` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:112` | `docs/COMMANDS.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:191` | `docs/ARCHITECTURE.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:318` | `PRIVACY.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:351` | `extensions/` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:373` | `CONTRIBUTORS.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:373` | `PRIVACY.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:373` | `SECURITY.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:373` | `docs/ARCHITECTURE.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:373` | `docs/COMMANDS.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:373` | `docs/INSTALLATION.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:373` | `docs/MCP-INTEGRATION.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:373` | `docs/TROUBLESHOOTING.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:377` | `CONTRIBUTING.md` | 目标不存在 |
| 10-网站与部署 | 10-网站与部署/Claude SEO 全站审计 | `10-网站与部署/Claude SEO 全站审计/上游README.md:377` | `LICENSE` | 目标不存在 |
| 11-开发辅助 | 11-开发辅助/安全审计六步法 | `11-开发辅助/安全审计六步法/上游README.md:106` | `LICENSE` | 目标不存在 |

### 5.2 SKILL.md 过短（共 1 条）

| 分类 | 技能 | 位置 | 目标 | 说明 |
| --- | --- | --- | --- | --- |
| 00-通用技能 | 00-通用技能/grill-me | `00-通用技能/grill-me/SKILL.md:1` | — | SKILL.md 仅 397 字符（阈值 500） |

## 6. 口径与边界

- **只读**：扫描过程不修改技能库任何文件，也不写索引。
- **扫描范围**：技能库根目录下所有含 SKILL.md 的目录（支持嵌套）；跳过 `.git` / `.github` / `_备份` / `_整理记录` / `node_modules`，不跟随符号链接，目录深度上限 12 层。
- **链接检查**：仅 Markdown 行内链接与图片；跳过围栏代码块、行内代码与 HTML 注释；外部链接、锚点链接不检查；引用式链接定义与自动链接不解析。
- **过短阈值**：SKILL.md 字符数低于 500 视为过短（可用 `--short-threshold` 调整）。
- **大小写**：链接目标若仅在大小写不敏感匹配下存在，记为「链接大小写不一致」而不是断链。
- **索引字段**：只使用 name / folder / category / dir 等相对字段；索引里的 `path`、`root` 等本机绝对路径字段被主动丢弃。
- **公开产物**：只含聚合数字与相对路径/文件名，不含技能正文、描述原文与本机绝对路径。

## 7. 复现

```bash
node scripts/health.mjs \
  --skills <技能库根目录> \
  --index <技能索引.json> \
  --out report \
  --docs docs
```

同一输入重复运行，聚合数字与健康分保持一致（生成时间除外）。
