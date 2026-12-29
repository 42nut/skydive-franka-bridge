"""Create self-contained desktop simulation packages using only the Python standard library."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from serve import bundle

OPEN = {
    "Windows": "右键 ZIP，选择「全部解压」。双击 Start.html，建议使用新版 Microsoft Edge 或 Chrome。",
    "Mac": "双击 ZIP 解压，打开文件夹，双击 Start.html，建议使用新版 Safari 或 Chrome。",
}

GUIDE = """Skydive × Franka FR3    |    {system} 离线仿真

{open}
页面应显示「仅仿真」和「未连接硬件」。无需安装 Python 或 SDK。
页面使用预计算轨迹，不会连接机械臂。若只看到文件预览，请在浏览器中打开 Start.html。

一、先检查动画
点击「脚本演示」。约 5 秒后机械臂应停在蓝瓶上方。
这一步由内置脚本完成，不调用 Skydive。

二、测试交互
1. 刷新页面，从 SCENE 01 开始。点击画面中的蓝色瓶身。
2. 点击「预演轨迹」。此时应出现虚线，机械臂保持静止。
3. 在 60 秒内点「模拟执行」。第一场景的目标 XYZ 为 575 / 20 / 275 mm。
4. 确认显示「已到蓝瓶上方」。点「换个场景」，重新观察并重复。
5. 在页面底部点「导出 JSON」保存记录。刷新或关闭页面后记录会清空。

三、可选的 Skydive 测试
需另有可用的 Skydive 客户端和账号。刷新页面后，可将下面这段话发给 Skydive。

只操作当前仿真页面，不点击脚本演示。确认页面显示仅仿真，直接点击画面中的蓝色瓶身，
预演轨迹并读出目标 XYZ，再点击模拟执行。等回放结束，报告结果和误差。
换一个场景后重复一次。不要打开终端或其他程序。
"""


def build(output):
    output.mkdir(parents=True, exist_ok=True)
    html = bundle()
    for system, instruction in OPEN.items():
        guide = GUIDE.format(system=system, open=instruction)
        if system == "Windows":
            guide = guide.replace("\n", "\r\n")
        files = {"Start.html": html, "README.txt": guide.encode("utf-8-sig")}
        with ZipFile(output / f"Skydive-FR3-{system}.zip", "w") as archive:
            for name, data in files.items():
                archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)


if __name__ == "__main__":
    build(Path(__file__).resolve().parent / "releases")
