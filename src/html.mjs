// 渲染层（HTML）：生成单文件离线看板，内联数据与样式，零外部请求。

/** HTML 文本转义。用于所有服务端拼进模板的动态文本。 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * 把对象安全地内联进 <script type="application/json">。
 * `<` `>` 转成 Unicode 转义，避免 `</script>` 提前闭合；U+2028/2029 一并转义。
 */
export function embedJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

const SEVERITY_LABEL = { error: '错误', warn: '警告', info: '提示' }

function severityBadge(severity) {
  return `<span class="badge badge-${escapeHtml(severity)}">${escapeHtml(SEVERITY_LABEL[severity] ?? severity)}</span>`
}

function metricCard(label, value, hint, tone = '') {
  return `<article class="card${tone ? ` card-${tone}` : ''}">
        <p class="card-label">${escapeHtml(label)}</p>
        <p class="card-value">${escapeHtml(value)}</p>
        <p class="card-hint">${escapeHtml(hint)}</p>
      </article>`
}

function categoryBars(categories) {
  const max = Math.max(1, ...categories.map((item) => item.skills))
  return categories
    .map((item) => {
      const width = Math.round((item.skills / max) * 100)
      const issues = []
      if (item.deadLinks > 0) issues.push(`断链 ${item.deadLinks}`)
      if (item.shortSkillMd > 0) issues.push(`过短 ${item.shortSkillMd}`)
      if (item.frontmatterIssues > 0) issues.push(`frontmatter ${item.frontmatterIssues}`)
      const issueText = issues.length ? issues.join(' · ') : '无问题'
      return `<div class="bar-row">
        <span class="bar-label" title="${escapeHtml(item.category)}">${escapeHtml(item.category)}</span>
        <span class="bar-track"><span class="bar-fill${issues.length ? ' bar-fill-warn' : ''}" style="width:${width}%"></span></span>
        <span class="bar-value">${escapeHtml(item.skills)}</span>
        <span class="bar-share">${Math.round(item.share * 100)}%</span>
        <span class="bar-issues${issues.length ? ' has-issues' : ''}">${escapeHtml(issueText)}</span>
      </div>`
    })
    .join('\n')
}

function issueTypeTable(issueTypes) {
  const rows = issueTypes
    .map(
      (item) => `<tr>
        <td>${severityBadge(item.severity)}</td>
        <td>${escapeHtml(item.label)}</td>
        <td class="num">${escapeHtml(item.count)}</td>
        <td class="num">${item.deduction > 0 ? `-${escapeHtml(item.deduction)}` : '0'}</td>
        <td class="note">${escapeHtml(item.note)}</td>
      </tr>`,
    )
    .join('\n')
  return `<table class="issue-types">
      <thead><tr><th>级别</th><th>检查项</th><th>数量</th><th>扣分</th><th>口径</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`
}

function detailTable() {
  return `<div class="table-wrap">
        <table class="detail-table">
          <thead>
            <tr><th>级别</th><th>类型</th><th>分类</th><th>技能</th><th>位置</th><th>目标 / 说明</th></tr>
          </thead>
          <tbody id="detail-rows"></tbody>
        </table>
      </div>
      <p class="empty" id="detail-empty" hidden>没有匹配的问题。</p>`
}

