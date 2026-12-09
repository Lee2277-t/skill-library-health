// 检查层：把扫描结果变成结构化 findings + 聚合数字 + 健康分。
// 只读：本模块不写任何文件；所有路径在输出中均为相对技能库根目录的 posix 路径。

import fs from 'node:fs'
import path from 'node:path'
import {
  classifyTarget,
  dirnamePosix,
  extractMarkdownLinks,
  normalizeEol,
  normalizeLinkPath,
  parseFrontmatter,
  resolveRelativePath,
  stripBom,
} from './parse.mjs'
import { TOOL_NAME, TOOL_VERSION } from './version.mjs'
import { codepointCompare, loadSkillIndex, scanSkillLibrary } from './scan.mjs'

/**
 * 检查项登记表。weight 用于健康分扣分：单类扣分 = min(cap, per × 数量)。
 * 顺序固定，输出（报告/看板）按此顺序排列。
 */
export const ISSUE_TYPES = [
  {
    type: 'missing-skill-md',
    key: 'missingSkillMd',
    label: 'SKILL.md 缺失',
    severity: 'error',
    weight: { per: 5, cap: 20 },
    note: '索引里有记录，但磁盘上找不到该技能目录或 SKILL.md。',
  },
  {
    type: 'dead-link',
    key: 'deadLinks',
    label: '相对引用断链',
    severity: 'error',
    weight: { per: 0.5, cap: 20 },
    note: 'Markdown 相对链接/图片在技能库内找不到目标文件。',
  },
  {
    type: 'short-skill-md',
    key: 'shortSkillMd',
    label: 'SKILL.md 过短',
    severity: 'warn',
    weight: { per: 1, cap: 10 },
    note: 'SKILL.md 字符数低于阈值，可能缺少适用边界或操作步骤。',
  },
  {
    type: 'frontmatter-missing',
    key: 'frontmatterMissing',
    label: 'frontmatter 缺失',
    severity: 'error',
    weight: { per: 2, cap: 10 },
    note: 'SKILL.md 顶部没有 `---` 包围的 YAML frontmatter。',
  },
  {
    type: 'frontmatter-invalid',
    key: 'frontmatterInvalid',
    label: 'frontmatter 无效',
    severity: 'error',
    weight: { per: 2, cap: 10 },
    note: 'frontmatter 未闭合，或缺少 name / description。',
  },
  {
    type: 'name-mismatch',
    key: 'nameMismatch',
    label: '名称与索引不一致',
    severity: 'warn',
    weight: { per: 1, cap: 5 },
    note: 'frontmatter name 与索引记录 name 不同，可能导致按名检索失效。',
  },
  {
    type: 'duplicate-name',
    key: 'duplicateNames',
    label: '重复技能名',
    severity: 'error',
    weight: { per: 2, cap: 10 },
    note: '多个技能使用同一 name（大小写不敏感）。',
  },
  {
    type: 'empty-category',
    key: 'emptyCategories',
    label: '空分类',
    severity: 'warn',
    weight: { per: 1, cap: 5 },
    note: '分类目录或索引声明的分类下没有任何技能。',
  },
  {
    type: 'orphan-skill',
    key: 'orphanSkills',
    label: '未入索引技能',
    severity: 'warn',
    weight: { per: 1, cap: 5 },
    note: '磁盘上存在 SKILL.md，但索引里没有对应记录。',
  },
  {
    type: 'index-count-mismatch',
    key: 'indexCountMismatch',
    label: '索引计数不一致',
    severity: 'warn',
    weight: { per: 2, cap: 5 },
    note: '索引的 skillCount 字段与 skills 数组实际条数不一致。',
  },
  {
    type: 'case-mismatch-link',
    key: 'caseMismatchLinks',
    label: '链接大小写不一致',
    severity: 'warn',
    weight: { per: 0.25, cap: 5 },
    note: '目标在 Windows 上存在，但大小写与磁盘不一致；推到 Linux/Pages 会断链。',
  },
  {
    type: 'absolute-path-link',
    key: 'absolutePathLinks',
    label: '链接含本机绝对路径',
    severity: 'error',
    weight: { per: 1, cap: 10 },
    note: '链接目标是本机绝对路径（盘符 / UNC / file:），换机器即失效。',
  },
  {
    type: 'outside-library-link',
    key: 'outsideLibraryLinks',
    label: '链接越出技能库',
    severity: 'info',
    weight: { per: 0.25, cap: 5 },
    note: '相对链接经 `..` 解析后越出技能库根目录。',
  },
]

