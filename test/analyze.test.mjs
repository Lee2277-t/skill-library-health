import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { analyzeLibrary } from '../src/checks.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const fixtureRoot = path.join(here, 'fixtures', 'mini')
const skillsRoot = path.join(fixtureRoot, 'skills')
const indexPath = path.join(fixtureRoot, 'index.json')
const FIXED_NOW = '2026-01-01T00:00:00.000Z'

function analyzeFixture(overrides = {}) {
  return analyzeLibrary({ skillsRoot, indexPath, now: FIXED_NOW, ...overrides })
}

/** 统计目录树的文件名 + 内容哈希，用于证明扫描是只读的。 */
function hashTree(rootDir) {
  const entries = []
  function walk(dir, rel) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(abs, childRel)
      else if (entry.isFile()) {
        entries.push(`${childRel}:${crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex')}`)
      }
    }
  }
  walk(rootDir, '')
  return entries.join('\n')
}

function withTempDir(prefix, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  try {
    return fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

function writeSkill(root, rel, content) {
  const target = path.join(root, rel)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, content, 'utf8')
}

test('聚合：fixture 的核心数字与健康分', () => {
  const health = analyzeFixture()
  assert.equal(health.schema, 'skill-health-1')
  assert.equal(health.tool.name, 'skill-library-health')
  assert.equal(health.mode, 'index+scan')
  assert.equal(health.generatedAt, FIXED_NOW)

  assert.equal(health.aggregates.skills, 8)
  assert.equal(health.aggregates.categories, 2)
  assert.equal(health.aggregates.markdownFiles, 11)
  assert.deepEqual(health.aggregates.links, {
    total: 11,
    local: 9,
    external: 1,
    anchor: 1,
    empty: 0,
    absolute: 0,
    image: 1,
  })
  assert.equal(health.aggregates.skillMd.minChars, 71)

  assert.deepEqual(health.aggregates.issues, {
    deadLinks: 4,
    shortSkillMd: 1,
    missingSkillMd: 1,
    frontmatterMissing: 1,
    frontmatterInvalid: 1,
    nameMismatch: 0,
    duplicateNames: 1,
    emptyCategories: 1,
    orphanSkills: 1,
    indexCountMismatch: 1,
    caseMismatchLinks: 1,
    absolutePathLinks: 0,
    outsideLibraryLinks: 1,
    skillsWithIssues: 7,
    cleanSkills: 1,
  })

  assert.equal(health.health.score, 81.5)
  assert.equal(health.health.grade, 'C')
  assert.equal(health.health.totalDeduction, 18.5)
  assert.equal(health.source.indexEntries, 8)
  assert.equal(health.source.indexDeclaredSkillCount, 9)
})

test('聚合：分类分布与逐类问题数', () => {
  const health = analyzeFixture()
  const base = health.categories.find((item) => item.category === '00-基础')
  const empty = health.categories.find((item) => item.category === '01-空分类')
  assert.equal(base.skills, 8)
  assert.equal(base.share, 1)
  assert.equal(base.shortSkillMd, 1)
  assert.equal(base.deadLinks, 3) // 第 4 条断链在根目录 README，不计入分类
  assert.equal(base.frontmatterIssues, 2)
  assert.equal(empty.skills, 0)
})

test('断链明细：带 file:line 与目标，根目录文档单独归属', () => {
  const health = analyzeFixture()
  const dead = health.findings.deadLinks
  assert.equal(dead.length, 4)

  const missingFile = dead.find((item) => item.target === 'refs/missing.md')
  assert.equal(missingFile?.file, '00-基础/alpha/SKILL.md')
  assert.equal(missingFile?.line, 15)
  assert.equal(missingFile?.skill, '00-基础/alpha')
  assert.equal(missingFile?.note, '目标不存在')

  const image = dead.find((item) => item.target === 'assets/diagram.png')
  assert.equal(image?.form, 'image')

  const rootDoc = dead.find((item) => item.file === 'README.md')
  assert.equal(rootDoc?.skill, '(根目录文档)')
  assert.equal(rootDoc?.target, 'ghost.md')
})

test('扫描是只读的：分析前后 fixture 目录哈希一致', () => {
  const before = hashTree(skillsRoot)
  analyzeFixture()
  analyzeFixture({ maxDetails: 3 })
  const after = hashTree(skillsRoot)
  assert.equal(after, before)
})

test('可复现：同一输入两次分析结果完全一致', () => {
  const first = analyzeFixture()
  const second = analyzeFixture()
  assert.deepEqual(second, first)
})

test('短文本阈值可调：阈值 50 时不再报告过短', () => {
  const health = analyzeFixture({ shortThreshold: 50 })
  assert.equal(health.aggregates.issues.shortSkillMd, 0)
  assert.equal(health.aggregates.skillMd.shortThreshold, 50)
})

test('明细截断：maxDetails 只影响明细，不影响聚合数字', () => {
  const health = analyzeFixture({ maxDetails: 1 })
  assert.equal(health.findings.deadLinks.length, 1)
  assert.equal(health.truncated.deadLinks, 3)
  assert.equal(health.aggregates.issues.deadLinks, 4)
  assert.equal(health.options.detailsCapped, true)
  const deadType = health.issueTypes.find((item) => item.type === 'dead-link')
  assert.equal(deadType?.count, 4)
})

test('纯扫描模式：不提供索引时跳过索引一致性检查', () => {
  const health = analyzeLibrary({ skillsRoot, now: FIXED_NOW })
  assert.equal(health.mode, 'scan-only')
  assert.equal(health.source.indexProvided, false)
  assert.equal(health.aggregates.issues.missingSkillMd, 0)
  assert.equal(health.aggregates.issues.orphanSkills, 0)
  assert.equal(health.aggregates.issues.indexCountMismatch, 0)
  assert.equal(health.aggregates.skills, 8)
  assert.equal(health.aggregates.issues.deadLinks, 4)
})

test('绝对路径链接：运行时构造 Windows 绝对路径，被识别且不进入产物', () => {
  withTempDir('slh-abs-', (tmp) => {
    const root = path.join(tmp, 'skills')
    const winAbs = 'C:' + String.fromCharCode(92) + 'dev' + String.fromCharCode(92) + 'secret.md'
    writeSkill(
      root,
      '00-基础/abs-link/SKILL.md',
      ['---', 'name: abs-link', 'description: 绝对路径测试。', '---', '', `[本机文件](${winAbs})`, ''].join('\n'),
    )
    const health = analyzeLibrary({ skillsRoot: root, now: FIXED_NOW })
    assert.equal(health.aggregates.issues.absolutePathLinks, 1)
    const finding = health.findings.absolutePathLinks[0]
    assert.equal(finding.target, winAbs)
    assert.equal(finding.line, 6)
    assert.equal(finding.targetStyle, 'windows-drive')
  })
})

test('HTML 转义素材：恶意技能名与分类进入分析结果（渲染层另行断言）', () => {
  withTempDir('slh-escape-', (tmp) => {
    const root = path.join(tmp, 'skills')
    const maliciousName = '<script>alert(1)</script>'
    const maliciousCategory = '<img src=x onerror=alert(1)>'
    writeSkill(
      root,
      '00-基础/evil/SKILL.md',
      ['---', 'name: evil', 'description: 转义测试。', '---', '', '正文内容。', ''].join('\n'),
    )
    const index = {
      version: '1.0.0',
      generated: '2026-01-02T03:04:05',
      skillCount: 1,
      skills: [
        {
          name: maliciousName,
          folder: 'evil',
          category: maliciousCategory,
          dir: '00-基础\\evil',
          description: 'SECRET_TOKEN_EVIL',
          descLen: 18,
          hash: 'A'.repeat(64),
          files: 1,
          hasRaw: true,
        },
      ],
      duplicates: [],
    }
    fs.writeFileSync(path.join(tmp, 'index.json'), JSON.stringify(index), 'utf8')

    const health = analyzeLibrary({ skillsRoot: root, indexPath: path.join(tmp, 'index.json'), now: FIXED_NOW })
    assert.equal(health.aggregates.issues.nameMismatch, 1)
    assert.equal(health.findings.nameMismatch[0].indexName, maliciousName)
    assert.ok(health.findings.emptyCategories.some((item) => item.category === maliciousCategory))
  })
})
