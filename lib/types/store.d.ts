/**
 * CNB store — 四段数据源（MR / Issues / Build / 仓库速览），R-only 手动刷新
 * （与 gh-panel 同哲学：面板是用户驱动的安静镜像）。
 *
 * 失败语义：单段失败不吞其它段（MR / Issues / Build 各自 try/catch），
 * 错误拼进 error 行并注明按 R 重试。
 */
import { type CnbBuild, type CnbIssue, type CnbPull, type CnbRepo } from './cnb.js';
export interface FoldState {
    mr: boolean;
    issue: boolean;
    build: boolean;
    repo: boolean;
}
export interface Snapshot {
    username: string | null;
    repos: CnbRepo[];
    pulls: CnbPull[];
    issues: CnbIssue[];
    builds: CnbBuild[];
    buildRepo: string | null;
    /** 工作区 cnb remote 识别出的仓库 slug（当前仓库段兜底） */
    remoteHint: string | null;
    fold: FoldState;
    lastUpdated: string | null;
    loading: boolean;
    error: string | null;
}
export interface StoreConfig {
    project?: unknown;
    limit?: unknown;
}
export declare class CnbStore {
    snapshot: Snapshot;
    private listeners;
    private inflight;
    private stateRepo;
    private config;
    constructor(config: StoreConfig);
    /** Load persisted preferences (picked repo) before the first refresh. */
    prime(): Promise<void>;
    setVisible(_v: boolean): void;
    toggleFold(key: keyof FoldState): void;
    collapseAll(): void;
    expandAll(): void;
    selectRepo(name: string | null): void;
    subscribe: (listener: () => void) => (() => void);
    getSnapshot: () => Snapshot;
    private set;
    /** 当前仓库：config.project > 状态文件选仓 > 工作区 cnb remote。 */
    private resolveBuildRepo;
    refresh(): Promise<void>;
}
//# sourceMappingURL=store.d.ts.map