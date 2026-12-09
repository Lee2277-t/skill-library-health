import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { analyzeLibrary } from '../src/checks.mjs'
import { embedJson, escapeHtml, renderDashboard } from '../src/html.mjs'
import { renderMarkdown } from '../src/report.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const fixtureRoot = path.join(here, 'fixtures', 'mini')
const skillsRoot = path.join(fixtureRoot, 'skills')
const indexPath = path.join(fixtureRoot, 'index.json')
const FIXED_NOW = '2026-01-01T00:00:00.000Z'

const ABS_RE = /[A-Za-z]:[\\/][^\s`'"]+|\/mnt\/|\/home\/|\/Users\//g

function fixtureHealth() {
  return analyzeLibrary({ skillsRoot, indexPath, now: FIXED_NOW })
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

/** 从看板 HTML 里取回内联 JSON，验证可被浏览器解析。 */
function extractEmbeddedJson(html) {
  const match = /<script type="application\/json" id="health-data">([\s\S]*?)<\/script>/u.exec(html)
  assert.ok(match, '看板应包含内联 JSON 数据块')
  return JSON.parse(match[1])
}

test('escapeHtml：转义五类 HTML 特殊字符', () => {
  assert.equal(escapeHtml(`<script>&"'`), '&lt;script&gt;&amp;&quot;&#39;')
  assert.equal(escapeHtml(null), '')
  assert.equal(escapeHtml('普通文本'), '普通文本')
})

test('embedJson：转义 < > 与行分隔符，防止 </script> 提前闭合', () => {
  const embedded = embedJson({ name: '</script><script>alert(1)</script>', line: '\u2028\u2029' })
  assert.ok(!embedded.includes('</script>'))
  assert.ok(embedded.includes('\\u003c/script\\u003e'))
  assert.ok(embedded.includes('\\u2028'))
  assert.ok(embedded.includes('\\u2029'))
  assert.deepEqual(JSON.parse(embedded), { name: '</script><script>alert(1)</script>', line: '\u2028\u2029' })
})

test('Markdown 报告：含中文分节、关键数字与复现命令，无本机绝对路径', () => {
  const health = fixtureHealth()
  const markdown = renderMarkdown(health)
  assert.match(markdown, /# 技能库健康报告/u)
  assert.match(markdown, /## 1\. 总览/u)
  assert.match(markdown, /## 2\. 健康分/u)
  assert.match(markdown, /## 5\. 问题明细/u)
  assert.match(markdown, /## 6\. 口径与边界/u)
  assert.match(markdown, /## 7\. 复现/u)
  assert.ok(markdown.includes(`| 技能总数 | 8 |`))
  assert.ok(markdown.includes('81.5 / 100（等级 C）'))
  assert.ok(markdown.includes('node scripts/health.mjs'))
  assert.ok(markdown.includes('相对引用断链'))
  assert.equal((markdown.match(ABS_RE) ?? []).filter((hit) => !/^https?:/i.test(hit)).length, 0)
  assert.ok(!markdown.includes('SECRET_TOKEN'), '报告不得包含索引里的 description 原文')
})

test('看板 HTML：离线单文件、零外部请求、含内联数据与筛选控件', () => {
  const health = fixtureHealth()
  const html = renderDashboard(health)

  for (const pattern of [
    /https?:\/\//u,
    /<script[^>]+\bsrc\s*=/iu,
    /<link\b/iu,
    /<img[^>]+\bsrc\s*=/iu,
    /\bfetch\s*\(/u,
    /XMLHttpRequest/u,
    /@import/u,
    /url\s*\(\s*['"]?https?:/iu,
  ]) {
    assert.equal(pattern.test(html), false, `看板不应出现外部请求来源：${pattern}`)
  }

  assert.ok(html.includes('技能库健康看板'))
  assert.ok(html.includes('id="filter-type"'))
  assert.ok(html.includes('id="filter-category"'))
  assert.ok(html.includes('id="filter-severity"'))
  assert.ok(html.includes('id="filter-query"'))
  assert.ok(html.includes('id="filter-reset"'))
  assert.ok(html.includes('id="detail-rows"'))
  assert.ok(html.includes('81.5'))

  const embedded = extractEmbeddedJson(html)
  assert.equal(embedded.schema, 'skill-health-1')
  assert.deepEqual(embedded.aggregates, health.aggregates)
  assert.equal(embedded.issues.length, health.issues.length)
})

test('看板 HTML：恶意技能名/分类被转义，原始标签不出现', () => {
  withTempDir('slh-render-escape-', (tmp) => {
    const root = path.join(tmp, 'skills')
    const maliciousName = '<script>alert(1)</script>'
    const maliciousCategory = '<img src=x onerror=alert(1)>'
    writeSkill(
      root,
      '00-基础/evil/SKILL.md',
      ['---', 'name: evil', 'description: 转义测试。', '---', '', '正文内容。', ''].join('\n'),
    )
    const indexPath = path.join(tmp, 'index.json')
    fs.writeFileSync(
      indexPath,
      JSON.stringify({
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
      }),
      'utf8',
    )

    const health = analyzeLibrary({ skillsRoot: root, indexPath, now: FIXED_NOW })
    const html = renderDashboard(health)
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), '分类名应被 HTML 转义')
    assert.equal(html.includes('<img src=x onerror=alert(1)>'), false, '原始注入标签不得出现')
    assert.equal(html.includes('<script>alert(1)</script>'), false, '原始脚本标签不得出现')

    // 内联 JSON 中的尖括号必须是 Unicode 转义。
    assert.ok(html.includes('\\u003cscript\\u003ealert(1)\\u003c/script\\u003e'))
    const embedded = extractEmbeddedJson(html)
    assert.equal(embedded.aggregates.issues.nameMismatch, 1)
  })
})

test('看板 HTML 与 Markdown：fixture 产物不含本机绝对路径', () => {
  const health = fixtureHealth()
  const html = renderDashboard(health)
  const markdown = renderMarkdown(health)
  const json = JSON.stringify(health)
  const absHits = [json, markdown, html]
    .flatMap((text) => text.match(ABS_RE) ?? [])
    .filter((hit) => !/^https?:/i.test(hit))
  assert.deepEqual(absHits, [])
})
