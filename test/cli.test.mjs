import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.join(here, '..')
const cli = path.join(repoRoot, 'scripts', 'health.mjs')
const fixtureRoot = path.join(here, 'fixtures', 'mini')
const skillsRoot = path.join(fixtureRoot, 'skills')
const indexPath = path.join(fixtureRoot, 'index.json')

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', ...options })
}

function withTempDir(prefix, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  try {
    return fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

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

test('CLI --help：退出码 0，输出中文用法', () => {
  const result = runCli(['--help'])
  assert.equal(result.status, 0)
  assert.ok(result.stdout.includes('用法：'))
  assert.ok(result.stdout.includes('--skills'))
  assert.ok(result.stdout.includes('退出码'))
})

test('CLI --version：退出码 0', () => {
  const result = runCli(['--version'])
  assert.equal(result.status, 0)
  assert.match(result.stdout.trim(), /^skill-library-health \d+\.\d+\.\d+$/u)
})

test('CLI 参数错误：缺 --skills / 未知选项 / 目录不存在均返回 2', () => {
  const missing = runCli([])
  assert.equal(missing.status, 2)
  assert.ok(missing.stderr.includes('缺少必填参数 --skills'))

  const unknown = runCli(['--skills', skillsRoot, '--nope', '1'])
  assert.equal(unknown.status, 2)
  assert.ok(unknown.stderr.includes('未知选项'))

  const notFound = runCli(['--skills', path.join(os.tmpdir(), 'not-exist-skill-library-health')])
  assert.equal(notFound.status, 2)
})

test('CLI 真实运行 fixture：写出 JSON / Markdown / HTML / docs，且只读不改 fixture', () => {
  withTempDir('slh-cli-', (tmp) => {
    const before = hashTree(skillsRoot)
    const outDir = path.join(tmp, 'report')
    const docsDir = path.join(tmp, 'docs')
    const result = runCli([
      '--skills',
      skillsRoot,
      '--index',
      indexPath,
      '--out',
      outDir,
      '--docs',
      docsDir,
      '--now',
      '2026-01-01T00:00:00Z',
    ])
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.includes('健康分 81.5 / 100（C）'))
    assert.ok(result.stdout.includes('断链 4'))

    assert.ok(fs.existsSync(path.join(outDir, 'skill-health.json')))
    assert.ok(fs.existsSync(path.join(outDir, 'report.md')))
    assert.ok(fs.existsSync(path.join(outDir, 'index.html')))
    assert.ok(fs.existsSync(path.join(docsDir, 'index.html')))
    assert.ok(fs.existsSync(path.join(docsDir, '.nojekyll')))

    const health = JSON.parse(fs.readFileSync(path.join(outDir, 'skill-health.json'), 'utf8'))
    assert.equal(health.schema, 'skill-health-1')
    assert.equal(health.generatedAt, '2026-01-01T00:00:00.000Z')
    assert.equal(health.aggregates.skills, 8)
    assert.ok(health.grade !== undefined || health.health.grade === 'C')

    const markdown = fs.readFileSync(path.join(outDir, 'report.md'), 'utf8')
    assert.ok(markdown.includes('# 技能库健康报告'))
    const html = fs.readFileSync(path.join(docsDir, 'index.html'), 'utf8')
    assert.ok(html.includes('技能库健康看板'))

    assert.equal(hashTree(skillsRoot), before, 'CLI 不得改动被扫描的技能库')
  })
})

test('CLI 可复现：两次运行聚合数字一致（时间戳除外）', () => {
  withTempDir('slh-repeat-', (tmp) => {
    const args = (outDir) => ['--skills', skillsRoot, '--index', indexPath, '--out', outDir]
    const firstOut = path.join(tmp, 'a')
    const secondOut = path.join(tmp, 'b')
    assert.equal(runCli(args(firstOut)).status, 0)
    assert.equal(runCli(args(secondOut)).status, 0)

    const first = JSON.parse(fs.readFileSync(path.join(firstOut, 'skill-health.json'), 'utf8'))
    const second = JSON.parse(fs.readFileSync(path.join(secondOut, 'skill-health.json'), 'utf8'))
    assert.notEqual(first.generatedAt, undefined)
    assert.deepEqual(second.aggregates, first.aggregates)
    assert.deepEqual(second.health, first.health)
    assert.deepEqual(second.categories, first.categories)
    assert.deepEqual(second.issueTypes, first.issueTypes)
    assert.deepEqual(second.findings, first.findings)
  })
})

test('CLI 固定时间：两次产物 JSON 完全一致', () => {
  withTempDir('slh-fixed-', (tmp) => {
    const make = (outDir) =>
      ['--skills', skillsRoot, '--index', indexPath, '--out', outDir, '--now', '2026-01-01T00:00:00Z']
    assert.equal(runCli(make(path.join(tmp, 'a'))).status, 0)
    assert.equal(runCli(make(path.join(tmp, 'b'))).status, 0)
    const first = fs.readFileSync(path.join(tmp, 'a', 'skill-health.json'), 'utf8')
    const second = fs.readFileSync(path.join(tmp, 'b', 'skill-health.json'), 'utf8')
    assert.equal(second, first)
    const firstHtml = fs.readFileSync(path.join(tmp, 'a', 'index.html'), 'utf8')
    const secondHtml = fs.readFileSync(path.join(tmp, 'b', 'index.html'), 'utf8')
    assert.equal(secondHtml, firstHtml)
  })
})
