// SARIF 2.1.0 exporter for skill-library-health.
// Pure read-only transform of the analyzed health report into GitHub Code Scanning SARIF.

import { ISSUE_TYPES } from './checks.mjs'

function sarifLevel(severity) {
  if (severity === 'error') return 'error'
  if (severity === 'warn') return 'warning'
  return 'note'
}

export function renderSarif(health) {
  const rules = ISSUE_TYPES.map((def) => ({
    id: `skill-health/${def.type}`,
    name: def.type.replace(/(^|-)([a-z])/g, (_, __, ch) => ch.toUpperCase()),
    shortDescription: { text: def.label },
    fullDescription: { text: def.note },
    defaultConfiguration: { level: sarifLevel(def.severity) },
  }))

  const results = []
  for (const def of ISSUE_TYPES) {
    const list = health.findings?.[def.key] ?? []
    for (const f of list) {
      const uri = f.file ? String(f.file).replace(/\\/g, '/') : (f.skill ? `${f.category ?? ''}/${f.skill}`.replace(/^\/+/, '') : '.')
      const location = {
        physicalLocation: {
          artifactLocation: { uri },
          ...(Number.isInteger(f.line) && f.line > 0 ? { region: { startLine: f.line } } : {}),
        },
      }
      const detail = [f.label ?? def.label, f.target ? `target=${f.target}` : '', f.note ?? ''].filter(Boolean).join(' · ')
      results.push({
        ruleId: `skill-health/${def.type}`,
        level: sarifLevel(def.severity),
        message: { text: detail },
        locations: [location],
      })
    }
  }

  return {
    $schema: 'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/main/sarif-2.1/schema/sarif-schema-2.1.0.json',
    version: '2.1.0',
    runs: [{
      tool: {
        driver: {
          name: health.tool?.name ?? 'skill-library-health',
          version: health.tool?.version ?? '1.1.0',
          informationUri: 'https://github.com/Lee2277-t/skill-library-health',
          rules,
        },
      },
      results,
    }],
  }
}
