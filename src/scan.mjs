// 扫描层：只读发现技能单元（含 SKILL.md 的目录）、Markdown 文件与索引记录。
// 本模块只读文件，不写入任何被扫描的目录。

import fs from 'node:fs'
import path from 'node:path'

/** 扫描时直接跳过的目录名（顶层与任意层级）。 */
export const EXCLUDED_DIR_NAMES = new Set(['.git', '.github', 'node_modules', '_备份', '_整理记录', '.cache-upstream'])

/** 目录递归上限，防止异常深树把扫描拖死。 */
export const MAX_SCAN_DEPTH = 12

/** 分类目录名约定：两位数字开头，例如 `00-通用技能`。 */
export const CATEGORY_DIR_RE = /^\d{2}-/

export function toPosixPath(filePath) {
  // 不能按 path.sep 拆分：在 Linux（path.sep === '/'）上索引里的 Windows 反斜杠不会被替换，
  // 索引目录与磁盘相对路径就对不上，会误报「索引有记录但磁盘没有」+「磁盘有但索引没有」。
  // 反斜杠在 posix 文件名里几乎不出现，统一按字面量替换，两个平台结果一致。
  return String(filePath ?? '').replace(/\\/g, '/')
}

/** 把索引里的相对目录统一成 posix 形式（索引使用 Windows 反斜杠）。 */
export function normalizeIndexDir(dir) {
  return toPosixPath(String(dir ?? ''))
    .replace(/^\.\//, '')
    .replace(/\/+$/, '')
}

/**
 * 只读扫描技能库根目录。
 *
 * 返回：
 *   units    —— 技能单元（目录下存在 SKILL.md），按相对路径排序
 *   mdFiles  —— 所有 Markdown 文件（含未归属技能单元的根目录文档）
 *   skipped  —— 因排除/符号链接/深度上限而跳过的目录名统计
 */
export function scanSkillLibrary(rootDir) {
  const root = path.resolve(rootDir)
  const stat = fs.statSync(root)
  if (!stat.isDirectory()) throw new Error(`技能库根目录不是目录：${rootDir}`)

  const unitMap = new Map()
  const mdFiles = []
  const skipped = { excludedDirs: 0, symlinks: 0, tooDeep: 0 }

  function walk(absDir, relDir, depth) {
    let entries
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true })
    } catch (error) {
      throw new Error(`无法读取目录 ${relDir || '.'}：${error.message}`)
    }
    const hasSkillMd = entries.some((entry) => entry.isFile() && entry.name.toLowerCase() === 'skill.md')
    if (hasSkillMd) {
      unitMap.set(relDir === '' ? '.' : relDir, { rel: relDir === '' ? '.' : relDir, abs: absDir })
    }

    for (const entry of entries) {
      const childAbs = path.join(absDir, entry.name)
      const childRel = relDir === '' ? entry.name : `${relDir}/${entry.name}`
      if (entry.isSymbolicLink()) {
        skipped.symlinks += 1
        continue
      }
      if (entry.isDirectory()) {
        if (EXCLUDED_DIR_NAMES.has(entry.name)) {
          skipped.excludedDirs += 1
          continue
        }
        if (depth + 1 > MAX_SCAN_DEPTH) {
          skipped.tooDeep += 1
          continue
        }
        walk(childAbs, childRel, depth + 1)
        continue
      }
      if (entry.isFile() && /\.md$/i.test(entry.name)) {
        mdFiles.push({ rel: childRel, abs: childAbs })
      }
    }
  }

  walk(root, '', 0)

  const units = [...unitMap.values()]
    .map((unit) => {
      const rel = unit.rel === '.' ? '' : unit.rel
      const segments = rel === '' ? [] : rel.split('/')
      const top = segments[0] ?? ''
      return {
        rel,
        abs: unit.abs,
        folder: segments[segments.length - 1] ?? path.basename(root),
        category: CATEGORY_DIR_RE.test(top) ? top : '(未分类)',
        skillMdRel: rel === '' ? 'SKILL.md' : `${rel}/SKILL.md`,
        skillMdAbs: path.join(unit.abs, 'SKILL.md'),
      }
    })
    .sort((a, b) => codepointCompare(a.rel, b.rel))

  // Markdown 归属：优先归到最深的祖先技能单元，找不到则为根目录文档。
  const unitByDeepest = [...units].sort((a, b) => b.rel.length - a.rel.length)
  for (const md of mdFiles) {
    const owner = unitByDeepest.find(
      (unit) => unit.rel === '' || md.rel === unit.rel || md.rel.startsWith(`${unit.rel}/`),
    )
    md.unitRel = owner ? owner.rel : null
    md.category = owner ? owner.category : '(根目录)'
  }
  mdFiles.sort((a, b) => codepointCompare(a.rel, b.rel))

  const categoryDirs = listCategoryDirs(root)
  return { root, units, mdFiles, categoryDirs, skipped }
}

/** 列出顶层分类目录（两位数字开头），用于空分类检查。 */
export function listCategoryDirs(rootDir) {
  const entries = fs.readdirSync(rootDir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && CATEGORY_DIR_RE.test(entry.name))
    .map((entry) => entry.name)
    .sort(codepointCompare)
}

/**
 * 读取技能索引 JSON。
 * 只取健康检查需要的字段，**主动丢弃** `path` / `root` 等含本机绝对路径的字段。
 */
export function loadSkillIndex(indexPath) {
  const raw = fs.readFileSync(indexPath, 'utf8')
  let data
  try {
    data = JSON.parse(raw)
  } catch (error) {
    throw new Error(`技能索引不是合法 JSON：${error.message}`)
  }
  if (!data || typeof data !== 'object') throw new Error('技能索引顶层不是对象')
  const entries = Array.isArray(data.skills) ? data.skills : []
  const skills = entries
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => ({
      name: typeof entry.name === 'string' ? entry.name : '',
      folder: typeof entry.folder === 'string' ? entry.folder : '',
      category: typeof entry.category === 'string' ? entry.category : '',
      dir: normalizeIndexDir(entry.dir),
      descLen: Number.isFinite(entry.descLen) ? entry.descLen : null,
      files: Number.isFinite(entry.files) ? entry.files : null,
      hash: typeof entry.hash === 'string' ? entry.hash : null,
      hasRaw: Boolean(entry.hasRaw),
    }))
    .sort((a, b) => codepointCompare(a.dir, b.dir))
  return {
    version: typeof data.version === 'string' ? data.version : null,
    generated: typeof data.generated === 'string' ? data.generated : null,
    declaredSkillCount: Number.isFinite(data.skillCount) ? data.skillCount : null,
    entries: skills,
    duplicates: Array.isArray(data.duplicates) ? data.duplicates : [],
  }
}

/** 稳定排序用的码点比较（不依赖 locale）。 */
export function codepointCompare(a, b) {
  const left = String(a ?? '')
  const right = String(b ?? '')
  if (left === right) return 0
  return left < right ? -1 : 1
}