const ISSUE_BY_KEY = new Map(ISSUE_TYPES.map((item) => [item.key, item]))
const ISSUE_BY_TYPE = new Map(ISSUE_TYPES.map((item) => [item.type, item]))

/**
 * 执行完整健康检查。
 *
 * @param {object} options
 * @param {string} options.skillsRoot 技能库根目录（只读）
 * @param {string|null} [options.indexPath] 技能索引 JSON 路径；省略则进入纯扫描模式
 * @param {number} [options.shortThreshold=500] SKILL.md 过短阈值（字符）
 * @param {number} [options.maxDetails=100] 每类问题最多输出多少条明细
 * @param {string|null} [options.now] 固定生成时间（ISO 字符串，便于复现）
 * @returns {object} schema=skill-health-1 的健康报告对象
 */
export function analyzeLibrary(options) {
  const skillsRoot = path.resolve(options.skillsRoot)
  const indexPath = options.indexPath ? path.resolve(options.indexPath) : null
  const shortThreshold = options.shortThreshold ?? 500
  const maxDetails = options.maxDetails ?? 100
  const generatedAt = options.now ?? new Date().toISOString()

  if (!Number.isFinite(shortThreshold) || shortThreshold <= 0) {
    throw new Error(`shortThreshold 必须是正数，收到：${options.shortThreshold}`)
  }
  if (!Number.isFinite(maxDetails) || maxDetails <= 0) {
    throw new Error(`maxDetails 必须是正数，收到：${options.maxDetails}`)
  }

  const scan = scanSkillLibrary(skillsRoot)
  const { units, mdFiles, categoryDirs, skipped } = scan
  const index = indexPath ? loadSkillIndex(indexPath) : null
  const indexByDir = new Map((index?.entries ?? []).map((entry) => [entry.dir, entry]))
  const unitByRel = new Map(units.map((unit) => [unit.rel, unit]))

  const findings = Object.fromEntries(ISSUE_TYPES.map((item) => [item.key, []]))
  const unitIssueSet = new Set()

  function add(type, data) {
    const def = ISSUE_BY_TYPE.get(type)
    if (!def) throw new Error(`未知问题类型：${type}`)
    const entry = { type, label: def.label, severity: def.severity, ...data }
    findings[def.key].push(entry)
    const rels = data.unitRels ?? (data.skillRel ? [data.skillRel] : [])
    for (const rel of rels) if (rel) unitIssueSet.add(rel)
  }

  // ---- 1. 逐个技能单元读 SKILL.md 与 frontmatter ----
  for (const unit of units) {
    let text = ''
    let readError = null
    try {
      text = fs.readFileSync(unit.skillMdAbs, 'utf8')
    } catch (error) {
      readError = error.message
    }
    const fm = parseFrontmatter(text)
    const frontmatterName = typeof fm.data?.name === 'string' ? fm.data.name.trim() : ''
    const description = fm.data?.description
    const hasDescription =
      typeof description === 'string'
        ? description.trim() !== ''
        : Array.isArray(description)
          ? description.length > 0
          : description != null
    // 先去掉 BOM 并把 CRLF/CR 归一成 LF 再数字符：
    // 否则同一个 SKILL.md 在 Windows（CRLF 检出）会比 Linux（LF 检出）多算每行 1 个字符，
    // 过短阈值与 minChars/avgChars/medianChars 会随平台漂移。
    unit.skillMdChars = stripBom(normalizeEol(text)).length
    unit.frontmatter = fm
    unit.frontmatterName = frontmatterName
    unit.hasDescription = hasDescription

    if (readError) {
      add('frontmatter-invalid', {
        skill: unit.rel || '.',
        skillRel: unit.rel,
        category: unit.category,
        file: unit.skillMdRel,
        line: 1,
        note: `无法读取 SKILL.md：${readError.slice(0, 120)}`,
      })
      continue
    }

    if (!fm.present) {
      add(fm.error ? 'frontmatter-invalid' : 'frontmatter-missing', {
        skill: unit.rel || '.',
        skillRel: unit.rel,
        category: unit.category,
        file: unit.skillMdRel,
        line: 1,
        note: fm.error ?? 'SKILL.md 顶部没有 `---` 包围的 frontmatter',
      })
    } else if (!frontmatterName) {
      add('frontmatter-invalid', {
        skill: unit.rel || '.',
        skillRel: unit.rel,
        category: unit.category,
        file: unit.skillMdRel,
        line: 1,
        note: 'frontmatter 缺少 name 字段',
      })
    } else if (!hasDescription) {
      add('frontmatter-invalid', {
        skill: unit.rel || '.',
        skillRel: unit.rel,
        category: unit.category,
        file: unit.skillMdRel,
        line: 1,
        note: 'frontmatter 缺少 description 字段',
      })
    }

    if (unit.skillMdChars < shortThreshold) {
      add('short-skill-md', {
        skill: unit.rel || '.',
        skillRel: unit.rel,
        category: unit.category,
        file: unit.skillMdRel,
        line: 1,
        chars: unit.skillMdChars,
        note: `SKILL.md 仅 ${unit.skillMdChars} 字符（阈值 ${shortThreshold}）`,
      })
    }

    const entry = indexByDir.get(unit.rel)
    if (entry && entry.name && frontmatterName && entry.name.trim() !== frontmatterName) {
      add('name-mismatch', {
        skill: unit.rel || '.',
        skillRel: unit.rel,
        category: unit.category,
        file: unit.skillMdRel,
        line: 1,
        indexName: entry.name,
        frontmatterName,
        note: `索引 name=${entry.name}，frontmatter name=${frontmatterName}`,
      })
    }
  }

  // ---- 2. 索引与磁盘的双向差集 ----
  if (index) {
    for (const entry of index.entries) {
      if (!unitByRel.has(entry.dir)) {
        add('missing-skill-md', {
          skill: entry.dir || entry.name,
          category: entry.category || '(未知)',
          file: entry.dir ? `${entry.dir}/SKILL.md` : null,
          line: null,
          note: '索引有记录，磁盘上找不到该技能目录',
        })
      }
    }
    for (const unit of units) {
      if (!indexByDir.has(unit.rel)) {
        add('orphan-skill', {
          skill: unit.rel || '.',
          skillRel: unit.rel,
          category: unit.category,
          file: unit.skillMdRel,
          line: null,
          note: '磁盘上有 SKILL.md，索引中没有该技能',
        })
      }
    }
    const declared = index.declaredSkillCount
    if (declared != null && declared !== index.entries.length) {
      add('index-count-mismatch', {
        skill: null,
        category: null,
        file: null,
        line: null,
        declared,
        actual: index.entries.length,
        note: `索引 skillCount=${declared}，skills 数组实际 ${index.entries.length} 条`,
      })
    }
  }

  // ---- 3. 重复技能名（磁盘 frontmatter / 索引两侧合并判断）----
  const nameGroups = new Map()
  for (const unit of units) {
    const name = (unit.frontmatterName || unit.folder || '').trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (!nameGroups.has(key)) nameGroups.set(key, { name, unitRels: [], indexDirs: [] })
    nameGroups.get(key).unitRels.push(unit.rel)
  }
  for (const entry of index?.entries ?? []) {
    const name = (entry.name || '').trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (!nameGroups.has(key)) nameGroups.set(key, { name, unitRels: [], indexDirs: [] })
    nameGroups.get(key).indexDirs.push(entry.dir)
  }
  for (const group of [...nameGroups.values()].sort((a, b) => codepointCompare(a.name, b.name))) {
    const total = group.unitRels.length + group.indexDirs.length
    if (group.unitRels.length <= 1 && group.indexDirs.length <= 1) continue
    if (total <= 1) continue
    const members = [...new Set([...group.unitRels, ...group.indexDirs])].sort(codepointCompare)
    if (members.length <= 1) continue
    add('duplicate-name', {
      skill: members.join(' / '),
      unitRels: group.unitRels,
      category: group.unitRels.length ? (unitByRel.get(group.unitRels[0])?.category ?? null) : null,
      file: null,
      line: null,
      members,
      note: `技能名「${group.name}」出现 ${members.length} 次`,
    })
  }

  // ---- 4. 空分类 ----
  const categorySkillCount = new Map()
  for (const unit of units) {
    categorySkillCount.set(unit.category, (categorySkillCount.get(unit.category) ?? 0) + 1)
  }
  const allCategories = new Set([...categoryDirs, ...(index?.entries ?? []).map((entry) => entry.category || '(未知)')])
  const categoryDirSet = new Set(categoryDirs)
  for (const category of [...allCategories].sort(codepointCompare)) {
    if ((categorySkillCount.get(category) ?? 0) > 0) continue
    add('empty-category', {
      skill: null,
      category,
      file: null,
      line: null,
      note: categoryDirSet.has(category) ? '分类目录存在，但目录下没有任何技能' : '索引声明的分类在本机找不到对应目录/技能',
    })
  }

  // ---- 5. Markdown 相对引用断链 ----
  const linkStats = { total: 0, local: 0, external: 0, anchor: 0, empty: 0, absolute: 0, image: 0 }
  for (const md of mdFiles) {
    let text = ''
    try {
      text = fs.readFileSync(md.abs, 'utf8')
    } catch {
      continue
    }
    for (const link of extractMarkdownLinks(text)) {
      linkStats.total += 1
      if (link.kind === 'image') linkStats.image += 1
      const cls = classifyTarget(link.dest)
      const base = {
        skill: md.unitRel ?? '(根目录文档)',
        skillRel: md.unitRel ?? null,
        category: md.category,
        file: md.rel,
        line: link.line,
        column: link.column,
        target: link.dest,
        form: link.kind,
      }
      if (cls.kind === 'empty') {
        linkStats.empty += 1
        continue
      }
      if (cls.kind === 'anchor') {
        linkStats.anchor += 1
        continue
      }
      if (cls.kind === 'external') {
        linkStats.external += 1
        continue
      }
      if (cls.kind === 'absolute') {
        linkStats.absolute += 1
        add('absolute-path-link', {
          ...base,
          targetStyle: cls.style,
          note: '链接指向本机绝对路径，换机器/Pages 必然失效',
        })
        continue
      }

      linkStats.local += 1
      const normalized = normalizeLinkPath(link.dest)
      const resolved =
        cls.kind === 'root-relative'
          ? resolveRelativePath('', normalized)
          : resolveRelativePath(dirnamePosix(md.rel), normalized)
      if (resolved === null) {
        add('outside-library-link', { ...base, note: '相对链接经 `..` 解析后越出技能库根目录' })
        continue
      }
      const status = inspectLocalTarget(scan.root, resolved)
      if (status === 'ok') continue
      if (status === 'case-mismatch') {
        add('case-mismatch-link', {
          ...base,
          resolvedPath: resolved,
          note: '磁盘上存在同名路径但大小写不同，推到 Linux/Pages 会断链',
        })
        continue
      }
      add('dead-link', { ...base, resolvedPath: resolved, note: '目标不存在' })
    }
  }

  // ---- 6. 排序、截断、聚合 ----
  for (const def of ISSUE_TYPES) sortFindings(findings[def.key])

  const cappedFindings = {}
  const truncated = {}
  for (const def of ISSUE_TYPES) {
    cappedFindings[def.key] = findings[def.key].slice(0, maxDetails)
    truncated[def.key] = Math.max(0, findings[def.key].length - maxDetails)
  }

  const counts = Object.fromEntries(ISSUE_TYPES.map((def) => [def.key, findings[def.key].length]))
  const skillMdChars = units.map((unit) => unit.skillMdChars).sort((a, b) => a - b)
  const totalSkillMdChars = skillMdChars.reduce((sum, value) => sum + value, 0)
  const categories = [...allCategories].sort(codepointCompare).map((category) => {
    const skillCount = categorySkillCount.get(category) ?? 0
    const inCategory = (list) => list.filter((item) => item.category === category).length
    return {
      category,
      skills: skillCount,
      share: units.length > 0 ? round4(skillCount / units.length) : 0,
      shortSkillMd: inCategory(findings.shortSkillMd),
      deadLinks: inCategory(findings.deadLinks),
      frontmatterIssues: inCategory(findings.frontmatterMissing) + inCategory(findings.frontmatterInvalid),
    }
  })

  const aggregates = {
    skills: units.length,
    categories: allCategories.size,
    markdownFiles: mdFiles.length,
    links: linkStats,
    skillMd: {
      totalChars: totalSkillMdChars,
      avgChars: skillMdChars.length ? Math.round(totalSkillMdChars / skillMdChars.length) : 0,
      medianChars: median(skillMdChars),
      minChars: skillMdChars.length ? skillMdChars[0] : 0,
      maxChars: skillMdChars.length ? skillMdChars[skillMdChars.length - 1] : 0,
      shortThreshold,
    },
    issues: {
      deadLinks: counts.deadLinks,
      shortSkillMd: counts.shortSkillMd,
      missingSkillMd: counts.missingSkillMd,
      frontmatterMissing: counts.frontmatterMissing,
      frontmatterInvalid: counts.frontmatterInvalid,
      nameMismatch: counts.nameMismatch,
      duplicateNames: counts.duplicateNames,
      emptyCategories: counts.emptyCategories,
      orphanSkills: counts.orphanSkills,
      indexCountMismatch: counts.indexCountMismatch,
      caseMismatchLinks: counts.caseMismatchLinks,
      absolutePathLinks: counts.absolutePathLinks,
      outsideLibraryLinks: counts.outsideLibraryLinks,
      skillsWithIssues: unitIssueSet.size,
      cleanSkills: units.length - unitIssueSet.size,
    },
    scanSkipped: skipped,
  }

  const { score, grade, deductions, totalDeduction } = computeHealthScore(findings)
  const issueTypes = ISSUE_TYPES.map((def) => ({
    type: def.type,
    label: def.label,
    severity: def.severity,
    count: findings[def.key].length,
    deduction: round2(Math.min(def.weight.cap, def.weight.per * findings[def.key].length)),
    note: def.note,
  }))

  const health = {
    score,
    grade,
    totalDeduction,
    deductions,
    formula: 'score = max(0, 100 - Σ min(cap, per × issueCount))；单类扣分保留 2 位小数，总分保留 1 位小数；A≥95，B≥85，C≥70，D<70',
  }

  const source = index
    ? {
        indexProvided: true,
        indexVersion: index.version,
        indexGenerated: index.generated,
        indexDeclaredSkillCount: index.declaredSkillCount,
        indexEntries: index.entries.length,
        indexDuplicateContentGroups: index.duplicates.length,
        indexEntriesWithoutSkill: counts.missingSkillMd,
        unitsWithoutIndex: counts.orphanSkills,
      }
    : {
        indexProvided: false,
        indexVersion: null,
        indexGenerated: null,
        indexDeclaredSkillCount: null,
        indexEntries: 0,
        indexDuplicateContentGroups: 0,
        indexEntriesWithoutSkill: 0,
        unitsWithoutIndex: 0,
      }

  const issues = []
  for (const def of ISSUE_TYPES) {
    for (const finding of cappedFindings[def.key]) {
      issues.push({
        type: finding.type,
        label: finding.label,
        severity: finding.severity,
        category: finding.category ?? '',
        skill: finding.skill ?? '',
        file: finding.file ?? '',
        line: finding.line ?? null,
        target: finding.target ?? '',
        note: finding.note ?? '',
      })
    }
  }

  return {
    schema: 'skill-health-1',
    tool: { name: TOOL_NAME, version: TOOL_VERSION },
    generatedAt,
    mode: index ? 'index+scan' : 'scan-only',
    options: {
      shortThreshold,
      maxDetails,
      detailsCapped: Object.values(truncated).some((value) => value > 0),
    },
    source,
    health,
    aggregates,
    categories,
    issueTypes,
    findings: cappedFindings,
    truncated,
    issues,
  }
}

