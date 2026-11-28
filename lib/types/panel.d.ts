/**
 * CNB panel — 四段窗口化：MR 收件箱 / Issues / 当前仓库 Build / 仓库速览。
 * 段窗口随选择移动；数字键 1-4 折叠/展开，a 全收全开（持久化）。
 * 渲染永不抛异常（宿主连续崩溃 3 次会禁用面板）。
 */
import type { CnbStore } from './store.js';
export interface PanelDeps {
    store: CnbStore;
    openUrl: (url: string) => void;
    refresh: () => void;
}
export declare function createPanel(deps: PanelDeps): (props: any) => any;
//# sourceMappingURL=panel.d.ts.map