# 果园发车协作约定

本文件仅在 orchard-dispatch 内使用。用户当前任务优先。已有代码在原项目内维护，独立成果按用户指定的 F 盘输出路径保存。不要覆盖其他阶段的交付包。

## 进入任务

在本目录核对 git status --short、package.json、README.md 与 ARCHITECTURE.md。保留工作树已有修改。P0 可玩基线是 H5。native 为 C++ 与 Cocos2d-x 原型。Creator 和微信是迁移方向，评估时先查实际工程与工具版本。涉及存档先查 AI-Development/reviews/P0.5.md。

| 工作 | 读取项目技能 |
|---|---|
| 玩法、架构边界、道具和读档 | .agents/skills/farm-rules/SKILL.md |
| 关卡选择与难度 | .agents/skills/farm-level-design/SKILL.md |
| 竖屏、美术、动画和触控 | .agents/skills/farm-visual-review/SKILL.md |
| 引擎迁移、微信和跨端一致性 | .agents/skills/farm-wechat-port/SKILL.md |
| 二测交付或复评 | .agents/skills/farm-release/SKILL.md |

只按当前任务读取相关技能。若从上层工作区进入，先切到本仓库根目录再执行相对命令。客户端不打包 .agents、.codex、AI-Development 或 test。

## 协作

- 主执行者负责决定改动范围、接口与集成。任务需要且已获授权时，按需分配独立审查。当前三个审查角色只读，farm_logic 看规则与关卡，farm_visual 看画面和输入，farm_delivery 看提交证据和平台状态。
- 提供原始需求、目标版本和复现材料，先独立判断。开发任务分清文件所有者，同一文件的改动由一个执行者整合。出现冲突时以最小可复现案例、用户决定和运行证据解决。
- 检查结果标注文件位置、影响、复现步骤、建议和未测项。主执行者核实结论。AI 验证、用户反馈和提交人手测分开记录。

## 验证

游戏逻辑变更运行 npm test。改关时用关卡技能脚本回放。改存档时另运行存档探针，注意它独立于默认测试。改视图时检查窄屏和宽窗的点击、预览与控制台。仅在交付构建任务中重新生成试玩文件。工具与操作示例见 AI-Development/README.md。
