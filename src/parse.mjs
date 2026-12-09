// 解析层：frontmatter 与 Markdown 链接提取。
// 轻量自研解析，不追求完整 CommonMark / YAML 覆盖；边界见 README「口径与边界」。

const BOM = '\uFEFF'

/** 去掉 UTF-8 BOM。 */
export function stripBom(text) {
  return text.charCodeAt(0) === BOM.charCodeAt(0) ? text.slice(1) : text
}

/**
 * 把 CRLF / CR 统一成 LF。
 * 字符数统计必须与检出时的换行风格无关：同一个文件在 Windows（core.autocrlf=true 检出 CRLF）
 * 和 Linux（检出 LF）上必须得到同一个数字。
 */
export function normalizeEol(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n')
}

/**
 * 解析 SKILL.md 顶部的 YAML frontmatter。
 *
 * 返回：
 *   present  —— 是否存在合法的 `---` 包围块
 *   raw      —— frontmatter 原文
 *   data     —— 浅层键值解析结果（支持单行、引号值、缩进续行、布尔/数组的粗解析）
 *   body     —— frontmatter 之后的正文
 *   error    —— 结构错误（如未闭合）说明；存在时 present 为 false
 */
export function parseFrontmatter(text) {
  const src = stripBom(String(text ?? ''))
  const result = { present: false, raw: '', data: {}, body: src, error: null }
  if (!src.startsWith('---')) return result

  const lines = src.split('\n')
  if (lines[0].trim() !== '---') return result

  let end = -1
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i].trim()
    if (line === '---' || line === '...') {
      end = i
      break
    }
  }
  if (end === -1) {
    result.error = 'frontmatter 未闭合（缺少收尾的 ---）'
    return result
  }

  result.present = true
  result.raw = lines.slice(1, end).join('\n')
  result.body = lines.slice(end + 1).join('\n')
  result.data = parseShallowYaml(result.raw)
  return result
}

/** 只解析一层 key: value；缩进续行合并进上一个键。 */
function parseShallowYaml(raw) {
  const data = {}
  let currentKey = null
  for (const rawLine of raw.split(/\r?\n/)) {
    // 先去掉行尾 \r：JS 正则的 `.` 不匹配 \r，带 CRLF 的值会匹配失败。
    const line = rawLine.replace(/\r$/, '')
    if (line.trim() === '' || /^\s*#/.test(line)) continue
    const match = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(line)
    if (match) {
      currentKey = match[1]
      data[currentKey] = normalizeYamlValue(match[2])
      continue
    }
    if (currentKey && /^\s+\S/.test(line)) {
      const extra = line.trim()
      data[currentKey] = [data[currentKey], extra].filter((part) => part !== '' && part != null).join(' ')
    }
  }
  return data
}

/** 去掉成对引号；解析裸布尔/null 与简单行内数组。 */
function normalizeYamlValue(value) {
  const raw = String(value ?? '').trim()
  if (raw === '') return ''
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    return raw.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
  }
  if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) {
    return raw.slice(1, -1).replace(/''/g, "'")
  }
  if (raw === 'true') return true
  if (raw === 'false') return false
  if (raw === 'null' || raw === '~') return null
  if (raw.startsWith('[') && raw.endsWith(']')) {
    return raw
      .slice(1, -1)
      .split(',')
      .map((part) => normalizeYamlValue(part))
      .filter((part) => part !== '')
  }
  return raw
}

/**
 * 提取 Markdown 行内链接与图片引用，附带 1 起始的行号/列号。
 *
 * 会跳过：围栏代码块（``` / ~~~）、行内代码、HTML 注释。
 * 不处理：引用式链接定义（`[ref]: target`）、自动链接（尖括号 URL）、裸 URL。
 */
export function extractMarkdownLinks(text) {
  const src = stripBom(String(text ?? ''))
  const lines = src.split('\n')
  const found = []
  let fence = null
  const commentState = { inComment: false }

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1
    const line = lines[i].replace(/\r$/, '')

    const fenceMatch = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence.char && fenceMatch[1].length >= fence.length) {
        fence = null
      }
      continue
    }
    if (fenceMatch) {
      fence = { char: fenceMatch[1][0], length: fenceMatch[1].length }
      continue
    }

    const withoutComments = maskHtmlComments(line, commentState)
    const masked = maskInlineCode(withoutComments)
    const linkRe = /(!?)\[([^\]]*)\]\(([^)]*)\)/g
    let match
    while ((match = linkRe.exec(masked)) !== null) {
      const parsed = splitLinkDestination(match[3])
      if (!parsed) continue
      found.push({
        line: lineNo,
        column: match.index + 1,
        kind: match[1] === '!' ? 'image' : 'link',
        text: match[2],
        dest: parsed.dest,
        title: parsed.title,
        raw: match[0],
      })
    }
  }
  return found
}

