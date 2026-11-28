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

import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

function run(cmd: string, args: string[], env?: NodeJS.ProcessEnv, timeoutMs = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 16 * 1024 * 1024, env: env ?? process.env }, (err, stdout, stderr) => {
      if (err) {
        const detail = (stderr || err.message || '').toString().trim().split('\n')[0];
        reject(new Error(`${cmd}: ${detail || 'failed'}`));
        return;
      }
      resolve(stdout.toString());
    });
  });
}

function stripBom(s: string): string {
  return s.replace(/^\uFEFF/, '');
}

let tokenCache: string | null | undefined;

/** CNB_TOKEN 解析：进程 env 优先，回退 Windows 用户级环境变量。 */
export async function cnbToken(): Promise<string | undefined> {
  if (process.env.CNB_TOKEN) return process.env.CNB_TOKEN;
  if (tokenCache !== undefined) return tokenCache === null ? undefined : tokenCache;
  if (process.platform !== 'win32') {
    tokenCache = null;
    return undefined;
  }
  try {
    const out = await run('reg', ['query', 'HKCU\\Environment', '/v', 'CNB_TOKEN'], undefined, 10_000);
    const m = out.match(/CNB_TOKEN\s+REG_SZ\s+(.+)/);
    tokenCache = m ? m[1].trim() : null;
  } catch {
    tokenCache = null;
  }
  return tokenCache === null ? undefined : tokenCache;
}

export async function cnbAvailable(): Promise<boolean> {
  try {
    const c = await resolveCnb();
    if (!c) return false;
    await run(c.file, [...c.baseArgs, '--version'], undefined, 10_000);
    return true;
  } catch {
    return false;
  }
}

/** 调 cnb CLI 工具（自动加 -v 输出原始 JSON），校验 status 后返回 data。 */
export async function cnbJson<T>(args: string[], timeoutMs = 20_000): Promise<T> {
  const token = await cnbToken();
  const env = token ? { ...process.env, CNB_TOKEN: token } : process.env;
  const c = await resolveCnb();
  if (!c) throw new Error('cnb CLI not found');
  const out = await run(c.file, [...c.baseArgs, ...args, '-v'], env, timeoutMs);
  const j = JSON.parse(stripBom(out)) as {
    status?: number;
    data?: T | { errcode?: unknown; errmsg?: unknown };
    errors?: Array<{ message?: unknown }>;
  };
  if (j.errors?.length) {
    const first = j.errors[0];
    throw new Error(typeof first?.message === 'string' ? first.message : 'CNB API error');
  }
  const data = j.data as unknown;
  if (j.status !== 200 && j.status !== undefined) {
    const d = data as { errmsg?: unknown } | undefined;
    throw new Error(`CNB API ${j.status}: ${typeof d?.errmsg === 'string' ? d.errmsg : 'unknown error'}`);
  }
  return (data ?? ([] as unknown)) as T;
}

let userCache: { username: string; at: number } | null = null;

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

let cmdCache: CnbCmd | null | undefined;

export async function resolveCnb(): Promise<CnbCmd | null> {
  if (cmdCache !== undefined) return cmdCache;

  let shimDir: string | null = null;
  try {
    const out = await run('where.exe', ['cnb'], undefined, 10_000);
    const first = out.trim().split('\n')[0]?.trim();
    if (first) shimDir = dirname(first);
  } catch {
    // where 失败继续走常见路径猜测
  }

  const pkgDirs: string[] = [];
  if (shimDir) pkgDirs.push(join(shimDir, 'node_modules', '@cnbcool', 'cnb-cli'));
  pkgDirs.push(join(dirname(process.execPath), 'node_modules', '@cnbcool', 'cnb-cli'));

  for (const pkgDir of pkgDirs) {
    try {
      if (!existsSync(join(pkgDir, 'package.json'))) continue;
      const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')) as {
        bin?: string | Record<string, string>;
      };
      const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.cnb;
      if (typeof bin !== 'string' || bin === '') continue;
      const js = join(pkgDir, bin);
      if (existsSync(js)) {
        cmdCache = { file: process.execPath, baseArgs: [js] };
        return cmdCache;
      }
    } catch {
      // 试下一个候选
    }
  }

  // 回退：非 Windows 或 PATH 上是真实可执行文件的情况
  cmdCache = { file: 'cnb', baseArgs: [] };
  return cmdCache;
}

export async function cnbUser(): Promise<string | null> {
  if (userCache && Date.now() - userCache.at < 600_000) return userCache.username;
  try {
    const j = await cnbJson<{ username?: unknown; nickname?: unknown }>(['users', 'get-user-info']);
    const username = typeof j.username === 'string' ? j.username : null;
    userCache = { username: username ?? '', at: Date.now() };
    return username;
  } catch {
    userCache = { username: '', at: Date.now() };
    return null;
  }
}

