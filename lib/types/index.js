/**
 * cnb-panel — v0→v1: CNB (cnb.cool) MR/Issue/Build 协作者面板。
 *
 * Declarative cordis inject（gh-panel 同款准入模型）。fail-open：
 * 缺 tuiPanels / cnb CLI / CNB_TOKEN 只降级为引导文案，不失败。
 */
import { execFile } from 'node:child_process';
import Schema from '@deepseek-ai/schemastery';
import { createPanel } from './panel.js';
import { CnbStore } from './store.js';
export const name = 'cnb-panel';
/** Declarative inject: grants access to the panel seam and defers activation. */
export const inject = ['tuiPanels'];
export const Config = Schema.object({
    project: Schema.string()
        .default('')
        .description('默认聚焦仓库 owner/name（缺省取工作区 cnb remote）'),
    limit: Schema.number()
        .default(20)
        .description('Max rows per bucket.'),
});
export function apply(ctx, config) {
    const logger = ctx?.logger;
    const panels = ctx?.tuiPanels;
    if (!panels || typeof panels.register !== 'function') {
        logger?.warn?.('cnb-panel: ctx.tuiPanels unavailable despite inject — idling.');
        return;
    }
    const store = new CnbStore(config ?? {});
    const deps = {
        store,
        openUrl: (url) => {
            // Windows: 无头打开系统浏览器（gh-panel 同款）
            execFile('cmd', ['/c', 'start', '', url], { windowsHide: true, timeout: 10_000 }, () => undefined);
        },
        refresh: () => {
            void store.refresh();
        },
    };
    try {
        const component = createPanel(deps);
        const dispose = panels.register({
            apiVersion: 1,
            id: 'cnb-inbox',
            title: 'CNB',
            icon: '◇',
            component,
        });
        if (typeof dispose === 'function') {
            ctx.on('dispose', () => dispose());
        }
    }
    catch (error) {
        logger?.warn?.(`cnb-panel: panel registration failed: ${error instanceof Error ? error.message : String(error)}`);
        return;
    }
    // 首次取数在偏好加载之后（选仓影响当前仓库段）
    void store.prime().then(() => store.refresh());
    logger?.info?.('cnb-panel: registered (manual refresh)');
}
