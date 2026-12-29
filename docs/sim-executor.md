# 双臂模拟执行器

每个浏览器 WebSocket 会话有独立状态。没有 SDK、硬件指令或真实设备反馈。服务器只监听回环地址，远程使用沿用 SSH 转发。

```bash
python3 -m pip install -r requirements-panel.txt
python3 panel.py
# 可选：停止上面的服务后换用 MuJoCo 正向运动学
python3 -m pip install 'mujoco>=3.2,<4'
python3 panel.py --model mujoco
```

打开 http://127.0.0.1:28960/ 。默认使用纯 Python 骨架，可切换到只读顶视相机。两个后端使用相同的简化几何，每只手 5 指、每指 4 个转动关节。手腕位姿直接给定，RPY 是按度累加的欧拉角分量，旋转矩阵为 Rz Ry Rx。MuJoCo 使用生成的 MJCF 和 mj_forward，页面显示手指关节投影。这里没有 FR3 七轴逆解、实际 Wuji 网格、接触力、抓取物理或双臂防碰撞。模拟边界不可作为设备限位。

1. 按 1 / 2 切换键盘控制臂。W/S、A/D、Q/E 分别调整 Y、X、Z。旋转按钮使用独立角度步长。平移与旋转每轴限于 ±100 mm 和 ±45°。
2. 预选不运动。P 加载所选模板的模拟预抓起点。G 每次沿闭合轨迹前进 10 个百分点。每个采样帧都更新 20 维关节角和手指位置，百分比显示最邻近采样进度。
3. 闭合到 100% 后，R 每次沿释放索引前进 10 个百分点。首次释放经过原记录的保持段，因此可能较慢。独立释放轨迹不支持任意中途反向播放。O 仅恢复合成张开姿态。
4. Esc 清空排队帧并冻结两侧，重置回到合成初态。断开连接丢弃会话。重置、预抓和合成张开是离散模拟定位，不能用于硬件。相机、实录与模拟关节各自独立。

## 接入离线示教

按照[回看文档](hand-review.md)准备独立导出目录，设置 WUJI_TEMPLATES 或传入 --templates。原回看页面保留全部记录。模拟器仅考虑左 l02_ep22 和右 r03_ep06，且要求有匹配的 review.json、没有异常原因、逐帧标记和各项复核计数均无异常。其余记录仅回看。加载的是 preview.json 的实测 q，不使用历史 action 下发。无外部数据时可选择合成手型。

控制协议沿用 /control。空模板代表合成手型。

```jsonl
{"id":1,"side":"right","key":"p","step":5,"template":""}
{"id":2,"side":"right","key":"g","step":5,"template":""}
```

请求序号连续。轨迹指令返回同序号的 running 更新和 done 终态，另有 rejected 和 stopped。前端等待期间只允许停止，旧序号回执失效。双手快照包含 xyz、rpy、q、points、template、phase、frame、percent、actual。frame 是导出片段的行索引。percent 记录已完成请求，actual 表示当前采样帧的阶段进度。done 只表明指令完成，不判断抓取是否成功。

## 测试

```bash
node tests/panel.test.js
python3 -m unittest discover -s tests -v
```

安装 MuJoCo 后会额外比较两种后端的三维关节坐标。实录集成测试需要配置 WUJI_TEMPLATES。修改示教准入条件前需复核数据版本、左右手和相应离线报告。
