# 果园发车 · Orchard Dispatch

一款适配手机竖屏的 H5 调度解谜游戏。货车要先从停车场直线出库，再沿环形轨道收集同色果蔬。**只有 5 个候车位，先发哪辆车？**

**[下载离线试玩](https://github.com/yu0-5/farm-orchard-dispatch/raw/refs/heads/main/试玩.html)**　·　[玩法与关卡](#怎么玩)　·　[核心代码](#核心代码)　·　[C++ 与 Cocos2d-x 原型](https://github.com/yu0-5/farm-orchard-dispatch/tree/cocos2d-x-cpp/native)

用 Chrome 或 Edge 打开下载的 `试玩.html` 即可游玩，代码和素材已内嵌。若浏览器显示源码，可在[文件页](./试玩.html)点击 **Download raw file** 保存。

<p align="center">
  <img src="docs/grove.jpg" width="31%" alt="果园初航，红车沿环形轨道收集草莓">
  <img src="docs/stacked.jpg" width="31%" alt="叠层果园，上层果筐遮住下层果蔬">
  <img src="docs/traffic.jpg" width="31%" alt="车位考验，货车在停车场内相互阻挡">
</p>

## 怎么玩

1. **看箭头。** 点击货车，让它沿车头方向直线出库。第一关可以先点黄车看看谁挡住了它，再依次发出红车、黄车和蓝车。
2. **留车位。** 每辆新车出发时预占一个候车位。跑完一圈还没装满，就带着货物回到原位，点它可以再次发车。
3. **等车驶出。** 满载车经过出口才释放车位。把所有果蔬运出果园即可通关。

| 关卡 | 果蔬 | 关键选择 |
| --- | ---: | --- |
| 第一次发车 | 12 | 让红车先走，给黄车让出通道。 |
| 果园初航 | 48 | 小车容易装满，大车一次能运走更多果蔬。 |
| 叠层果园 | 78 | 清空上层果筐，给下层果蔬腾出收集路径。 |
| 车位考验 | 60 | 为能装满的车留一个空位，避免车队陷入僵局。 |

## 核心代码

| 问题 | 实现 |
| --- | --- |
| 车头前方有空格，整辆车能开出去吗？ | [出库检测](src/parking.mjs)沿车辆朝向逐格检查整个车身，返回路径或阻挡位置。 |
| 两辆车先后经过同一颗果实，谁能拿到？ | [车辆调度](src/session.mjs)按逻辑时间和发车顺序处理事件。[收集规则](src/ring.mjs)在果蔬补位完成前跳过该位置。 |
| 货车不停，果蔬怎么飞进货厢？ | [Canvas 渲染](src/track-view.mjs)每帧更新货厢位置，车辆与装货动画共用逻辑时间。 |
| 怎样确认关卡有解？ | [通关搜索](test/replay.mjs)用深度优先搜索和状态去重找出发车顺序，[规则测试](test/session.test.mjs)逐关验证无道具通关。 |

## 本地开发

使用 Node.js 20 或更高版本，无需安装第三方依赖。在仓库根目录按需运行以下命令。

```sh
npm start      # 启动开发服务器，访问 http://127.0.0.1:4173/
npm test       # 运行规则测试，输出各关的无道具通关路线
npm run build  # 重新生成离线文件 试玩.html
```

`main` 保留四关 H5 版。[C++ 原型分支](https://github.com/yu0-5/farm-orchard-dispatch/tree/cocos2d-x-cpp/native)包含独立规则库、CMake 测试和 Cocos2d-x 场景代码。

[架构与扩展](docs/ARCHITECTURE.md) · [AI 参与和素材来源](docs/AI-REVIEW.md) · [详细规则与验证记录](docs/PLAYTEST.md)