/** 统计目标存在性；大小写不一致单独返回，方便暴露 Windows/Linux 差异。 */
function inspectLocalTarget(rootAbs, relPath) {
  const segments = String(relPath ?? '').split('/').filter(Boolean)
  if (segments.length === 0) return 'ok'
  let current = rootAbs
  let caseMismatch = false
  for (const segment of segments) {
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      return 'not-found'
    }
    const exact = entries.find((entry) => entry.name === segment)
    if (exact) {
      current = path.join(current, segment)
      continue
    }
    const folded = entries.find((entry) => entry.name.toLowerCase() === segment.toLowerCase())
    if (!folded) return 'not-found'
    caseMismatch = true
    current = path.join(current, folded.name)
  }
  return caseMismatch ? 'case-mismatch' : 'ok'
}

function computeHealthScore(findings) {
  const deductions = []
  let totalDeduction = 0
  for (const def of ISSUE_TYPES) {
    const count = findings[def.key].length
    if (count === 0) continue
    const points = round2(Math.min(def.weight.cap, def.weight.per * count))
    if (points <= 0) continue
    totalDeduction += points
    deductions.push({ type: def.type, label: def.label, count, points })
  }
  const score = round1(Math.max(0, 100 - totalDeduction))
  const grade = score >= 95 ? 'A' : score >= 85 ? 'B' : score >= 70 ? 'C' : 'D'
  return { score, grade, deductions, totalDeduction: round2(totalDeduction) }
}

function sortFindings(list) {
  list.sort(
    (left, right) =>
      codepointCompare(left.file ?? '', right.file ?? '') ||
      (left.line ?? 0) - (right.line ?? 0) ||
      codepointCompare(left.target ?? '', right.target ?? '') ||
      codepointCompare(left.skill ?? '', right.skill ?? '') ||
      codepointCompare(left.note ?? '', right.note ?? ''),
  )
  return list
}

function median(sortedValues) {
  if (sortedValues.length === 0) return 0
  const middle = Math.floor(sortedValues.length / 2)
  return sortedValues.length % 2 === 1
    ? sortedValues[middle]
    : Math.round((sortedValues[middle - 1] + sortedValues[middle]) / 2)
}

function round1(value) {
  return Math.round(value * 10) / 10
}

function round2(value) {
  return Math.round(value * 100) / 100
}

function round4(value) {
  return Math.round(value * 10000) / 10000
}

export { ISSUE_BY_KEY }