/** 把 `<!-- … -->` 的内容替换为等长空格（保留列号），支持跨行状态。 */
function maskHtmlComments(line, state) {
  let out = line
  let index = 0
  while (index < out.length) {
    if (state.inComment) {
      const end = out.indexOf('-->', index)
      if (end === -1) {
        return out.slice(0, index) + ' '.repeat(Math.max(0, out.length - index))
      }
      const maskLen = end + 3 - index
      out = out.slice(0, index) + ' '.repeat(maskLen) + out.slice(end + 3)
      index = end + 3
      state.inComment = false
      continue
    }
    const start = out.indexOf('<!--', index)
    if (start === -1) break
    const end = out.indexOf('-->', start + 4)
    if (end === -1) {
      out = out.slice(0, start) + ' '.repeat(out.length - start)
      state.inComment = true
      return out
    }
    const maskLen = end + 3 - start
    out = out.slice(0, start) + ' '.repeat(maskLen) + out.slice(end + 3)
    index = end + 3
  }
  return out
}

/** 行内代码替换为等长空格（保留列号）。 */
function maskInlineCode(line) {
  return line.replace(/(`+)([\s\S]*?)\1/g, (whole) => ' '.repeat(whole.length))
}

/** 拆出 `](…)` 里的目标路径与可选标题。 */
export function splitLinkDestination(content) {
  const raw = String(content ?? '').trim()
  if (raw === '') return null
  if (raw.startsWith('<')) {
    const close = raw.indexOf('>')
    if (close === -1) return null
    return { dest: raw.slice(1, close).trim(), title: stripQuotes(raw.slice(close + 1).trim()) }
  }
  const match = /^(\S+)(?:\s+("([^"]*)"|'([^']*)'|\(([^)]*)\)))?$/.exec(raw)
  if (match) {
    return { dest: match[1], title: match[3] ?? match[4] ?? match[5] ?? '' }
  }
  return { dest: raw.split(/\s+/)[0], title: '' }
}

/** 去掉标题两端的成对引号/圆括号。 */
function stripQuotes(value) {
  const text = String(value ?? '').trim()
  if (text.length < 2) return text
  const pairs = [
    ['"', '"'],
    ["'", "'"],
    ['(', ')'],
  ]
  for (const [open, close] of pairs) {
    if (text.startsWith(open) && text.endsWith(close)) return text.slice(1, -1).trim()
  }
  return text
}

/**
 * 给链接目标分类（不访问文件系统）。
 * kind: external | anchor | empty | absolute | root-relative | relative
 */
export function classifyTarget(dest) {
  const target = String(dest ?? '').trim()
  if (target === '') return { kind: 'empty' }
  if (target.startsWith('#')) return { kind: 'anchor' }
  // Windows 盘符前缀（字母 + 冒号 + 斜杠）必须先于 URL scheme 判断，否则会被当成协议名。
  if (/^[A-Za-z]:[\\/]/.test(target)) return { kind: 'absolute', style: 'windows-drive' }
  if (target.startsWith('\\\\')) return { kind: 'absolute', style: 'unc' }
  if (target.startsWith('//')) return { kind: 'external', scheme: 'protocol-relative' }

  const schemeMatch = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(target)
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase()
    if (scheme === 'file') return { kind: 'absolute', style: 'file-scheme' }
    return { kind: 'external', scheme }
  }
  if (target.startsWith('/')) return { kind: 'root-relative' }
  return { kind: 'relative' }
}

/** 统一链接目标：URL 解码、反斜杠转斜杠、去掉查询串与锚点。 */
export function normalizeLinkPath(dest) {
  let target = String(dest ?? '').trim()
  try {
    target = decodeURIComponent(target)
  } catch {
    // 非法百分号编码按原文处理
  }
  target = target.replace(/\\/g, '/')
  const hash = target.indexOf('#')
  if (hash !== -1) target = target.slice(0, hash)
  const query = target.indexOf('?')
  if (query !== -1) target = target.slice(0, query)
  return target.replace(/^\.\//, '')
}

/**
 * 把相对目标解析成技能库根目录下的相对路径（posix 风格）。
 * 返回 null 表示越出技能库根目录（例如 `../../x`）。
 */
export function resolveRelativePath(fromDir, target) {
  const stack = fromDir === '' ? [] : fromDir.split('/').filter(Boolean)
  for (const segment of String(target ?? '').split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (stack.length === 0) return null
      stack.pop()
      continue
    }
    stack.push(segment)
  }
  return stack.join('/')
}

/** 取相对 posix 路径的目录部分。 */
export function dirnamePosix(relPath) {
  const index = String(relPath ?? '').lastIndexOf('/')
  return index === -1 ? '' : relPath.slice(0, index)
}
