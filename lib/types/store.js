/**
 * CNB store — 四段数据源（MR / Issues / Build / 仓库速览），R-only 手动刷新
 * （与 gh-panel 同哲学：面板是用户驱动的安静镜像）。
 *
 * 失败语义：单段失败不吞其它段（MR / Issues / Build 各自 try/catch），
 * 错误拼进 error 行并注明按 R 重试。
 */
import { cnbUser, detectWorkspaceRepo, fetchBuilds, fetchPulls, fetchRepos, fetchUserIssues, } from './cnb.js';
const EMPTY = {
    username: null, repos: [], pulls: [], issues: [], builds: [], buildRepo: null,
    remoteHint: null,
    fold: { mr: false, issue: false, build: false, repo: false },
    lastUpdated: null, loading: false, error: null,
};
export class CnbStore {
    snapshot = { ...EMPTY };
    listeners = new Set();
    inflight = false;
    stateRepo = null;
    config;
    constructor(config) {
        this.config = config ?? {};
    }
    /** Load persisted preferences (picked repo) before the first refresh. */
    async prime() {
        try {
            const { loadState } = await import('./state.js');
            const state = await loadState();
            this.stateRepo = typeof state.repo === 'string' && state.repo.trim() !== '' ? state.repo.trim() : null;
        }
        catch {
            // preferences are a convenience — never fail over them
        }
    }
    setVisible(_v) {
        // 无轮询，占位保持依赖兼容
    }
    toggleFold(key) {
        const fold = { ...this.snapshot.fold, [key]: !this.snapshot.fold[key] };
        this.set({ fold });
        void import('./state.js').then(({ saveState }) => saveState({ fold }));
    }
    collapseAll() {
        const fold = { mr: true, issue: true, build: true, repo: true };
        this.set({ fold });
        void import('./state.js').then(({ saveState }) => saveState({ fold }));
    }
    expandAll() {
        const fold = { mr: false, issue: false, build: false, repo: false };
        this.set({ fold });
        void import('./state.js').then(({ saveState }) => saveState({ fold }));
    }
    selectRepo(name) {
        this.stateRepo = name;
        void import('./state.js').then(({ saveState }) => saveState({ repo: name }));
        void this.refresh();
    }
    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };
    getSnapshot = () => this.snapshot;
    set(partial) {
        this.snapshot = { ...this.snapshot, ...partial };
        this.listeners.forEach(l => l());
    }
    /** 当前仓库：config.project > 状态文件选仓 > 工作区 cnb remote。 */
    resolveBuildRepo(repos) {
        const cfg = typeof this.config.project === 'string' && this.config.project.trim() !== ''
            ? this.config.project.trim() : null;
        if (cfg)
            return cfg;
        if (this.stateRepo)
            return this.stateRepo;
        const cnbRemote = this.snapshot.remoteHint ?? null;
        if (cnbRemote)
            return cnbRemote;
        return repos.length === 1 ? repos[0].path : null;
    }
    async refresh() {
        if (this.inflight)
            return;
        this.inflight = true;
        this.set({ loading: true, error: null });
        const errors = [];
        try {
            if (!(await (await import('./cnb.js')).cnbAvailable())) {
                this.set({
                    loading: false,
                    error: 'cnb CLI 不可用 — npm install @cnbcool/cnb-cli -g（认证见 cnb-token 技能）',
                    lastUpdated: new Date().toISOString(),
                });
                return;
            }
            const limit = typeof this.config.limit === 'number' ? this.config.limit : 20;
            const username = await cnbUser();
            const remoteHint = detectWorkspaceRepo();
            // MR 收件箱：只对有 open MR 的仓库逐仓拉取（每仓一次调用，R-only 下无压力）
            const repos = await fetchRepos();
            const pullRepos = repos.filter(r => r.openPulls > 0).slice(0, 10);
            const pullLists = await Promise.allSettled(pullRepos.map(r => fetchPulls(r.path)));
            const pulls = [];
            let pullFailures = 0;
            for (const result of pullLists) {
                if (result.status === 'fulfilled')
                    pulls.push(...result.value);
                else
                    pullFailures += 1;
            }
            // Issues：全局两桶（assigned / created）
            let issues = [];
            try {
                const [assigned, created] = await Promise.all([
                    fetchUserIssues('assigned', Math.ceil(limit / 2)),
                    fetchUserIssues('created', Math.ceil(limit / 2)),
                ]);
                issues = [...assigned, ...created];
            }
            catch (e) {
                errors.push(`Issues 拉取失败：${e instanceof Error ? e.message : String(e)}`);
            }
            // Build：当前仓库（缺 scope 时降级为提示行）
            let builds = [];
            let buildRepo = null;
            const buildTarget = this.resolveBuildRepo(repos);
            if (buildTarget) {
                buildRepo = buildTarget;
                try {
                    builds = await fetchBuilds(buildTarget);
                }
                catch (e) {
                    const msg = e instanceof Error ? e.message : String(e);
                    if (/NO_RIGHT|scope/i.test(msg)) {
                        errors.push('Build 段需要 PAT 勾选 repo-cnb-history 读权限（重建 PAT 后按 R 重试）');
                    }
                    else {
                        errors.push(`Build 拉取失败：${msg}`);
                    }
                }
            }
            let error = errors.length ? errors.join('；') : null;
            if (pullFailures > 0) {
                error = `${error ? `${error}；` : ''}${pullFailures} 个仓库的 MR 本轮失败（按 R 重试）`;
            }
            this.set({
                username, repos, pulls, issues, builds, buildRepo, remoteHint,
                error,
                lastUpdated: new Date().toISOString(),
                loading: false,
            });
        }
        catch (e) {
            this.set({
                loading: false,
                error: e instanceof Error ? e.message : String(e),
                lastUpdated: new Date().toISOString(),
            });
        }
        finally {
            this.inflight = false;
        }
    }
}
