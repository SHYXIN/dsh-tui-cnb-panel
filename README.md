# dsh-tui-cnb-panel

CNB（cnb.cool）的 MR / Issue / Build 四段收件侧栏面板。为 [dsh-TUI](https://github.com/ccch1mneyyy/dsh-TUI) 提供侧栏面板，复用 [dsh-tui-gh-panel](https://github.com/SHYXIN/dsh-tui-gh-panel) 骨架，数据通路走 **cnb CLI**（OpenAPI）。

**认证**：`CNB_TOKEN` 用户级环境变量（PAT，创建流程见 cnb-token 技能）——面板进程自动导入，不需要 cnb login。

**Build 段前置**：PAT 需勾选 `repo-cnb-history` 读权限。

详细设计见 [DESIGN.md](./DESIGN.md)。

## License

MIT
