---
name: farm-level-design
description: 设计、调参或分析果园发车关卡的可解性、阻挡关系与候车位压力。用真实规则回放一条无道具路线并对比失误分支。
---

# 关卡实测

从仓库根目录执行 `node .agents/skills/farm-level-design/scripts/replay.mjs`。只查单关就追加 first、grove、stacked 或 traffic。指定操作时再依次追加车 ID，例如 `traffic purple1 blue1 orange1 purple2 blue2`。显式前缀只报告实际结果，允许到达停滞。未知车辆、非法派车、状态不守恒会返回非零。

- 先写出玩家要学会的一个判断，再调一种变量，例如出库方向、颜色序列或车位。同步检查 src/levels.mjs 的逐色运力、src/parking.mjs 的初始占格、src/orchard-layout.mjs 的遮挡与接触点。
- 比较至少两种选择。记录第一个分歧、满位时哪辆还有货可收、后续怎样释放车位。分清在途占位峰值和停稳后滞留峰值。没有收获的出库也可能解锁后车。
- 回放每次等车停稳。自动求解来自 test/replay.mjs，有搜索预算。成功只证明至少一条路线可行，未命中不证明无解，无法代替同轨时序测试、真机操作或玩家难度反馈。
- 改关后运行 npm test，用新旧回放分析改变了什么。求解器只在开发侧运行，不将其加入 src 或发给玩家。
