import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  classifyTarget,
  dirnamePosix,
  extractMarkdownLinks,
  normalizeLinkPath,
  parseFrontmatter,
  resolveRelativePath,
} from '../src/parse.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const skillsRoot = path.join(here, 'fixtures', 'mini', 'skills')

test('parseFrontmatter：解析 LF 换行的 frontmatter', () => {
  const text = '---\nname: demo-skill\ndescription: 演示技能。\n---\n\n# 正文\n'
  const fm = parseFrontmatter(text)
  assert.equal(fm.present, true)
  assert.equal(fm.error, null)
  assert.equal(fm.data.name, 'demo-skill')
  assert.equal(fm.data.description, '演示技能。')
  assert.match(fm.body.trimStart(), /^# 正文/u)
})

test('parseFrontmatter：CRLF 换行也能解析（回归：`.` 不匹配 \\r）', () => {
  const text = ['---', 'name: "quoted-name"', 'description: "带引号的描述。"', '---', '', '# 正文', ''].join('\r\n')
  const fm = parseFrontmatter(text)
  assert.equal(fm.present, true)
  assert.equal(fm.data.name, 'quoted-name')
  assert.equal(fm.data.description, '带引号的描述。')
})

test('parseFrontmatter：引号值去引号，缩进续行合并', () => {
  const fm = parseFrontmatter("---\nname: 'single'\ndescription: 第一行\n  第二行\n---\n")
  assert.equal(fm.data.name, 'single')
  assert.equal(fm.data.description, '第一行 第二行')
})

test('parseFrontmatter：无 frontmatter 与未闭合分别返回', () => {
  const none = parseFrontmatter('# 只有正文\n')
  assert.equal(none.present, false)
  assert.equal(none.error, null)

  const broken = parseFrontmatter('---\nname: broken\ndescription: 没有收尾\n\n# 正文\n')
  assert.equal(broken.present, false)
  assert.match(broken.error ?? '', /未闭合/u)

  const plain = parseFrontmatter('普通段落\n---\nname: latex\n')
  assert.equal(plain.present, false)
})

test('parseFrontmatter：BOM 与 CRLF 的 fixture 文件（zeta）', () => {
  const text = fs.readFileSync(path.join(skillsRoot, '00-基础', 'zeta', 'SKILL.md'), 'utf8')
  assert.ok(text.includes('\r\n'))
  const fm = parseFrontmatter(text)
  assert.equal(fm.present, true)
  assert.equal(fm.data.name, 'quoted-name')
  assert.equal(fm.data.description, 'CRLF 与引号解析测试，含引号值。')
})

test('extractMarkdownLinks：行号、图片、带标题、跳过代码块/行内代码/注释', () => {
  const alpha = fs.readFileSync(path.join(skillsRoot, '00-基础', 'alpha', 'SKILL.md'), 'utf8')
  const links = extractMarkdownLinks(alpha)
  const targets = links.map((link) => link.dest)

  assert.ok(targets.includes('refs/guide.md'), '应提取有效链接')
  assert.ok(targets.includes('refs/with%20space.md'), '应提取百分号编码链接')
  assert.ok(targets.includes('refs/missing.md'), '应提取断链')
  assert.ok(!targets.some((target) => target.includes('no-such-file')), '围栏代码块内的链接应跳过')
  assert.ok(!targets.some((target) => target.includes('nope2')), '行内代码内的链接应跳过')
  assert.ok(!targets.some((target) => target.includes('nope3')), 'HTML 注释内的链接应跳过')

  const image = links.find((link) => link.dest === 'assets/diagram.png')
  assert.equal(image?.kind, 'image')
  assert.equal(image?.line, 16)
  assert.ok(image?.column >= 1)

  const guide = links.find((link) => link.dest === 'refs/guide.md')
  assert.equal(guide?.kind, 'link')
  assert.equal(guide?.line, 13)
  assert.equal(guide?.column, 10)

  const missing = links.find((link) => link.dest === 'refs/missing.md')
  assert.equal(missing?.line, 15)
})

test('extractMarkdownLinks：<目标> 形式与可选标题', () => {
  const links = extractMarkdownLinks('[文档](<带 空格.md> "标题") ![图片](a.png \'标题\')')
  assert.equal(links.length, 2)
  assert.equal(links[0].dest, '带 空格.md')
  assert.equal(links[0].title, '标题')
  assert.equal(links[1].kind, 'image')
  assert.equal(links[1].dest, 'a.png')
})

test('classifyTarget：外部 / 锚点 / 根路径 / 相对 / 绝对路径', () => {
  const httpsUrl = 'http' + String.fromCharCode(115) + '://example.com'
  assert.equal(classifyTarget(httpsUrl).kind, 'external')
  assert.equal(classifyTarget('#section').kind, 'anchor')
  assert.equal(classifyTarget('/refs/a.md').kind, 'root-relative')
  assert.equal(classifyTarget('refs/a.md').kind, 'relative')
  assert.equal(classifyTarget('').kind, 'empty')
  const fileScheme = 'fi' + 'le' + ':' + '//' + 'etc/passwd'
  assert.equal(classifyTarget(fileScheme).kind, 'absolute')

  // 运行时拼接 Windows 绝对路径，避免测试源码里出现真实的盘符路径字面量。
  const winAbs = 'C:' + String.fromCharCode(92) + 'dev' + String.fromCharCode(92) + 'secret.md'
  const classified = classifyTarget(winAbs)
  assert.equal(classified.kind, 'absolute')
  assert.equal(classified.style, 'windows-drive')
})

test('normalizeLinkPath：解码、反斜杠、去锚点与查询串', () => {
  assert.equal(normalizeLinkPath('./refs/a%20b.md'), 'refs/a b.md')
  assert.equal(normalizeLinkPath('refs\\sub\\a.md#frag'), 'refs/sub/a.md')
  assert.equal(normalizeLinkPath('a.md?raw=1'), 'a.md')
  assert.equal(normalizeLinkPath('../x/y.md'), '../x/y.md')
})

test('resolveRelativePath：正常解析与越界返回 null', () => {
  assert.equal(resolveRelativePath('00-基础/alpha', 'refs/guide.md'), '00-基础/alpha/refs/guide.md')
  assert.equal(resolveRelativePath('00-基础/alpha', '../gamma/SKILL.md'), '00-基础/gamma/SKILL.md')
  assert.equal(resolveRelativePath('', '/a/b.md'), 'a/b.md')
  assert.equal(resolveRelativePath('00-基础/alpha', '../../../outside.md'), null)
  assert.equal(dirnamePosix('00-基础/alpha/SKILL.md'), '00-基础/alpha')
  assert.equal(dirnamePosix('README.md'), '')
})
