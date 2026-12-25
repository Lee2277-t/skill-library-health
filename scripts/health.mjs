#!/usr/bin/env node
// CLI 入口：只读扫描技能库，输出 JSON / Markdown / 单文件 HTML 看板。

import fs from 'node:fs'
import path from 'node:path'
import { analyzeLibrary } from '../src/checks.mjs'
import { renderDashboard } from '../src/html.mjs'
import { renderMarkdown } from '../src/report.mjs'
import { renderSarif } from '../src/sarif.mjs'
import { TOOL_NAME, TOOL_VERSION } from '../src/version.mjs'

class UsageError extends Error {}

const USAGE = `${TOOL_NAME} ${TOOL_VERSION} — 技能库只读健康看板

用法：
  node scripts/health.mjs --skills <技能库根目录> [选项]

必填：
  --skills <dir>        技能库根目录（只读扫描，不会写入任何被扫描文件）
可选：
  --index <file>        技能索引 JSON；省略则只做目录扫描（跳过索引一致性检查）
  --out <dir>           报告输出目录，默认 report（写 JSON + Markdown + HTML）
  --docs <dir>          额外输出静态站目录（写 index.html 与 .nojekyll，供 GitHub Pages）
  --sarif               额外输出 SARIF 2.1.0 文件（skill-health.sarif，供 GitHub Code Scanning）
  --short-threshold <n> SKILL.md 过短阈值（字符），默认 500
  --max-details <n>     每类问题最多输出多少条明细，默认 100（聚合数字不受影响）
  --now <iso>           固定生成时间（ISO 字符串），用于可复现对比
  -h, --help            显示本帮助
  -v, --version         显示版本

示例：
  node scripts/health.mjs --skills <技能库根目录> --index <技能索引.json> --out report --docs docs

检查项：技能/分类分布、SKILL.md 缺失与过短、相对引用断链、frontmatter 缺失/无效、
重复技能名、空分类、索引与磁盘双向差集、链接大小写不一致、绝对路径链接。
退出码：0 成功；1 运行错误；2 参数错误。
`

function parseArgs(argv) {
  const options = {
    skills: null,
    index: null,
    out: 'report',
    docs: null,
    sarif: false,
    shortThreshold: 500,
    maxDetails: 100,
    now: null,
    help: false,
    version: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    let key = arg
    let inlineValue = null
    if (arg.startsWith('--') && arg.includes('=')) {
      const split = arg.indexOf('=')
      key = arg.slice(0, split)
      inlineValue = arg.slice(split + 1)
    }
    const takeValue = () => {
      if (inlineValue != null) return inlineValue
      const next = argv[i + 1]
      if (next == null || next.startsWith('--')) throw new UsageError(`选项 ${key} 缺少取值`)
      i += 1
      return next
    }
    switch (key) {
      case '-h':
      case '--help':
        options.help = true
        break
      case '-v':
      case '--version':
        options.version = true
        break
      case '--skills':
        options.skills = takeValue()
        break
      case '--index':
        options.index = takeValue()
        break
      case '--out':
        options.out = takeValue()
        break
      case '--docs':
        options.docs = takeValue()
        break
      case '--sarif':
        options.sarif = true
        break
      case '--short-threshold':
        options.shortThreshold = parsePositiveInt(key, takeValue())
        break
      case '--max-details':
        options.maxDetails = parsePositiveInt(key, takeValue())
        break
      case '--now': {
        const value = takeValue()
        if (Number.isNaN(Date.parse(value))) throw new UsageError(`--now 不是合法的 ISO 时间：${value}`)
        options.now = new Date(value).toISOString()
        break
      }
      default:
        throw new UsageError(`未知选项：${arg}`)
    }
  }
  return options
}

function parsePositiveInt(name, raw) {
  const value = Number(raw)
  if (!Number.isInteger(value) || value <= 0) throw new UsageError(`${name} 必须是正整数，收到：${raw}`)
  return value
}

function displayPath(target) {
  const relative = path.relative(process.cwd(), target)
  if (relative === '' || relative.startsWith('..')) return target
  return relative.split(path.sep).join('/')
}

function writeFile(target, content) {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, content, 'utf8')
}

function main(argv) {
  const options = parseArgs(argv)
  if (options.help) {
    process.stdout.write(USAGE)
    return 0
  }
  if (options.version) {
    process.stdout.write(`${TOOL_NAME} ${TOOL_VERSION}\n`)
    return 0
  }
  if (!options.skills) throw new UsageError('缺少必填参数 --skills')
  if (!fs.existsSync(options.skills) || !fs.statSync(options.skills).isDirectory()) {
    throw new UsageError(`--skills 不是已存在的目录：${options.skills}`)
  }
  if (options.index && (!fs.existsSync(options.index) || !fs.statSync(options.index).isFile())) {
    throw new UsageError(`--index 不是已存在的文件：${options.index}`)
  }

  const health = analyzeLibrary({
    skillsRoot: options.skills,
    indexPath: options.index,
    shortThreshold: options.shortThreshold,
    maxDetails: options.maxDetails,
    now: options.now,
  })

  const outDir = path.resolve(options.out)
  const jsonPath = path.join(outDir, 'skill-health.json')
  const mdPath = path.join(outDir, 'report.md')
  const htmlPath = path.join(outDir, 'index.html')
  writeFile(jsonPath, `${JSON.stringify(health, null, 2)}\n`)
  writeFile(mdPath, renderMarkdown(health))
  writeFile(htmlPath, renderDashboard(health))

  const written = [jsonPath, mdPath, htmlPath]
  if (options.sarif) {
    const sarifPath = path.join(outDir, 'skill-health.sarif')
    writeFile(sarifPath, `${JSON.stringify(renderSarif(health), null, 2)}\n`)
    written.push(sarifPath)
  }
  if (options.docs) {
    const docsDir = path.resolve(options.docs)
    const docsHtml = path.join(docsDir, 'index.html')
    const docsNojekyll = path.join(docsDir, '.nojekyll')
    writeFile(docsHtml, renderDashboard(health))
    writeFile(docsNojekyll, '')
    written.push(docsHtml, docsNojekyll)
  }

  const issues = health.aggregates.issues
  const summary = [
    `[${TOOL_NAME}] 模式 ${health.mode} · 技能 ${health.aggregates.skills} 个 · 分类 ${health.aggregates.categories} 个 · Markdown ${health.aggregates.markdownFiles} 个`,
    `健康分 ${health.health.score} / 100（${health.health.grade}）`,
    `断链 ${issues.deadLinks} · 过短 ${issues.shortSkillMd} · 缺失 ${issues.missingSkillMd} · frontmatter ${issues.frontmatterMissing + issues.frontmatterInvalid} · 重名 ${issues.duplicateNames} · 空分类 ${issues.emptyCategories} · 未入索引 ${issues.orphanSkills}`,
    ...written.map((file) => `写入 ${displayPath(file)}`),
  ]
  process.stdout.write(`${summary.join('\n')}\n`)
  return 0
}

try {
  const code = main(process.argv.slice(2))
  process.exitCode = code
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`[${TOOL_NAME}] 参数错误：${error.message}\n\n${USAGE}`)
    process.exitCode = 2
  } else {
    process.stderr.write(`[${TOOL_NAME}] 运行错误：${error?.message ?? error}\n`)
    process.exitCode = 1
  }
}