/** 工作区 remote 里指向 cnb.cool 的仓库 slug（当前仓库段的兜底目标）。 */
export function detectWorkspaceRepo(): string | null {
  try {
    const out = execFileSync('git', ['remote', '-v'], {
      cwd: process.cwd(),
      timeout: 5_000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString();
    for (const line of out.split('\n')) {
      const m = line.match(/cnb\.cool[/:]([^\s]+?)(?:\.git)?\s/);
      if (m) return m[1];
    }
    return null;
  } catch {
    return null;
  }
}

export interface CnbRepo {
  path: string;
  webUrl: string;
  visibility: string;
  openPulls: number;
  openIssues: number;
  pushedAt: string;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** 仓库速览 + MR 收件箱的仓库来源（open_pull_request_count 用来跳过无 MR 的仓库）。 */
export async function fetchRepos(): Promise<CnbRepo[]> {
  const j = await cnbJson<Array<Record<string, unknown>>>(['repositories', 'get-repos', '--page-size', '30']);
  return (j ?? [])
    .map(r => ({
      path: str(r.path),
      webUrl: str(r.web_url),
      visibility: str(r.visibility_level),
      openPulls: Number(r.open_pull_request_count) || 0,
      openIssues: Number(r.open_issue_count) || 0,
      pushedAt: str(r.last_updated_at ?? r.updated_at),
    }))
    .filter(r => r.path !== '');
}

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
export function normalizePull(repo: string, item: Record<string, unknown>): CnbPull | null {
  const number = Number(item.number ?? item.pull_number ?? item.id);
  const title = str(item.title);
  const url = str(item.url ?? item.web_url ?? item.html_url);
  if (!url || !Number.isFinite(number) || !title) return null;
  const namesOf = (v: unknown): string[] => {
    if (Array.isArray(v)) {
      return v.map(x => {
        if (typeof x === 'string') return x;
        const rec = x as Record<string, unknown>;
        return typeof rec?.username === 'string' ? rec.username : typeof rec?.name === 'string' ? rec.name : '';
      }).filter(s => s !== '');
    }
    return [];
  };
  const authorOf = (v: unknown): string => {
    if (typeof v === 'string') return v;
    const rec = v as Record<string, unknown> | undefined;
    return typeof rec?.username === 'string' ? rec.username : typeof rec?.name === 'string' ? rec.name : '';
  };
  return {
    number,
    title,
    url,
    updatedAt: str(item.updated_at ?? item.updatedAt),
    repo,
    author: authorOf(item.author),
    assignees: namesOf(item.assignees),
    reviewers: namesOf(item.reviewers ?? item.reviewer),
  };
}

export async function fetchPulls(repo: string): Promise<CnbPull[]> {
  const j = await cnbJson<Array<Record<string, unknown>> | Record<string, unknown>>([
    'pulls', 'list-pulls', '--repo', repo, '--state', 'open', '--page-size', '20',
  ]);
  const items = Array.isArray(j) ? j : [];
  return items.map(it => normalizePull(repo, it)).filter((p): p is CnbPull => p !== null);
}

export interface CnbIssue {
  number: number;
  title: string;
  url: string;
  updatedAt: string;
  repo: string;
  filter: 'assigned' | 'created';
}

export async function fetchUserIssues(filter: 'assigned' | 'created', limit: number): Promise<CnbIssue[]> {
  const capped = Math.max(1, Math.min(20, limit));
  const j = await cnbJson<Array<Record<string, unknown>> | Record<string, unknown>>([
    'issues', 'list-user-issues', '--filter', filter, '--page-size', String(capped),
  ]);
  const items = Array.isArray(j) ? j : [];
  return items
    .map(it => {
      const number = Number(it.number);
      const title = str(it.title);
      const url = str(it.url ?? it.web_url ?? it.html_url);
      if (!Number.isFinite(number) || !title) return null;
      const repo = str((it.repository as Record<string, unknown> | undefined)?.path)
        || str((it.repository as Record<string, unknown> | undefined)?.nameWithOwner)
        || str(it.repo);
      return {
        number, title, url, repo,
        updatedAt: str(it.updated_at ?? it.updatedAt),
        filter,
      } as CnbIssue;
    })
    .filter((i): i is CnbIssue => i !== null);
}

export interface CnbBuild {
  sn: string;
  title: string;
  state: string;
  conclusion: 'passing' | 'failing' | 'pending' | null;
}

/** 流水线构建列表。当前 PAT 缺 repo-cnb-history 读权限时抛 403（面板降级提示）。 */
export async function fetchBuilds(repo: string): Promise<CnbBuild[]> {
  const j = await cnbJson<Array<Record<string, unknown>> | Record<string, unknown>>([
    'build', 'get-build-logs', '--repo', repo, '--page-size', '10',
  ]);
  const items = Array.isArray(j) ? j : [];
  return items
    .map(it => {
      const state = String(it.status ?? it.state ?? '').toUpperCase();
      const conclusion = /FAIL|ERROR/.test(state) ? 'failing' as const
        : /SUCCESS|PASSED|COMPLETED/.test(state) ? 'passing' as const
          : /PENDING|RUNNING|QUEUED|IN_PROGRESS|STARTED/.test(state) ? 'pending' as const
            : null;
      return {
        sn: String(it.sn ?? it.build_sn ?? it.id ?? ''),
        title: String(it.title ?? it.display_title ?? it.name ?? it.ref ?? ''),
        state,
        conclusion,
      } as CnbBuild;
    })
    .filter(b => b.sn !== '');
}
