/**
 * Persistent convenience state (`~/.dsh-tui/cnb-panel.json`): 折叠布局与
 * 选仓。失败静默——偏好文件不能弄坏激活。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
export function stateFilePath() {
    return path.join(homedir(), '.dsh-tui', 'cnb-panel.json');
}
export async function loadState() {
    try {
        const raw = await readFile(stateFilePath(), 'utf8');
        const parsed = JSON.parse(raw);
        return typeof parsed === 'object' && parsed !== null ? parsed : {};
    }
    catch {
        return {};
    }
}
export async function saveState(partial) {
    try {
        const state = { ...await loadState(), ...partial };
        await mkdir(path.dirname(stateFilePath()), { recursive: true });
        await writeFile(stateFilePath(), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    }
    catch {
        // Convenience state only — never fail the plugin over it.
    }
}
