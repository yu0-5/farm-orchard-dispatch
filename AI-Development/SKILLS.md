# 工具筛选与采用记录

## 决定

将玩法、关卡、表现、迁移、交付五个工作流写为项目级技能。架构职责放在玩法与迁移中，性能和动画验收放在表现与迁移中。所有提示与检查脚本由本项目编写。无需全局安装，游戏运行依赖没有变化。

本机插件目录未提供能直接验证这个项目的 Cocos 或微信工具。skill-installer 查询公开清单遇到 HTTP 403，改用公开仓库页面逐项查看。以下为候选用途与执行边界评估，仅查阅可见资料，未对分支的全部文件做安全审计，未复制、安装或执行这些仓库的代码。

| 候选与来源 | 可见许可 | 判断与处理 |
|---|---|---|
| [xskills 的 cocos-mini-game](https://github.com/xiongxianzhu/xskills/blob/main/skills/cocos-mini-game/SKILL.md) | [仓库标注 MIT](https://github.com/xiongxianzhu/xskills) | 涵盖微信和抖音等场景，范围大于本次环形关。保留平台适配思路，项目技能仅核对当前目标，避免带入广告与多端结构。 |
| [Cocos Creator Skill](https://github.com/hsiaozzz/cocos-creator-skill) | 仓库标注 MIT | 涉及不同引擎版本与辅助脚本。当前可玩工程为 H5，迁移前先确认引擎版本、脚本内容和构建环境。 |
| [游戏关卡设计](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/main/skills/disciplines/level-design/SKILL.md) 与 [美术方向](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/main/skills/disciplines/create-game-assets/references/art-direction.md) | [Apache 2.0](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/main/LICENSE) | 通用资料可帮助检查节奏和缩小后的可读性。本项目另以车位峰值、错序分支和实际截图作判断。 |
| [OpenAI Playwright](https://github.com/openai/skills/blob/main/skills/.curated/playwright/SKILL.md) | [Apache 2.0](https://github.com/openai/skills/blob/main/skills/.curated/playwright/LICENSE.txt) | CLI 依赖包装脚本和 npx。现有浏览器测试已有本地环境，本轮没有引入另一套执行链。 |

若后续引入第三方包，先固定提交并检查目标文件和许可证、外部命令、联网、凭据读取与写入目录。审查范围按实际功能限缩，先在隔离环境试用，记录版本、实际使用和移除方式。当前没有外部技能依赖需要维护。
