import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const cli = path.join(root, 'scripts', 'health.mjs')

test('--sarif emits valid SARIF 2.1.0 file with dead-link result', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slh-sarif-'))
  try {
    const skills = path.join(tmp, 'skills')
    const out = path.join(tmp, 'out')
    const sdir = path.join(skills, 'cat', 'demo-skill')
    fs.mkdirSync(sdir, { recursive: true })
    fs.writeFileSync(path.join(sdir, 'SKILL.md'), '---\nname: demo-skill\ndescription: demo\n---\n\nSee [missing](nope.md).\n', 'utf8')
    const res = spawnSync(process.execPath, [cli, '--skills', skills, '--out', out, '--sarif'], { encoding: 'utf8' })
    assert.equal(res.status, 0, res.stderr)
    const sarifPath = path.join(out, 'skill-health.sarif')
    assert.equal(fs.existsSync(sarifPath), true)
    const sarif = JSON.parse(fs.readFileSync(sarifPath, 'utf8'))
    assert.equal(sarif.version, '2.1.0')
    assert.equal(sarif.runs[0].tool.driver.name, 'skill-library-health')
    assert.ok(sarif.runs[0].results.some((r) => r.ruleId === 'skill-health/dead-link'))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
