# Skydive × Franka 开发记录

## 2026-12-29 · 选型与首个实验

本次要回答的问题是 Mac 上的 Skydive 能否看懂一个机器人操作页面，点选目标，提交预演，再从更新后的画面独立判断是否到位。第一轮只在模拟环境验证。Franka 控制机无需 Codex，Mac 也无需接入 FCI。

- 正式集成优先评估 [SkyRUA](https://github.com/HexaFuture/SkyRUA/tree/a5a99c38c66271f0dde2cd52224de7a3bcbe53c8) 的 Board。通过 SSH 只转发网页，机器人实时控制始终留在现场。HexaShell 的 Skydive 网关与 Mac 桌面操作分开验收。
- 本机已有 `wuji-bottle-agent`（基线 1116add），`real_proxy.py` 定义了 look、state、inspect_pixel、preview、goto 和 hand。`real_backend.py` 的预演会检查工作区和手到桌面间距。`wuji_rig.py` 将手和臂分开，仿真相机只有纯色图。观测接口还需要帧号和页面坐标换算。
- 本机的 `wuji-bottle-agent/vendor/HexaShell` 为 56444f0e59a9412d17a964624063c5040d7b53c6。可单独使用 `hexashell.real.franka.arm.Fr3` 和 `planner.plan_line` 离线计算轨迹，无需加载现场配置。
- 目前没有本地 SkyRUA 副本。上一次 GitHub 检索遇到沙箱 DNS 限制，自动审批服务又返回 403。第一轮先用可替换的独立模拟页面，记录与原生 Board 的差距。不要把该实验计为 SkyRUA 或 Mac 端验收。
- 真机前置问题包括上游驱动初始化可能写入、右手抓取中心待复核、相机标定误差、手部几何近似和断联停止。后续需要单独验证只读驱动、现场独立审批、硬件急停和失联保护。首轮不提供真机入口，不复制现场配置、标定、视频或访问凭据。

后续按日期追加实验条件、观察结果、失败原因、可复用方法及下一步。阶段标准见[总方案](../README.md)。

## 2026-12-29 · Demo 01，选瓶与悬停

**实现范围**　新增独立网页验证 M0 的操作设计和 M1 的运动学回放。采用 2 种位置布局和 3 种颜色排列，共 6 个场景。斜视图容易把不同高度的物体看成同一位置，调整了瓶间距，并保留俯视图。点击 SVG 的瓶身命中区域或同编号按钮就能选中对象。点击空白、换目标、换场景或重置都会清除旧计划。预演不移动，回放需要独立点击，计划在 60 秒后失效。中止时冻结当前画面。脚本演示自动完成这些步骤并在日志中标注。

**复用方式**　[planner.py](../planner.py) 从 HexaShell 读取 FR3 运动学与 READY 关节角，复用 `wuji_rig.make_arm` 和 `path_table_clearance`。采用合成的 170 mm 工具与三个近似胶囊，使用 `plan_line` 到达瓶子正上方的固定高度。只导出仿真的采样时间、角度、关节点坐标和间距。原始模拟相机是纯色图，Demo 改用 [scene.js](../demo/scene.js) 的正交投影示意图。回放按采样时间插值，手部只做示意。没有动力学、真实标定、深度采样、瓶身碰撞或手指接触判断。

**通信方式**　[serve.py](../serve.py) 只提供首页和六个固定目标的 `GET /api/preview/{0..5}`。默认使用 [预计算轨迹](../demo/paths.js)，可选本机重新计算。网页会丢弃过期请求的响应。离线文件和 HTTP 两种方式下，计划状态和回放都在单个浏览器页面中，刷新后清空。导出日志包含动作、时间、选中位置、计划编号、预演耗时和到位误差。没有任意 Python 输入框或执行接口。服务没有账号认证，限本地合成数据使用，不可用于真机。

**验证记录**　4 项 Node 测试和 4 项 Python 测试通过。Node 用模拟 DOM 和虚拟时钟执行页面脚本，覆盖六个场景、选错瓶、过期、取消、迟到响应和异常数据。Python 用内存请求测试 HTTP 处理器，并逐条重算六条路径，与内置数据一致。每条路径含 27 至 33 个时间点，末端到悬停目标的误差均小于 1 mm。误差按导出的模拟 TCP 与蓝瓶上方目标的欧氏距离计算，只用于本例回放判定。另用 librsvg 检查合成视图并生成[第一场景动图](preview.gif)。

在仓库根目录复现，基础套件使用 Node 和 Python 3.10+。没有外部项目时会跳过重算测试。

```bash
node tests/demo.test.js
python3 -m unittest discover -s tests -v
# 可选，使用已有仿真依赖运行完整测试
PLANNER_ROOT=../wuji-bottle-agent python3 -m unittest discover -s tests -v
# 可选，修改合成几何后重新生成 demo/paths.js
python3 planner.py ../wuji-bottle-agent
```

**阻塞与后续**　沙箱拒绝创建套接字，Chrome 初始化也受限。两次自动审批均因审批模型不可用返回 403。未实际监听端口、启动浏览器、建立 SSH 或调用 Skydive。下一轮在 Mac 上按 README 分别验证离线与 HTTP 模式，记录是否能直接点击目标、延迟、误选和人工介入。再用相同任务对照原生 SkyRUA，比较接口差异。保留此 Demo 作为低依赖对照。

## 2026-12-29 · Windows 先测，Mac 复测

[打包脚本](../package_demo.py) 为两个系统生成同一份内嵌样式、脚本和轨迹的 HTML，分别附上中文使用说明。Windows 文本采用 UTF-8 BOM 和 CRLF，网页补充微软雅黑字体及低高度屏幕布局。解压后直接打开，无需安装或启动服务。先用脚本演示检查动画，再刷新页面让 Skydive 自行点选。两台电脑分别记录场景 01、02 的预演目标和结果，关闭页面前导出 JSON。

打包后用 `unzip -t` 检查两个 ZIP，解压到含空格和中文的目录，逐字节确认页面一致。设定 `DEMO_HTML` 指向各包的 Start.html，分别执行 `node tests/demo.test.js`，每包四项测试通过，覆盖六个场景。Python 五项测试通过，含重新计算轨迹和检查包内容。测试环境为 Linux，页面逻辑使用模拟 DOM，尚未在 Windows 和 macOS 的真实浏览器或 Skydive 客户端上验收。
