# 果园发车 · AI 辅助开发

在 orchard-dispatch 根目录运行。使用项目现有 Node.js 运行环境，无新增游戏依赖。技能、审查工具和角色随仓库维护，不进入试玩页面。

## 一次检查

```powershell
node AI-Development/check.mjs
```

依次运行规则测试、无道具通关回放和独立存档探针。所有操作在内存中完成。P0.6 的 30 项测试、4 关回放和 2 个独立存档探针均通过。修复前的失败记录见 [P0.5 独立复核](reviews/P0.5.md)。

单独看车位考验的成功路线、错误选择和存档探针可运行以下命令。

```powershell
node .agents/skills/farm-level-design/scripts/replay.mjs traffic
node .agents/skills/farm-level-design/scripts/replay.mjs traffic purple1 blue1 orange1 purple2 blue2
node .agents/skills/farm-rules/scripts/storage-probe.mjs
```

## 对话用法

本机从游戏仓库根目录查询，五个项目技能均为启用状态。打开上层面试资料文件夹时可直接指定下面的技能文件路径。按任务选用，项目规则见 [AGENTS.md](../AGENTS.md)。

| 技能 | 可以直接提出的请求 |
|---|---|
| [$farm-rules](../.agents/skills/farm-rules/SKILL.md) | 复现读权限恢复后旧档消失的问题，检查车辆和预约状态。 |
| [$farm-level-design](../.agents/skills/farm-level-design/SKILL.md) | 对比车位考验的通关路线和左侧连发五车，判断难度来源。 |
| [$farm-visual-review](../.agents/skills/farm-visual-review/SKILL.md) | 只读审查竖屏候车区，区分早已复现的问题和需要真机确认的风险。 |
| [$farm-wechat-port](../.agents/skills/farm-wechat-port/SKILL.md) | 梳理第一关迁移到 Creator 的最小模块，给出等价性验证步骤。 |
| [$farm-release](../.agents/skills/farm-release/SKILL.md) | 依据二测题面核对源码包、实录、架构、扩展示例和 AI 复核说明。 |

## 独立审查

本次将原始任务分别交给三个独立会话，直接指定对应的 SKILL.md，限本地只读。主执行者核对关键结论并复现存档风险。后续需要独立审查时可直接要求“请安排三位只读 Agent，分别使用规则、视觉、交付技能独立审查，再汇总证据”。

[角色注册](../.codex/config.toml) 关联 farm_logic、farm_visual、farm_delivery。三个文件都设置只读，TOML 和技能引用校验通过。Codex 返回本仓库尚未被信任，三个命名角色尚未启用。若要启用命名角色，先自行审查项目配置，再由项目持有人决定是否信任此仓库。信任还可能启用同一项目中的其他配置、钩子和执行策略。本阶段未调整个人配置。普通项目技能和本地检查脚本可独立使用。

## AI 参与及复核边界

P0.5 由 Codex 编写规则、脚本、审查任务与说明。查阅外部候选的范围见 [筛选记录](SKILLS.md)。另用 Codex 内置校验器验证技能，校验器使用独立目录中的 PyYAML，运行游戏和 Node 检查无需该包。

AI 使用源码、控制器模拟、内存回放和已有截图。人工复核尚待执行。建议提交人按两组存档场景在隔离测试档复验，检查 320 像素宽度下的相邻车选择，在真机上查看候车区、切后台、音效和动画。记录实测机型、构建版本、操作和结果后再写入提交说明。旧 P0 包和本阶段记录按版本区分。
