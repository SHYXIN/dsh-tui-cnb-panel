/**
 * Persistent convenience state (`~/.dsh-tui/cnb-panel.json`): 折叠布局与
 * 选仓。失败静默——偏好文件不能弄坏激活。
 */
export interface CnbPanelState {
    repo?: string | null;
    fold?: {
        mr: boolean;
        issue: boolean;
        build: boolean;
        repo: boolean;
    };
}
export declare function stateFilePath(): string;
export declare function loadState(): Promise<CnbPanelState>;
export declare function saveState(partial: CnbPanelState): Promise<void>;
//# sourceMappingURL=state.d.ts.map