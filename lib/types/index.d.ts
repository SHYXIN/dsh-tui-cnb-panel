/**
 * cnb-panel — v0→v1: CNB (cnb.cool) MR/Issue/Build 协作者面板。
 *
 * Declarative cordis inject（gh-panel 同款准入模型）。fail-open：
 * 缺 tuiPanels / cnb CLI / CNB_TOKEN 只降级为引导文案，不失败。
 */
import Schema from '@deepseek-ai/schemastery';
export declare const name = "cnb-panel";
/** Declarative inject: grants access to the panel seam and defers activation. */
export declare const inject: string[];
export declare const Config: Schema<Schemastery.ObjectS<NoInfer<{
    project: Schema<string, string, "defined">;
    limit: Schema<number, number, "defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    project: Schema<string, string, "defined">;
    limit: Schema<number, number, "defined">;
}>>, "plain">;
export declare function apply(ctx: any, config: any): void;
//# sourceMappingURL=index.d.ts.map