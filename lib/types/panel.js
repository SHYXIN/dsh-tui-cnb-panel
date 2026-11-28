/**
 * CNB panel — 四段窗口化：MR 收件箱 / Issues / 当前仓库 Build / 仓库速览。
 * 段窗口随选择移动；数字键 1-4 折叠/展开，a 全收全开（持久化）。
 * 渲染永不抛异常（宿主连续崩溃 3 次会禁用面板）。
 */
import { SEM } from './semantics.js';
function bucketLetter(pull, username) {
    if (username && pull.assignees.includes(username))
        return { glyph: 'a', reason: 'assigned' };
    if (username && pull.reviewers.includes(username))
        return { glyph: 'v', reason: 'reviewed' };
    if (username && pull.author === username)
        return { glyph: 'c', reason: 'created' };
    return { glyph: '·', reason: 'other' };
}
const RANK = { assigned: 0, reviewed: 1, created: 2, other: 3 };
function buildAllRows(snap, filterText) {
    const ft = filterText.trim().toLowerCase();
    const match = (s) => ft === '' || s.toLowerCase().includes(ft);
    const rows = [];
    const sorted = [...snap.pulls].sort((x, y) => {
        const bx = bucketLetter(x, snap.username).reason;
        const by = bucketLetter(y, snap.username).reason;
        return (RANK[bx] ?? 9) - (RANK[by] ?? 9) || (x.updatedAt < y.updatedAt ? 1 : -1);
    });
    for (const p of sorted) {
        if (match(`${p.repo} ${p.title}`))
            rows.push({ url: p.url, kind: 'mr', pull: p });
    }
    for (const i of snap.issues) {
        if (match(`${i.repo} ${i.title}`))
            rows.push({ url: i.url, kind: 'issue', issue: i });
    }
    for (const b of snap.builds)
        rows.push({ url: null, kind: 'build', build: b });
    return rows;
}
function buildGlyph(b) {
    if (!b)
        return { glyph: '·' };
    if (b.conclusion === 'passing')
        return { glyph: '✓', color: SEM.checkPass };
    if (b.conclusion === 'failing')
        return { glyph: '✗', color: SEM.checkFail };
    if (b.conclusion === 'pending')
        return { glyph: '●', color: SEM.checkPending };
    return { glyph: '·' };
}
function relativeDays(updatedAt) {
    if (!updatedAt)
        return 0;
    return Math.floor((Date.now() - Date.parse(updatedAt)) / 86_400_000);
}
function rowKey(row) {
    const at = row.pull?.updatedAt ?? row.issue?.updatedAt ?? row.build?.sn ?? '';
    return `${row.url ?? ''}|${at}`;
}
function scrollRows(deltaY) {
    return Math.sign(Number(deltaY) || 0);
}
function rangeHint(total, from, to, show) {
    return total > show ? `(${from + 1}-${to}/${total})` : '';
}
export function createPanel(deps) {
    const { store } = deps;
    return function CnbPanel(props) {
        const React = props.React;
        const ui = props.ui ?? {};
        const host = props.host ?? {};
        const focused = Boolean(props.focused);
        const h = React.createElement;
        const { Box, Text } = ui;
        const snap = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
        // Filter mode (`f`): keystrokes edit a live substring filter over the
        // MR/Issue rows. Esc clears and exits; re-entering restores the last word.
        const [filter, setFilter] = React.useState({ open: false, text: '' });
        const lastFilterRef = React.useRef('');
        const filterRef = React.useRef(filter);
        filterRef.current = filter;
        const ftext = filter.text.trim().toLowerCase();
        const rows = React.useMemo(() => buildAllRows(snap, ftext), [snap, ftext]);
        const height = Number(props.height) || 20;
        const width = Number(props.width) || 40;
        const showFooter = height >= 4;
        const errorLine = snap.error ? 1 : 0;
        const capacity = Math.max(1, height - 1 - errorLine - (showFooter ? 1 : 0));
        const mrRows = rows.filter(r => r.kind === 'mr');
        const issueRows = rows.filter(r => r.kind === 'issue');
        const buildRows = rows.filter(r => r.kind === 'build');
        const repoRows = snap.repos.map(r => ({ url: r.webUrl, kind: 'repo', repo: r }));
        const hasRepoData = snap.repos.length > 0;
        const allEmpty = mrRows.length === 0 && issueRows.length === 0 && buildRows.length === 0 && !hasRepoData;
        const fold = snap.fold;
        const sections = [
            { key: 'mr', rows: mrRows },
            { key: 'issue', rows: issueRows },
            { key: 'build', rows: buildRows },
            { key: 'repo', rows: repoRows },
        ];
        const visibleSections = [];
        let vacc = 0;
        for (const def of sections) {
            if (!fold[def.key] && def.rows.length > 0) {
                visibleSections.push({ key: def.key, rows: def.rows, visOffset: vacc });
                vacc += def.rows.length;
            }
        }
        const visibleRows = React.useMemo(() => sections.filter(d => !fold[d.key] && d.rows.length > 0).flatMap(d => d.rows), [rows, fold.mr, fold.issue, fold.build, fold.repo]);
        const [sel, setSel] = React.useState(0);
        const [hover, setHover] = React.useState(null);
        const selRef = React.useRef(0);
        selRef.current = sel;
        const rowsRef = React.useRef(visibleRows);
        rowsRef.current = visibleRows;
        const sectionsRef = React.useRef(visibleSections);
        sectionsRef.current = visibleSections;
        const selected = Math.min(sel, Math.max(0, visibleRows.length - 1));
        // URL-anchored selection: refreshes reorder rows, cursor follows the entry.
        const lastUrlRef = React.useRef(null);
        lastUrlRef.current = visibleRows[selected]?.url ?? null;
        React.useEffect(() => {
            const url = lastUrlRef.current;
            if (!url)
                return;
            const idx = rowsRef.current.findIndex((r) => r.url === url);
            if (idx >= 0 && idx !== selRef.current)
                setSel(idx);
        }, [rows]);
        const seenRef = React.useRef(new Set());
        const primedRef = React.useRef(false);
        React.useEffect(() => {
            if (!props.visible) {
                for (const r of rowsRef.current)
                    seenRef.current.add(rowKey(r));
                return;
            }
            if (!primedRef.current && snap.lastUpdated) {
                for (const r of rowsRef.current)
                    seenRef.current.add(rowKey(r));
                primedRef.current = true;
            }
        }, [props.visible, snap.lastUpdated]);
        const isNewRow = (row) => !seenRef.current.has(rowKey(row));
        const newCountOf = (sectionRows) => sectionRows.reduce((n, r) => n + (isNewRow(r) ? 1 : 0), 0);
        const buildTarget = snap.buildRepo;
        const filterNoMatch = ftext !== '' && mrRows.length === 0 && issueRows.length === 0;
        // 段标题常驻：四个段头固定渲染（空段在标题内标 (空)），预算固定可预期。
        const headerLines = 4 + (ftext !== '' || filter.open ? 1 : 0);
        const listBudget = Math.max(0, capacity - headerLines);
        const startRefs = React.useRef({ mr: 0, issue: 0, build: 0, repo: 0 });
        let remaining = listBudget;
        const showOf = { mr: 0, issue: 0, build: 0, repo: 0 };
        for (let i = 0; i < visibleSections.length; i++) {
            const def = visibleSections[i];
            const left = visibleSections.length - i;
            const share = remaining > 0 ? Math.max(1, Math.floor(remaining / left)) : 0;
            const show = Math.min(def.rows.length, share);
            showOf[def.key] = show;
            remaining = Math.max(0, remaining - show);
        }
        for (const def of visibleSections) {
            const start = startRefs.current[def.key] ?? 0;
            const show = showOf[def.key];
            const local = selected - def.visOffset;
            if (show > 0 && local >= 0 && local < def.rows.length) {
                let next = start;
                if (local < next)
                    next = local;
                if (local >= next + show)
                    next = local - show + 1;
                startRefs.current[def.key] = Math.max(0, Math.min(next, Math.max(0, def.rows.length - show)));
            }
            else {
                startRefs.current[def.key] = Math.max(0, Math.min(start, Math.max(0, def.rows.length - show)));
            }
        }
        const sliceOf = (key) => {
            const def = visibleSections.find(d => d.key === key);
            if (!def)
                return { from: 0, rows: [] };
            const from = startRefs.current[key] ?? 0;
            return { from, rows: def.rows.slice(from, from + showOf[key]) };
        };
        const mrWin = sliceOf('mr');
        const issueWin = sliceOf('issue');
        const buildWin = sliceOf('build');
        const repoWin = sliceOf('repo');
        const visibleRef = React.useRef(false);
        React.useEffect(() => {
            const wasVisible = visibleRef.current;
            visibleRef.current = Boolean(props.visible);
            if (!wasVisible && props.visible && !snap.lastUpdated && !snap.loading)
                deps.refresh();
        }, [props.visible]);
        React.useEffect(() => {
            if (typeof host.onKey !== 'function')
                return undefined;
            return host.onKey((event) => {
                const key = event.key ?? {};
                // Filter mode consumes editing keys but keeps up/down/Enter working.
                if (filterRef.current.open) {
                    if (key.upArrow) {
                        event.preventDefault();
                        setSel((s) => Math.max(0, s - 1));
                        return;
                    }
                    if (key.downArrow) {
                        event.preventDefault();
                        setSel((s) => Math.min(Math.max(0, rowsRef.current.length - 1), s + 1));
                        return;
                    }
                    if (key.return) {
                        event.preventDefault();
                        const row = rowsRef.current[selRef.current];
                        if (row?.url)
                            deps.openUrl(row.url);
                        return;
                    }
                    if (key.backspace) {
                        event.preventDefault();
                        setFilter((f) => ({ ...f, text: f.text.slice(0, -1) }));
                        return;
                    }
                    if (key.escape || event.input === 'escape') {
                        event.preventDefault();
                        lastFilterRef.current = filterRef.current.text;
                        setFilter({ open: false, text: '' });
                        return;
                    }
                    const ch = event.input;
                    if (typeof ch === 'string' && ch.length === 1 && !key.ctrl && !key.meta) {
                        event.preventDefault();
                        setFilter((f) => ({ ...f, text: f.text + ch }));
                    }
                    return;
                }
                if (key.upArrow) {
                    event.preventDefault();
                    setSel((s) => Math.max(0, s - 1));
                    return;
                }
                if (key.downArrow) {
                    event.preventDefault();
                    setSel((s) => Math.min(Math.max(0, rowsRef.current.length - 1), s + 1));
                    return;
                }
                // ←→ 不接管：宿主用左右键做胶囊 tab 切换；折叠走数字键 1-4 与 a。
                if (event.input === 'f' || event.input === 'F') {
                    event.preventDefault();
                    setFilter({ open: true, text: lastFilterRef.current });
                    return;
                }
                if (event.input === 'a' || event.input === 'A') {
                    event.preventDefault();
                    const f = store.getSnapshot().fold;
                    if (f.mr && f.issue && f.build && f.repo)
                        store.expandAll();
                    else
                        store.collapseAll();
                    return;
                }
                if (event.input >= '1' && event.input <= '4') {
                    event.preventDefault();
                    const order = ['mr', 'issue', 'build', 'repo'];
                    store.toggleFold(order[Number(event.input) - 1]);
                    return;
                }
                if (key.return) {
                    event.preventDefault();
                    const row = rowsRef.current[selRef.current];
                    if (row?.url)
                        deps.openUrl(row.url);
                    return;
                }
                if (event.input === 'r' || event.input === 'R') {
                    event.preventDefault();
                    deps.refresh();
                }
            });
        }, [host]);
        const openRow = (row) => {
            if (row?.url)
                deps.openUrl(row.url);
        };
        const line = (children, key, extra = {}) => h(Box, { key, height: 1, flexShrink: 0, overflow: 'hidden', ...extra }, ...children);
        const sectionHead = (defKey, folded, inner) => line(inner, `${defKey}-head`, {
            width,
            onClick: () => store.toggleFold(defKey),
            onMouseOver: () => setHover(-1),
            onMouseOut: () => setHover(null),
        });
        const rowLine = (absIndex, row, left, right) => {
            const isSelected = focused && absIndex === selected;
            const isHover = hover === absIndex;
            const isNew = isNewRow(row);
            const cursor = (isSelected || (isHover && !focused)) ? '❯' : isNew ? '•' : ' ';
            const cursorColor = isSelected ? SEM.selected : isNew ? SEM.isNew : undefined;
            const rowColor = isSelected ? SEM.selected : undefined;
            return h(Box, {
                key: `${row.kind}-${absIndex}-${row.url ?? ''}`,
                height: 1,
                flexShrink: 0,
                overflow: 'hidden',
                onClick: () => openRow(row),
                onMouseOver: () => setHover(absIndex),
                onMouseOut: () => setHover(null),
            }, h(Text, { color: cursorColor }, cursor), left(rowColor), ...(right ? [right] : []));
        };
        const children = [];
        const redCount = snap.builds.filter(b => b.conclusion === 'failing').length;
        const updated = snap.lastUpdated
            ? ` ${new Date(snap.lastUpdated).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 刷`
            : '';
        children.push(line([
            h(Text, { color: SEM.brand, bold: true }, '◇ CNB'),
            ...(redCount > 0 ? [h(Text, { key: 'red', color: SEM.checkFail, bold: true }, ` ✗${redCount}`)] : []),
            h(Text, { dimColor: true }, snap.username ? ` ${snap.username} ·` : ' ·'),
            snap.loading
                ? h(Text, { color: SEM.loading }, ' 刷新中…')
                : h(Text, { dimColor: true }, updated || ' 按 R 更新'),
        ], 'header', { width }));
        // Filter indicator
        if (ftext !== '' || filter.open) {
            children.push(line([
                h(Text, { color: SEM.filter, bold: true }, [
                    h(Text, { key: 'w', color: SEM.filter, bold: true }, '⌕ "' + filter.text + (filter.open ? '▏' : '') + '"'),
                ]),
                h(Text, { dimColor: true }, filter.open ? ' 输入即过滤 · Esc 清空退出' : '（f 编辑 · Esc 清空）'),
            ], 'filter-line', { width }));
        }
        if (snap.error) {
            children.push(line([h(Text, { color: SEM.error, wrap: 'truncate-end' }, `✗ ${snap.error}`)], 'error', { width }));
        }
        if (mrRows.length > 0 || allEmpty) {
            const folded = fold.mr;
            const mrNew = newCountOf(mrRows);
            const empty = mrRows.length === 0;
            children.push(sectionHead('mr', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} MR ${mrRows.length}`),
                ...(mrNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${mrNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(mrRows.length, mrWin.from, mrWin.from + showOf.mr, showOf.mr))]),
                ...(empty ? [h(Text, { key: 'empty', dimColor: true }, ' （空）')] : []),
            ]));
            if (!folded) {
                if (filterNoMatch) {
                    children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, `无匹配 "${filter.text}" · Esc 清空`)], 'filter-empty', { width }));
                }
                else if (empty && !allEmpty) {
                    children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, snap.loading ? '…' : '没有与你相关的 open MR')], 'mr-empty', { width }));
                }
                else if (empty && allEmpty) {
                    children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, snap.loading ? '…' : '空 — 没有与你相关的 open MR 或 Issue')], 'inbox-empty', { width }));
                }
                for (let i = 0; i < mrWin.rows.length; i++) {
                    const row = mrWin.rows[i];
                    const p = row.pull;
                    const bucket = bucketLetter(p, snap.username);
                    const isSelected = focused && mrWin.from + i === selected;
                    const rowColor = isSelected ? 'accent' : undefined;
                    const abs = mrWin.from + i;
                    children.push(rowLine(abs, row, () => h(Box, { key: `mr-${abs}`, width: Math.max(10, width - 2), flexShrink: 1, overflow: 'hidden' }, [
                        h(Text, { key: 'tag', dimColor: rowColor ? undefined : true }, `${bucket.glyph} `),
                        h(Text, { key: 'ref', dimColor: rowColor ? undefined : true, color: rowColor }, `${p.repo}#${p.number} `),
                        h(Box, { key: 'tw', flexGrow: 1, height: 1, overflow: 'hidden' }, h(Text, { key: 'title', color: rowColor, wrap: 'truncate-end' }, p.title)),
                        ...(relativeDays(p.updatedAt) >= 1
                            ? [h(Text, { key: 'age', dimColor: rowColor ? undefined : true }, ` +${relativeDays(p.updatedAt)}d`)]
                            : []),
                    ])));
                }
            }
        }
        if (issueRows.length > 0 || (allEmpty && !filterNoMatch)) {
            const folded = fold.issue;
            const issueNew = newCountOf(issueRows);
            const empty = issueRows.length === 0;
            children.push(sectionHead('issue', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} Issue ${issueRows.length}`),
                ...(issueNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${issueNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(issueRows.length, issueWin.from, issueWin.from + showOf.issue, showOf.issue))]),
                ...(empty ? [h(Text, { key: 'empty', dimColor: true }, ' （空）')] : []),
            ]));
            if (!folded) {
                const base = mrRows.length;
                for (let i = 0; i < issueWin.rows.length; i++) {
                    const row = issueWin.rows[i];
                    const abs = base + issueWin.from + i;
                    const it = row.issue;
                    const tag = it.filter === 'assigned' ? 'a' : 'c';
                    const isSelected = focused && abs === selected;
                    const rowColor = isSelected ? 'accent' : undefined;
                    children.push(rowLine(abs, row, () => h(Box, { key: `is-${abs}`, width: Math.max(10, width - 2), flexShrink: 1, overflow: 'hidden' }, [
                        h(Text, { key: 'tag', dimColor: rowColor ? undefined : true }, `[${tag}] `),
                        h(Text, { key: 'ref', dimColor: rowColor ? undefined : true, color: rowColor }, `${it.repo}#${it.number} `),
                        h(Box, { key: 'tw', flexGrow: 1, height: 1, overflow: 'hidden' }, h(Text, { key: 'title', color: rowColor, wrap: 'truncate-end' }, it.title)),
                    ])));
                }
            }
        }
        if (true) {
            const folded = fold.build;
            const buildNew = newCountOf(buildRows);
            children.push(sectionHead('build', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} Build ${buildTarget ?? ''}`),
                ...(buildNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${buildNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(buildRows.length, buildWin.from, buildWin.from + showOf.build, showOf.build))]),
            ]));
            if (!folded) {
                if (buildRows.length === 0) {
                    children.push(line([h(Text, { dimColor: true }, '无构建记录')], 'build-empty', { width }));
                }
                const base = mrRows.length + issueRows.length;
                for (let i = 0; i < buildWin.rows.length; i++) {
                    const row = buildWin.rows[i];
                    const abs = base + buildWin.from + i;
                    const b = row.build;
                    const g = buildGlyph(b);
                    const isSelected = focused && abs === selected;
                    const rowColor = isSelected ? 'accent' : undefined;
                    children.push(rowLine(abs, row, () => h(Box, { key: `bd-${abs}`, width: Math.max(8, width - 4), flexShrink: 1, overflow: 'hidden' }, [
                        h(Text, { key: 'sn', dimColor: rowColor ? undefined : true }, `#${b.sn} `),
                        h(Box, { key: 'tw', flexGrow: 1, height: 1, overflow: 'hidden' }, h(Text, { key: 'title', color: rowColor, wrap: 'truncate-end' }, b.title || b.state)),
                    ]), h(Text, { key: `st-${abs}`, color: g.color }, ` ${g.glyph}`)));
                }
            }
        }
        else if (buildTarget && !snap.loading) {
            children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, 'Build：无构建数据（PAT 缺 repo-cnb-history 读权限时按 R 不会出现本段）')], 'build-guide', { width }));
        }
        if (true) {
            const folded = fold.repo;
            const repoNew = newCountOf(repoRows);
            children.push(sectionHead('repo', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} 仓库 ${repoRows.length}`),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(repoRows.length, repoWin.from, repoWin.from + showOf.repo, showOf.repo))]),
            ]));
            if (!folded) {
                const base = mrRows.length + issueRows.length + buildRows.length;
                for (let i = 0; i < repoWin.rows.length; i++) {
                    const row = repoWin.rows[i];
                    const abs = base + repoWin.from + i;
                    const r = row.repo;
                    const isSelected = focused && abs === selected;
                    const rowColor = isSelected ? 'accent' : undefined;
                    children.push(rowLine(abs, row, () => h(Box, { key: `rp-${abs}`, width: Math.max(8, width - 4), flexShrink: 1, overflow: 'hidden' }, [
                        h(Text, { key: 'path', color: rowColor }, r.path),
                        h(Text, { key: 'info', dimColor: true }, ` · PR ${r.openPulls} · I ${r.openIssues}${r.visibility === 'Private' ? ' · 私有' : ''}`),
                    ])));
                }
            }
        }
        if (showFooter) {
            children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, focused ? '1-4 折叠 · a 全收 · f 过滤 · ↑↓/滚轮 · Enter · R 更新' : 'Ctrl+B 聚焦后可用键盘 · R 更新')], 'footer', { width }));
        }
        return h(Box, {
            flexDirection: 'column',
            height,
            width,
            onWheel: (event) => {
                const delta = scrollRows(event?.deltaY);
                if (!delta)
                    return;
                setSel((s) => Math.min(Math.max(0, rowsRef.current.length - 1), s + delta));
            },
        }, ...children);
    };
}
