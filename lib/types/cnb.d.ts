/**
 * CNB (cnb.cool) data layer — wraps the cnb CLI (OpenAPI 工具).
 *
 * 认证：cnb CLI 优先读 CNB_TOKEN 环境变量。dsh-tui 宿主进程可能早于
 * `setx CNB_TOKEN` 启动而继承不到，所以这里显式回退读取 Windows 用户级
 * 环境变量（reg query HKCU\Environment），并缓存在进程内。
 *
 * CLI 的 `-v` 输出是纯 JSON（{"status":200,"data":...}），解析前剥掉可能
 * 存在的 BOM。字段形状按 CNB OpenAPI 常见命名做防御式读取——MR 的 JSON
 * 形状尚未实测（本账号暂无 open MR），字段名变化时改 normalizePull 即可。
 */
/** CNB_TOKEN 解析：进程 env 优先，回退 Windows 用户级环境变量。 */
export declare function cnbToken(): Promise<string | undefined>;
export declare function cnbAvailable(): Promise<boolean>;
/** 调 cnb CLI 工具（自动加 -v 输出原始 JSON），校验 status 后返回 data。 */
export declare function cnbJson<T>(args: string[], timeoutMs?: number): Promise<T>;
/**
 * 解析 cnb CLI 的可调用入口。
 *
 * Windows 上 npm 全局的 cnb 是 .ps1/.cmd shim——execFile('cnb') 解析不到
 * （Node 不做 PATHEXT 补全，且新版禁止无 shell spawn .cmd）。这里定位到
 * shim 同层的 @cnbcool/cnb-cli 包，改用 `node <bin.js>` 直跑。
 */
interface CnbCmd {
    file: string;
    baseArgs: string[];
}
export declare function resolveCnb(): Promise<CnbCmd | null>;
export declare function cnbUser(): Promise<string | null>;
/** 工作区 remote 里指向 cnb.cool 的仓库 slug（当前仓库段的兜底目标）。 */
export declare function detectWorkspaceRepo(): string | null;
export interface CnbRepo {
    path: string;
    webUrl: string;
    visibility: string;
    openPulls: number;
    openIssues: number;
    pushedAt: string;
}
/** 仓库速览 + MR 收件箱的仓库来源（open_pull_request_count 用来跳过无 MR 的仓库）。 */
export declare function fetchRepos(): Promise<CnbRepo[]>;
export interface CnbPull {
    number: number;
    title: string;
    url: string;
    updatedAt: string;
    repo: string;
    author: string;
    assignees: string[];
    reviewers: string[];
}
/**
 * normalizePull 对字段名做多候选防御：CNB 的 pull JSON 形状未实测
 * （本账号暂无 open MR），字段名以 OpenAPI 常见命名为准，出现偏差时改这里。
 */
export declare function normalizePull(repo: string, item: Record<string, unknown>): CnbPull | null;
export declare function fetchPulls(repo: string): Promise<CnbPull[]>;
export interface CnbIssue {
    number: number;
    title: string;
    url: string;
    updatedAt: string;
    repo: string;
    filter: 'assigned' | 'created';
}
export declare function fetchUserIssues(filter: 'assigned' | 'created', limit: number): Promise<CnbIssue[]>;
export interface CnbBuild {
    sn: string;
    title: string;
    state: string;
    conclusion: 'passing' | 'failing' | 'pending' | null;
}
/** 流水线构建列表。当前 PAT 缺 repo-cnb-history 读权限时抛 403（面板降级提示）。 */
export declare function fetchBuilds(repo: string): Promise<CnbBuild[]>;
export {};
//# sourceMappingURL=cnb.d.ts.map