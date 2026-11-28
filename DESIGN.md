# dsh-tui-cnb-panel — 设计规格

> 状态：**v0 实装（真数据）** — 认证链路已实测通过，四段取数按实测可用集实现。
> 姊妹项目：dsh-tui-gh-panel / dsh-tui-gitlab-panel（框架复制改造，不共享抽象库）。

## 一句话

CNB（cnb.cool）的 MR / Issue / Build / 仓库速览四段收件侧栏面板：复用 gh-panel 已验证的骨架，数据通路走 **cnb CLI**（OpenAPI 工具，token 不经过插件进程——CNB_TOKEN 从 Windows 用户级环境变量导入）。

## 数据通路（已实测）

| 项 | 结论 |
| --- | --- |
| 认证 | cnb CLI 优先读 `CNB_TOKEN` 环境变量（PAT，scope 需含 group-resource:rw 等，见 cnb-token 技能）；面板进程显式从用户级环境变量导入（`reg query HKCU\Environment`），规避宿主继承不到的问题 |
| 工具集 | pulls 34 工具（list-pulls 支持 authors/assignees/reviewers 过滤）、build 11（get-build-logs/get-build-status）、issues 33（list-user-issues 支持 assigned/created）、repositories 14（get-repos 返回 path/web_url/open_pull_request_count/open_issue_count） |
| JSON 解析 | CLI `-v` 输出原始 JSON（可能带 BOM，解析前剥离）；`{"status":200,"data":...}` 结构 |
| **已实测限制** | build 段需要 PAT 勾选 **repo-cnb-history:r** 读权限——当前 token 缺该 scope（403 实测），Build 段降级为提示行；补 scope 后按 R 生效 |

## 四段（v0 实装）

1. **MR 收件箱**：对名下 open_pull_request_count > 0 的仓库逐仓 `pulls list-pulls`（跳过 0 MR 仓库省调用）；桶标签按与账号的关系客户端分类：assigned `a` / reviewed `v` / created `c`，排序 assigned > reviewed > created > other，同桶按更新时间倒序
2. **Issues**：`issues list-user-issues` 全局两桶 assigned `[a]` / created `[c]`
3. **Build**：当前仓库（config.project > 状态文件选仓 > 工作区 cnb remote > 单仓兜底）的构建列表，状态 glyph ✓/✗/●；需 PAT 补 repo-cnb-history scope
4. **仓库速览**：名下全部仓库（path/可见性/PR/Issue 计数），行点击打开 web_url

## 交互（gh-panel 同款）

分段滚动折叠（1-4 / a / 点标题，持久化）· URL 锚定选择 · 变化标记 •/(+n) · 滚轮 · **R 手刷无轮询** · 行尾 `+Nd` 老化 · 语义色板 semantics.ts

## 明确不做

- 任何写操作（merge/approve/comment——pulls 模块的 merge-pull 等写工具不调用）
- 面板内流水线日志渲染（`gh run watch` 式需求走 cnb CLI）
- 多账号

## 未决

- MR JSON 形状未实测（本账号暂无 open MR）——normalizePull 做了多候选字段防御，出现真实 MR 后按实际形状校准
- releases / workspace / charge 等 13 个模块未纳入（按需二期）
