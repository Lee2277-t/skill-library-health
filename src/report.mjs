// 渲染层（Markdown）：生成中文健康报告，仅含聚合数字与相对路径。

import { ISSUE_TYPES } from './checks.mjs'

/** Markdown 表格单元格转义：管道符、换行与反引号。 */
function cell(value) {
  const text = String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
  return text === '' ? '—' : text
}

function code(value) {
  const text = String(value ?? '').replace(/\r?\n/g, ' ').replace(/`/g, "'")
  return text === '' ? '—' : `\`${text}\``
}

function severityLabel(severity) {
  return severity === 'error' ? '错误' : severity === 'warn' ? '警告' : '提示'
}

/** 渲染中文 Markdown 报告。 */
export function renderMarkdown(health) {
  const agg = health.aggregates
  const issues = agg.issues
  const frontmatterIssues = issues.frontmatterMissing + issues.frontmatterInvalid
  const sourceLabel = health.source.indexProvided
    ? `索引 v${health.source.indexVersion ?? '?'}（${health.source.indexEntries} 条记录，生成于 ${health.source.indexGenerated ?? '未知'}）+ 目录只读扫描`
    : '仅目录只读扫描（未提供索引）'

  const lines = []
  lines.push('# 技能库健康报告')
  lines.push('')
  lines.push(`> 生成时间：${health.generatedAt}（UTC） · 工具：${health.tool.name} v${health.tool.version} · schema：${health.schema}`)
  lines.push(`> 数据源：${sourceLabel}（索引生成时间按 UTC 计）`)
  lines.push(`> 模式：${health.mode} · 过短阈值：${agg.skillMd.shortThreshold} 字符 · 每类明细上限：${health.options.maxDetails} 条`)
  lines.push('>')
  lines.push('> 公开说明：本报告只含聚合数字与相对路径/文件名，不含技能正文、描述原文，也不含本机绝对路径。')
  lines.push('')

  lines.push('## 1. 总览')
  lines.push('')
  lines.push('| 指标 | 数值 |')
  lines.push('| --- | ---: |')
  lines.push(`| 技能总数 | ${agg.skills} |`)
  lines.push(`| 分类数 | ${agg.categories} |`)
  lines.push(`| Markdown 文件数 | ${agg.markdownFiles} |`)
  lines.push(`| 链接总数 | ${agg.links.total} |`)
  lines.push(`| 本地相对链接 | ${agg.links.local} |`)
  lines.push(`| 外部链接（不检查） | ${agg.links.external} |`)
  lines.push(`| 锚点链接（不检查） | ${agg.links.anchor} |`)
  lines.push(`| 绝对路径链接 | ${agg.links.absolute} |`)
  lines.push(`| SKILL.md 字符数（总/均值/中位/最小/最大） | ${agg.skillMd.totalChars} / ${agg.skillMd.avgChars} / ${agg.skillMd.medianChars} / ${agg.skillMd.minChars} / ${agg.skillMd.maxChars} |`)
  lines.push(`| 有问题的技能 | ${issues.skillsWithIssues} |`)
  lines.push(`| 干净技能 | ${issues.cleanSkills} |`)
  lines.push('')

  lines.push('## 2. 健康分')
  lines.push('')
  lines.push(`**${health.health.score} / 100（等级 ${health.health.grade}）**`)
  lines.push('')
  lines.push(`算法：${health.health.formula}`)
  lines.push('')
  if (health.health.deductions.length > 0) {
    lines.push('| 检查项 | 数量 | 扣分 |')
    lines.push('| --- | ---: | ---: |')
    for (const item of health.health.deductions) {
      lines.push(`| ${cell(item.label)} | ${item.count} | -${item.points} |`)
    }
    lines.push(`| **合计** | | **-${health.health.totalDeduction}** |`)
  } else {
    lines.push('没有触发任何扣分项，满分。')
  }
  lines.push('')

  lines.push('## 3. 分类分布')
  lines.push('')
  lines.push('| 分类 | 技能数 | 占比 | SKILL.md 过短 | 断链 | frontmatter 问题 |')
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: |')
  for (const item of health.categories) {
    lines.push(
      `| ${cell(item.category)} | ${item.skills} | ${Math.round(item.share * 100)}% | ${item.shortSkillMd} | ${item.deadLinks} | ${item.frontmatterIssues} |`,
    )
  }
  lines.push('')

  lines.push('## 4. 问题类型统计')
  lines.push('')
  lines.push('| 级别 | 检查项 | 数量 | 扣分 | 口径 |')
  lines.push('| --- | --- | ---: | ---: | --- |')
  for (const item of health.issueTypes) {
    lines.push(
      `| ${severityLabel(item.severity)} | ${cell(item.label)} | ${item.count} | ${item.deduction > 0 ? `-${item.deduction}` : '0'} | ${cell(item.note)} |`,
    )
  }
  lines.push('')

  lines.push('## 5. 问题明细')
  lines.push('')
  let detailSection = 0
  for (const def of ISSUE_TYPES) {
    const list = health.findings[def.key] ?? []
    if (list.length === 0) continue
    detailSection += 1
    const total = def.key === 'deadLinks' || def.key === 'caseMismatchLinks' || def.key === 'absolutePathLinks' || def.key === 'outsideLibraryLinks'
      ? health.issueTypes.find((item) => item.type === def.type)?.count ?? list.length
      : health.issueTypes.find((item) => item.type === def.type)?.count ?? list.length
    const truncated = health.truncated[def.key] ?? 0
    lines.push(`### 5.${detailSection} ${def.label}（共 ${total} 条${truncated > 0 ? `，展示前 ${list.length} 条` : ''}）`)
    lines.push('')
    lines.push('| 分类 | 技能 | 位置 | 目标 | 说明 |')
    lines.push('| --- | --- | --- | --- | --- |')
    for (const finding of list) {
      const location = finding.file ? (finding.line ? `${finding.file}:${finding.line}` : finding.file) : ''
      lines.push(
        `| ${cell(finding.category)} | ${cell(finding.skill)} | ${code(location)} | ${code(finding.target)} | ${cell(finding.note)} |`,
      )
    }
    lines.push('')
    if (truncated > 0) {
      lines.push(`> 另有 ${truncated} 条同类问题未在明细中展开；完整数量见「问题类型统计」。`)
      lines.push('')
    }
  }
  if (detailSection === 0) {
    lines.push('没有发现问题。')
    lines.push('')
  }

  lines.push('## 6. 口径与边界')
  lines.push('')
  lines.push('- **只读**：扫描过程不修改技能库任何文件，也不写索引。')
  lines.push('- **扫描范围**：技能库根目录下所有含 SKILL.md 的目录（支持嵌套）；跳过 `.git` / `.github` / `_备份` / `_整理记录` / `node_modules`，不跟随符号链接，目录深度上限 12 层。')
  lines.push('- **链接检查**：仅 Markdown 行内链接与图片；跳过围栏代码块、行内代码与 HTML 注释；外部链接、锚点链接不检查；引用式链接定义与自动链接不解析。')
  lines.push(`- **过短阈值**：SKILL.md 字符数低于 ${agg.skillMd.shortThreshold} 视为过短（可用 \`--short-threshold\` 调整）。`)
  lines.push('- **大小写**：链接目标若仅在大小写不敏感匹配下存在，记为「链接大小写不一致」而不是断链。')
  lines.push('- **索引字段**：只使用 name / folder / category / dir 等相对字段；索引里的 `path`、`root` 等本机绝对路径字段被主动丢弃。')
  lines.push('- **公开产物**：只含聚合数字与相对路径/文件名，不含技能正文、描述原文与本机绝对路径。')
  lines.push('')

  lines.push('## 7. 复现')
  lines.push('')
  lines.push('```bash')
  lines.push('node scripts/health.mjs \\')
  lines.push('  --skills <技能库根目录> \\')
  lines.push('  --index <技能索引.json> \\')
  lines.push('  --out report \\')
  lines.push('  --docs docs')
  lines.push('```')
  lines.push('')
  lines.push('同一输入重复运行，聚合数字与健康分保持一致（生成时间除外）。')
  lines.push('')
  return lines.join('\n')
}