/** 生成完整看板 HTML。 */
export function renderDashboard(health) {
  const agg = health.aggregates
  const issueCounts = agg.issues
  const frontmatterIssues = issueCounts.frontmatterMissing + issueCounts.frontmatterInvalid
  const capNote = health.options.detailsCapped
    ? `明细每类最多显示 ${health.options.maxDetails} 条；完整数量见「问题类型统计」。`
    : `明细已全量列在下方（每类上限 ${health.options.maxDetails} 条）。`

  const cards = [
    metricCard('技能总数', String(agg.skills), `${agg.categories} 个分类`),
    metricCard('健康分', `${health.health.score} / 100`, `等级 ${health.health.grade}`, 'score'),
    metricCard('相对引用断链', String(issueCounts.deadLinks), `本地链接 ${agg.links.local} 条`, issueCounts.deadLinks ? 'bad' : 'good'),
    metricCard('SKILL.md 过短', String(issueCounts.shortSkillMd), `阈值 ${agg.skillMd.shortThreshold} 字符`, issueCounts.shortSkillMd ? 'warn' : 'good'),
    metricCard('SKILL.md 缺失', String(issueCounts.missingSkillMd), '索引有记录但磁盘缺失', issueCounts.missingSkillMd ? 'bad' : 'good'),
    metricCard('frontmatter 问题', String(frontmatterIssues), `缺失 ${issueCounts.frontmatterMissing} · 无效 ${issueCounts.frontmatterInvalid}`, frontmatterIssues ? 'warn' : 'good'),
    metricCard('重复技能名', String(issueCounts.duplicateNames), '大小写不敏感', issueCounts.duplicateNames ? 'bad' : 'good'),
    metricCard('空分类', String(issueCounts.emptyCategories), '目录或索引声明为空', issueCounts.emptyCategories ? 'warn' : 'good'),
    metricCard('未入索引技能', String(issueCounts.orphanSkills), '磁盘有但索引无', issueCounts.orphanSkills ? 'warn' : 'good'),
    metricCard('大小写不一致链接', String(issueCounts.caseMismatchLinks), 'Windows 通过、Linux 断链', issueCounts.caseMismatchLinks ? 'warn' : 'good'),
    metricCard('绝对路径链接', String(issueCounts.absolutePathLinks), '换机器即失效', issueCounts.absolutePathLinks ? 'bad' : 'good'),
    metricCard('有问题的技能', String(issueCounts.skillsWithIssues), `干净技能 ${issueCounts.cleanSkills} 个`, issueCounts.skillsWithIssues ? 'warn' : 'good'),
  ].join('\n')

  const typeOptions = health.issueTypes
    .map((item) => `<option value="${escapeHtml(item.type)}">${escapeHtml(item.label)}（${escapeHtml(item.count)}）</option>`)
    .join('')
  const categoryOptions = health.categories
    .map((item) => `<option value="${escapeHtml(item.category)}">${escapeHtml(item.category)}（${escapeHtml(item.skills)}）</option>`)
    .join('')

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<meta name="generator" content="skill-library-health ${escapeHtml(health.tool.version)}">
<title>技能库健康看板 · skill-library-health</title>
<style>
:root {
  --bg: #0d1117; --panel: #161b22; --panel-2: #1c2430; --line: #30363d;
  --text: #e6edf3; --muted: #8b949e; --accent: #2f81f7;
  --green: #3fb950; --yellow: #d29922; --red: #f85149; --purple: #a371f7;
}
* { box-sizing: border-box; }
html { color-scheme: dark; }
body {
  margin: 0; background: var(--bg); color: var(--text);
  font: 15px/1.6 "Segoe UI", "Microsoft YaHei", "PingFang SC", system-ui, sans-serif;
}
a { color: var(--accent); }
.wrap { width: min(1180px, 100% - 40px); margin: 0 auto; }
.hero { padding: 48px 0 28px; border-bottom: 1px solid var(--line); background: radial-gradient(900px 320px at 15% -10%, rgba(47,129,247,.22), transparent 70%); }
.eyebrow { margin: 0 0 8px; letter-spacing: .18em; font-size: 12px; color: var(--accent); }
h1 { margin: 0 0 10px; font-size: clamp(28px, 4vw, 42px); letter-spacing: -.01em; }
.lead { margin: 0 0 18px; color: var(--muted); max-width: 760px; }
.meta { display: flex; flex-wrap: wrap; gap: 8px 22px; margin: 0; padding: 0; list-style: none; color: var(--muted); font-size: 14px; }
.meta strong { color: var(--text); font-variant-numeric: tabular-nums; }
.grade { display: inline-block; margin-left: 4px; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 700; color: #0d1117; }
.grade-A { background: var(--green); } .grade-B { background: #58a6ff; } .grade-C { background: var(--yellow); } .grade-D { background: var(--red); color: #fff; }
main { padding: 8px 0 56px; }
section { margin-top: 38px; }
h2 { margin: 0 0 14px; font-size: 20px; }
h2 .muted { font-weight: 400; }
.muted { color: var(--muted); }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(168px, 1fr)); gap: 12px; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
.card-label { margin: 0; color: var(--muted); font-size: 13px; }
.card-value { margin: 4px 0 2px; font-size: 26px; font-weight: 700; font-variant-numeric: tabular-nums; }
.card-hint { margin: 0; color: var(--muted); font-size: 12px; }
.card-bad { border-color: rgba(248,81,73,.5); } .card-bad .card-value { color: var(--red); }
.card-warn { border-color: rgba(210,153,34,.5); } .card-warn .card-value { color: var(--yellow); }
.card-good .card-value { color: var(--green); }
.card-score .card-value { color: var(--accent); }
.bars { display: grid; gap: 8px; }
.bar-row { display: grid; grid-template-columns: minmax(120px, 1.1fr) minmax(120px, 3fr) 44px 48px minmax(120px, 1.2fr); gap: 12px; align-items: center; background: var(--panel); border: 1px solid var(--line); border-radius: 9px; padding: 8px 12px; }
.bar-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.bar-track { height: 9px; background: var(--panel-2); border-radius: 999px; overflow: hidden; }
.bar-fill { display: block; height: 100%; background: linear-gradient(90deg, #1f6feb, #58a6ff); border-radius: 999px; }
.bar-fill-warn { background: linear-gradient(90deg, #9e6a03, var(--yellow)); }
.bar-value, .bar-share { font-variant-numeric: tabular-nums; text-align: right; font-size: 13px; }
.bar-share { color: var(--muted); }
.bar-issues { font-size: 12px; color: var(--muted); text-align: right; }
.bar-issues.has-issues { color: var(--yellow); }
table { width: 100%; border-collapse: collapse; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
th, td { padding: 9px 12px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; font-size: 13px; }
th { background: var(--panel-2); color: var(--muted); font-weight: 600; white-space: nowrap; }
tr:last-child td { border-bottom: 0; }
td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
td.note { color: var(--muted); min-width: 220px; }
.badge { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.badge-error { background: rgba(248,81,73,.16); color: #ff7b72; border: 1px solid rgba(248,81,73,.4); }
.badge-warn { background: rgba(210,153,34,.16); color: #e3b341; border: 1px solid rgba(210,153,34,.4); }
.badge-info { background: rgba(163,113,247,.16); color: #c297ff; border: 1px solid rgba(163,113,247,.4); }
.filters { display: flex; flex-wrap: wrap; gap: 10px 14px; align-items: end; margin: 0 0 14px; padding: 14px 16px; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; }
.filters label { display: grid; gap: 4px; font-size: 12px; color: var(--muted); }
.filters select, .filters input { min-width: 150px; padding: 7px 9px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--text); font: inherit; font-size: 13px; }
.filters input { min-width: 220px; }
.filters button { padding: 8px 16px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }
.filters button:hover { border-color: var(--accent); }
.table-wrap { max-height: 620px; overflow: auto; border-radius: 12px; }
.table-wrap table { border-radius: 0; }
.table-wrap th { position: sticky; top: 0; z-index: 1; }
td code { font-family: "Cascadia Code", Consolas, monospace; font-size: 12px; color: #79c0ff; word-break: break-all; }
td .row-note { color: var(--muted); font-size: 12px; }
.empty { padding: 26px; text-align: center; color: var(--muted); background: var(--panel); border: 1px dashed var(--line); border-radius: 12px; }
.section-note { margin: -4px 0 12px; color: var(--muted); font-size: 13px; }
.boundary { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.boundary li { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; font-size: 13px; }
.boundary strong { color: var(--accent); font-weight: 600; }
footer { padding: 22px 0 40px; border-top: 1px solid var(--line); color: var(--muted); font-size: 12px; }
@media (max-width: 720px) {
  .bar-row { grid-template-columns: 1fr 2fr 40px 44px; }
  .bar-issues { display: none; }
  .filters select, .filters input { min-width: 100%; }
}
</style>
</head>
<body>
<header class="hero">
  <div class="wrap">
    <p class="eyebrow">SKILL LIBRARY HEALTH</p>
    <h1>技能库健康看板</h1>
    <p class="lead">只读扫描技能库，汇总 SKILL.md 完整性、相对引用与索引一致性。单文件离线看板，不发起任何外部请求。</p>
    <ul class="meta">
      <li>技能 <strong>${escapeHtml(agg.skills)}</strong> 个</li>
      <li>分类 <strong>${escapeHtml(agg.categories)}</strong> 个</li>
      <li>Markdown 文件 <strong>${escapeHtml(agg.markdownFiles)}</strong> 个</li>
      <li>健康分 <strong>${escapeHtml(health.health.score)}</strong> / 100 <span class="grade grade-${escapeHtml(health.health.grade)}">${escapeHtml(health.health.grade)}</span></li>
      <li>生成时间 <time datetime="${escapeHtml(health.generatedAt)}">${escapeHtml(health.generatedAt)}</time>（UTC）</li>
    </ul>
  </div>
</header>
<main class="wrap">
  <section aria-labelledby="overview-title">
    <h2 id="overview-title">关键指标</h2>
    <div class="cards">
${cards}
    </div>
  </section>

  <section aria-labelledby="category-title">
    <h2 id="category-title">分类分布</h2>
    <div class="bars">
${categoryBars(health.categories)}
    </div>
  </section>

  <section aria-labelledby="types-title">
    <h2 id="types-title">问题类型统计</h2>
    <p class="section-note">健康分 = 100 − Σ min(单类扣分上限, 单条权重 × 数量)；A≥95，B≥85，C≥70，D&lt;70。</p>
${issueTypeTable(health.issueTypes)}
  </section>

  <section aria-labelledby="detail-title">
    <h2 id="detail-title">问题明细 <span class="muted" id="detail-count">（全部类型）</span></h2>
    <div class="filters">
      <label>类型<select id="filter-type"><option value="all">全部类型</option>${typeOptions}</select></label>
      <label>分类<select id="filter-category"><option value="all">全部分类</option>${categoryOptions}</select></label>
      <label>级别<select id="filter-severity">
        <option value="all">全部级别</option>
        <option value="error">错误</option>
        <option value="warn">警告</option>
        <option value="info">提示</option>
      </select></label>
      <label>搜索<input id="filter-query" type="search" placeholder="技能 / 文件 / 目标，输入即筛" autocomplete="off"></label>
      <button id="filter-reset" type="button">重置筛选</button>
    </div>
    ${detailTable()}
    <p class="section-note">${escapeHtml(capNote)}</p>
    <noscript><p class="section-note">当前浏览器未启用 JavaScript：上方为服务端渲染的聚合结果，明细筛选不可用。</p></noscript>
  </section>

  <section aria-labelledby="boundary-title">
    <h2 id="boundary-title">口径与边界</h2>
    <ul class="boundary">
      <li><strong>只读</strong>：扫描过程不修改技能库任何文件；被扫描目录以只读方式打开。</li>
      <li><strong>扫描范围</strong>：技能库根目录下所有含 SKILL.md 的目录（支持嵌套）；跳过 .git / .github / _备份 / _整理记录 / node_modules，不跟随符号链接，深度上限 12 层。</li>
      <li><strong>链接检查</strong>：仅 Markdown 行内链接与图片；跳过围栏代码块、行内代码、HTML 注释；外部链接、锚点链接不检查。</li>
      <li><strong>过短阈值</strong>：SKILL.md 字符数低于 ${escapeHtml(agg.skillMd.shortThreshold)} 视为过短（默认值，可用 --short-threshold 调整）。</li>
      <li><strong>明细上限</strong>：每类问题最多输出 ${escapeHtml(health.options.maxDetails)} 条明细，聚合数字不受截断影响。</li>
      <li><strong>隐私</strong>：公开产物只含聚合数字与相对路径/文件名，不含技能正文、描述原文与本机绝对路径。</li>
    </ul>
  </section>
</main>
<footer>
  <div class="wrap">
    <p>工具：skill-library-health v${escapeHtml(health.tool.version)} · 数据 schema：skill-health-1 · 模式：${escapeHtml(health.mode)}</p>
    <p>本页为单文件离线看板：样式、脚本、数据全部内联，不加载任何外部资源，可直接从磁盘双击打开。</p>
  </div>
</footer>
<script type="application/json" id="health-data">${embedJson(health)}</script>
<script>
(function () {
  'use strict';
  var tag = document.getElementById('health-data');
  var tbody = document.getElementById('detail-rows');
  if (!tag || !tbody) return;
  var data;
  try { data = JSON.parse(tag.textContent || '{}'); } catch (error) { return; }
  var issues = Array.isArray(data.issues) ? data.issues : [];
  var typeEl = document.getElementById('filter-type');
  var categoryEl = document.getElementById('filter-category');
  var severityEl = document.getElementById('filter-severity');
  var queryEl = document.getElementById('filter-query');
  var resetEl = document.getElementById('filter-reset');
  var countEl = document.getElementById('detail-count');
  var emptyEl = document.getElementById('detail-empty');
  var state = { type: 'all', category: 'all', severity: 'all', query: '' };

  function cell(text, className) {
    var td = document.createElement('td');
    td.textContent = text == null || text === '' ? '—' : String(text);
    if (className) td.className = className;
    return td;
  }

  function codeCell(text) {
    var td = document.createElement('td');
    if (text == null || text === '') { td.textContent = '—'; return td; }
    var code = document.createElement('code');
    code.textContent = String(text);
    td.appendChild(code);
    return td;
  }

  function targetCell(issue) {
    var td = document.createElement('td');
    if (issue.target) {
      var code = document.createElement('code');
      code.textContent = issue.target;
      td.appendChild(code);
    }
    if (issue.note) {
      var note = document.createElement('div');
      note.className = 'row-note';
      note.textContent = issue.note;
      td.appendChild(note);
    }
    if (!issue.target && !issue.note) td.textContent = '—';
    return td;
  }

  function badge(severity) {
    var map = { error: '错误', warn: '警告', info: '提示' };
    var span = document.createElement('span');
    span.className = 'badge badge-' + severity;
    span.textContent = map[severity] || severity;
    return span;
  }

  function buildRow(issue) {
    var tr = document.createElement('tr');
    var tdSeverity = document.createElement('td');
    tdSeverity.appendChild(badge(issue.severity));
    tr.appendChild(tdSeverity);
    tr.appendChild(cell(issue.label));
    tr.appendChild(cell(issue.category));
    tr.appendChild(codeCell(issue.skill));
    tr.appendChild(codeCell(issue.line ? issue.file + ':' + issue.line : issue.file));
    tr.appendChild(targetCell(issue));
    return tr;
  }

  function matches(issue) {
    if (state.type !== 'all' && issue.type !== state.type) return false;
    if (state.category !== 'all' && issue.category !== state.category) return false;
    if (state.severity !== 'all' && issue.severity !== state.severity) return false;
    if (state.query) {
      var haystack = [issue.skill, issue.file, issue.target, issue.note, issue.category, issue.label]
        .join(' ').toLowerCase();
      if (haystack.indexOf(state.query) === -1) return false;
    }
    return true;
  }

  function apply() {
    var fragment = document.createDocumentFragment();
    var shown = 0;
    for (var i = 0; i < issues.length; i += 1) {
      if (!matches(issues[i])) continue;
      fragment.appendChild(buildRow(issues[i]));
      shown += 1;
    }
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    tbody.appendChild(fragment);
    if (countEl) countEl.textContent = '（显示 ' + shown + ' / ' + issues.length + ' 条）';
    if (emptyEl) emptyEl.hidden = shown !== 0;
  }

  typeEl.addEventListener('change', function () { state.type = typeEl.value; apply(); });
  categoryEl.addEventListener('change', function () { state.category = categoryEl.value; apply(); });
  severityEl.addEventListener('change', function () { state.severity = severityEl.value; apply(); });
  queryEl.addEventListener('input', function () { state.query = queryEl.value.trim().toLowerCase(); apply(); });
  resetEl.addEventListener('click', function () {
    state = { type: 'all', category: 'all', severity: 'all', query: '' };
    typeEl.value = 'all';
    categoryEl.value = 'all';
    severityEl.value = 'all';
    queryEl.value = '';
    apply();
  });

  apply();
})();
</script>
</body>
</html>
`
}
