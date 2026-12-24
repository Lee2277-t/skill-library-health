# skill-library-health

[中文说明](README.md) · **English**

Read-only, zero-dependency Node.js (>=20) health dashboard generator for local `SKILL.md` libraries. Scans Markdown links, index alignment, missing frontmatter, duplicate names, and empty categories without touching the scanned directory, outputting JSON (`skill-health-1`), Markdown, and a single-file offline HTML dashboard.

## Quick Start

```bash
# Full mode: index + directory cross-check
node scripts/health.mjs --skills <skills-root> --index <index.json> --out report --docs docs

# Scan-only mode
node scripts/health.mjs --skills <skills-root> --out report
```

Pass `--now` for byte-reproducible JSON/HTML output.

## License

[MIT](LICENSE) © 2026 LeeConstantine
