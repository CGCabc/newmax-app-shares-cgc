# -*- coding: utf-8 -*-
"""
中宝 ERP 客户端（「睿择 ERP 外网客户端」Xdwlnet = 中宝数智供应链管理系统）桌面自动导出脚本。

在已登录的中宝客户端窗口里，用真实鼠标键盘完成两步数据导出（2026-12-31 在 1920×1080 最大化窗口下实测）：
  1. 仓库管理 → 库存管理 → 「商品库存查询」→ 勾选「显示零库存商品」→ 刷新 → 商品信息表格右键「文件导出」
     → 另存为 xlsx（商品编码、品名规格、生产企业、单位、包装规格、仓库库存、业务库存、最近进价、国零价、零售编码）
  2. 进货管理 → 进货业务单查询 → 「入库单查询」→ 业务日期设为 [今天 − days, 今天] → 勾选 购进 / 购退 / 冲差 / 估价调整（通览用）
     → 刷新 → 点「导出」→ 「Export Excel File」另存为 xlsx（与《看板数据.xlsx》「采购 入库日期」同 36 列）
然后调用 tools/daily_zb_update.py --stock … --inbound … 完成中宝库存与供应商入库金额的重算
（写入 <appData>/daily-sales/latest.json，主应用自动应用）。

前提（不满足时以 JSON 错误退出、不改动数据）：
  - 中宝客户端窗口已打开并已登录（窗口标题含「中宝数智供应链管理系统」），登录态由客户端自己保持；
  - 屏幕为 1920×1080（物理像素，100% 缩放）且桌面未锁定；操作期间脚本会把中宝窗口最大化并置前、移动鼠标，
    请不要同时在电脑上操作（若正在共享屏幕建议先停止共享）；
  - 新版界面 / 其它分辨率下坐标可能不同，需按实际界面重新实测调整下面的坐标常量。
本脚本不读取、不保存、不输入任何账号密码。

用法：
  python -I -X utf8 tools/zb_desktop_export.py [--stock-out <xlsx>] [--inbound-out <xlsx>] [--days 180]
                                               [--app-data <dir>] [--no-update] [--no-close]
  缺省输出：<appData>/zb-export/zb_stock_<时间>.xlsx 与 zb_inbound_<时间>.xlsx
  --no-update：只导出，不调用 daily_zb_update.py
退出码：0 = 成功；1 = 失败（stdout 输出一行 JSON，含 error）。
"""
import sys
import os
import re
import json
import time
import ctypes
import argparse
import datetime
import subprocess

try:
    ctypes.windll.shcore.SetProcessDpiAwareness(2)
except Exception:
    pass

try:
    import win32api
    import win32con
    import win32gui
    import win32clipboard
except Exception as e:  # pragma: no cover
    print(json.dumps({"ok": False, "error": "缺少 pywin32（win32api/win32gui/win32clipboard）：" + str(e)}, ensure_ascii=False))
    sys.exit(1)

HERE = os.path.dirname(os.path.abspath(__file__))
UPDATE_SCRIPT = os.path.join(HERE, "daily_zb_update.py")
DEFAULT_APP_DATA = r"C:/Users/EDY/.newmax/app-data/app-efe67657-0128-4a3c-ab67-847895b695f5"

TITLE_KW = "中宝数智供应链管理系统"
WIN_STOCK = "商品库存查询"
WIN_INBOUND = "入库单查询"
MAIN_HWND = 0

# ---- 坐标常量（物理像素，1920×1080，中宝主窗口最大化，2026-12-31 实测） ----
# 主菜单栏（鼠标点击展开，子菜单用悬停展开）
PT_MENU_WAREHOUSE = (310, 47)       # 菜单「仓库管理」
PT_MENU_STOCK_MGMT = (360, 96)      # 「仓库管理」→「库存管理」（悬停展开子菜单）
PT_MENU_STOCK_QUERY = (500, 100)    # 「库存管理」→「商品库存查询」
PT_MENU_PURCHASE = (247, 47)        # 菜单「进货管理」
PT_MENU_INBOUND_BILL = (270, 203)   # 「进货管理」→「进货业务单据查询」（悬停展开子菜单）
PT_MENU_INBOUND_QUERY = (480, 240)  # 「进货业务单据查询」→「入库单查询」
# 「商品库存查询」窗口内
PT_STOCK_CHK_ZERO = (311, 358)      # 复选框「显示零库存商品」（新窗口默认未勾选）
PT_STOCK_REFRESH = (354, 906)       # 按钮「刷新(R)」
PT_STOCK_TABLE_RT = (960, 480)      # 商品信息表格内右键
PT_STOCK_EXPORT_ITEM = (1000, 543)  # 右键菜单「文件导出」（第二项下方；第一项是「表格打印」）
# 「入库单查询」窗口内
PT_INB_START_DATE = (528, 232)      # 业务日期：开始日期框（点击后选中「日」段）
PT_INB_CHK_RET = (497, 319)         # 复选框「购退记录」（「购进记录」新窗口默认已勾选，不要点）
PT_INB_CHK_DIFF = (602, 319)        # 复选框「冲差记录」
PT_INB_CHK_ADJ = (705, 319)         # 复选框「估价调整（通览用）」
PT_INB_REFRESH = (906, 198)         # 工具栏「刷新(F)」
PT_INB_EXPORT = (844, 198)          # 工具栏「导出」

VK_LEFT = 0x25
VK_TAB = 0x09
VK_ENTER = 0x0D
VK_ESCAPE = 0x1B


def out_json(obj):
    print(json.dumps(obj, ensure_ascii=False))


def fail(msg, extra=None):
    o = {"ok": False, "error": msg}
    if extra:
        o.update(extra)
    out_json(o)
    sys.exit(1)


def sleep(s):
    time.sleep(s)


def tap(vk, n=1, gap=0.22):
    for _ in range(n):
        win32api.keybd_event(vk, 0, 0, 0)
        time.sleep(0.05)
        win32api.keybd_event(vk, 0, win32con.KEYEVENTF_KEYUP, 0)
        time.sleep(gap)


def click(x, y, right=False):
    win32api.SetCursorPos((int(x), int(y)))
    time.sleep(0.12)
    if right:
        win32api.mouse_event(win32con.MOUSEEVENTF_RIGHTDOWN, 0, 0, 0, 0)
        time.sleep(0.06)
        win32api.mouse_event(win32con.MOUSEEVENTF_RIGHTUP, 0, 0, 0, 0)
    else:
        win32api.mouse_event(win32con.MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
        time.sleep(0.06)
        win32api.mouse_event(win32con.MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)


def hover(x, y, sec=1.2):
    """把鼠标移到 (x, y) 并停留，用于展开菜单子项。"""
    win32api.SetCursorPos((int(x), int(y)))
    sleep(sec)


def wait_windows(title_kw, timeout=8.0):
    """轮询等待标题含 title_kw 的可见窗口（含中宝 MDI 子窗口）出现。"""
    t0 = time.time()
    while time.time() - t0 < timeout:
        hs = find_windows(title_kw)
        if hs:
            return hs
        sleep(0.4)
    return []


def type_text(s):
    """逐字符键入（VkKeyScan；数字与常见字符）。"""
    for ch in str(s):
        r = win32api.VkKeyScan(ch)
        if r == -1:
            fail("无法键入字符：" + repr(ch))
        vk = r & 0xFF
        shift = (r >> 8) & 1
        if shift:
            win32api.keybd_event(0x10, 0, 0, 0)
            time.sleep(0.02)
        win32api.keybd_event(vk, 0, 0, 0)
        time.sleep(0.04)
        win32api.keybd_event(vk, 0, win32con.KEYEVENTF_KEYUP, 0)
        if shift:
            win32api.keybd_event(0x10, 0, win32con.KEYEVENTF_KEYUP, 0)
        time.sleep(0.06)


def _get_clip():
    old = None
    try:
        win32clipboard.OpenClipboard()
        try:
            if win32clipboard.IsClipboardFormatAvailable(win32con.CF_UNICODETEXT):
                old = win32clipboard.GetClipboardData(win32con.CF_UNICODETEXT)
        except Exception:
            old = None
        win32clipboard.CloseClipboard()
    except Exception:
        old = None
    return old


def _set_clip(text):
    try:
        win32clipboard.OpenClipboard()
        win32clipboard.EmptyClipboard()
        win32clipboard.SetClipboardText(text, win32con.CF_UNICODETEXT)
        win32clipboard.CloseClipboard()
        return True
    except Exception:
        return False


def _find_save_dialog(timeout=12.0):
    """等待「另存为 / Export Excel File」对话框出现并返回其 HWND（找不到返回 0）。"""
    t0 = time.time()
    while time.time() - t0 < timeout:
        found = []

        def cb(h, l):
            try:
                if win32gui.IsWindowVisible(h) and win32gui.GetClassName(h) == "#32770":
                    t = win32gui.GetWindowText(h)
                    if t in ("另存为", "Export Excel File") or "另存为" in t or "Export" in t:
                        found.append(h)
            except Exception:
                pass

        try:
            win32gui.EnumWindows(cb, None)
        except Exception:
            pass
        if found:
            # 优先返回带「文件名」输入框的对话框（标题同为「另存为」的提示弹窗 / 错误弹窗没有 Edit）
            for h in found:
                if _dialog_edit(h):
                    return h
            return found[0]
        sleep(0.25)
    return 0


def _dialog_edit(dlg):
    """对话框「文件名」输入框：可见的 Edit 子控件里最宽的一个（找不到返回 0）。"""
    edits = []

    def cb(h, l):
        try:
            if win32gui.IsWindowVisible(h) and win32gui.GetClassName(h) == "Edit":
                edits.append(h)
        except Exception:
            pass

    try:
        win32gui.EnumChildWindows(dlg, cb, None)
    except Exception:
        pass
    best, bestw = 0, -1
    for h in edits:
        try:
            r = win32gui.GetWindowRect(h)
            w = r[2] - r[0]
        except Exception:
            continue
        if w > bestw:
            best, bestw = h, w
    return best


def _dialog_save_button(dlg):
    """对话框「保存(S)」按钮（找不到返回 0）。"""
    btns = []

    def cb(h, l):
        try:
            if win32gui.IsWindowVisible(h) and win32gui.GetClassName(h) == "Button":
                t = win32gui.GetWindowText(h)
                if "保存" in t or "Save" in t:
                    btns.append(h)
        except Exception:
            pass

    try:
        win32gui.EnumChildWindows(dlg, cb, None)
    except Exception:
        pass
    for b in btns:
        t = win32gui.GetWindowText(b)
        if ("保存" in t or "Save" in t) and ("不" not in t):
            return b
    return btns[0] if btns else 0


def _paste_keys():
    """发送 Ctrl+V。"""
    win32api.keybd_event(0x11, 0, 0, 0)
    time.sleep(0.06)
    win32api.keybd_event(0x56, 0, 0, 0)
    time.sleep(0.06)
    win32api.keybd_event(0x56, 0, win32con.KEYEVENTF_KEYUP, 0)
    time.sleep(0.06)
    win32api.keybd_event(0x11, 0, win32con.KEYEVENTF_KEYUP, 0)
    time.sleep(0.2)


def _enter_key():
    win32api.keybd_event(0x0D, 0, 0, 0)
    time.sleep(0.06)
    win32api.keybd_event(0x0D, 0, win32con.KEYEVENTF_KEYUP, 0)
    time.sleep(0.2)


def saveas(path):
    """在「另存为 / Export Excel File」对话框里填文件名并保存。

    2026-12-31 实测：对话框刚打开时文件名框不一定拿到焦点，直接粘贴偶尔丢字；
    因此先等对话框出现 → 给文件名 Edit 发 WM_SETTEXT → 点「保存(S)」按钮（找不到则 WM_COMMAND IDOK）；
    若 1.5 秒后对话框还在，再回退到「聚焦文件名框 → Ctrl+A → Ctrl+V → Enter」。"""
    path = os.path.normpath(path)
    dlg = _find_save_dialog(12.0)
    if not dlg:
        fail("未出现「另存为」对话框（导出未进入保存步骤）")
    try:
        win32gui.SetForegroundWindow(dlg)
    except Exception:
        pass
    sleep(0.4)
    edit = _dialog_edit(dlg)
    if edit:
        try:
            win32gui.SendMessage(edit, win32con.WM_SETTEXT, 0, path)
        except Exception:
            pass
        sleep(0.35)
    btn = _dialog_save_button(dlg)
    if btn:
        try:
            win32gui.PostMessage(btn, win32con.BM_CLICK, 0, 0)
        except Exception:
            pass
    else:
        try:
            win32gui.PostMessage(dlg, win32con.WM_COMMAND, 1, 0)
        except Exception:
            pass
    sleep(1.2)
    if not win32gui.IsWindow(dlg) or not win32gui.IsWindowVisible(dlg):
        return
    # 回退：聚焦文件名框，全选后粘贴路径，回车
    old = _get_clip()
    if edit:
        try:
            r = win32gui.GetWindowRect(edit)
            click((r[0] + r[2]) // 2, (r[1] + r[3]) // 2)
            sleep(0.25)
            win32api.keybd_event(0x11, 0, 0, 0)
            win32api.keybd_event(0x41, 0, 0, 0)
            win32api.keybd_event(0x41, 0, win32con.KEYEVENTF_KEYUP, 0)
            win32api.keybd_event(0x11, 0, win32con.KEYEVENTF_KEYUP, 0)
            sleep(0.15)
        except Exception:
            pass
    if _set_clip(path):
        sleep(0.2)
        _paste_keys()
        sleep(0.4)
        _enter_key()
        sleep(1.0)
        if old is not None:
            _set_clip(old)
    if win32gui.IsWindow(dlg) and win32gui.IsWindowVisible(dlg):
        # 最后再点一次保存按钮
        btn = _dialog_save_button(dlg)
        if btn:
            try:
                win32gui.PostMessage(btn, win32con.BM_CLICK, 0, 0)
            except Exception:
                pass
            sleep(1.0)
    if win32gui.IsWindow(dlg) and win32gui.IsWindowVisible(dlg):
        # 关闭残留的提示框 / 另存为对话框（例如「文件名无效」弹窗），避免挡住后续界面
        for _ in range(3):
            tap(VK_ESCAPE)
            sleep(0.4)
            if win32gui.GetClassName(win32gui.GetForegroundWindow()) != "#32770":
                break
        fail("另存为对话框未能自动完成（文件名：" + os.path.basename(path) + "）")


def find_main_window():
    """中宝主窗口 HWND（顶层窗口，标题含 TITLE_KW，类名为 WindowsForms）。"""
    found = [0]

    def cb(h, l):
        try:
            if win32gui.IsWindowVisible(h) and TITLE_KW in win32gui.GetWindowText(h) and win32gui.GetClassName(h).startswith("WindowsForms"):
                found[0] = h
        except Exception:
            pass

    win32gui.EnumWindows(cb, None)
    return found[0]


def find_windows(title_kw):
    """查找可见的、标题包含 title_kw 的窗口（顶层窗口 + 中宝主窗口的 MDI 子窗口），去重。"""
    hits = []

    def cb(h, l):
        try:
            if win32gui.IsWindowVisible(h) and title_kw in win32gui.GetWindowText(h):
                hits.append(h)
        except Exception:
            pass

    win32gui.EnumWindows(cb, None)
    main = find_main_window()
    if main:
        try:
            win32gui.EnumChildWindows(main, cb, None)
        except Exception:
            pass
    seen = set()
    out = []
    for h in hits:
        if h not in seen:
            seen.add(h)
            out.append(h)
    return out


def close_windows(title_kw):
    hs = find_windows(title_kw)
    for h in hs:
        try:
            win32gui.PostMessage(h, win32con.WM_CLOSE, 0, 0)
        except Exception:
            pass
    if hs:
        sleep(1.0)
    return len(hs)


def wait_file(path, timeout=40.0):
    """等待导出文件出现且大小稳定。返回 (ok, size)。"""
    t0 = time.time()
    last = -1
    stable = 0
    while time.time() - t0 < timeout:
        try:
            if os.path.isfile(path):
                sz = os.path.getsize(path)
                if sz > 0 and sz == last:
                    stable += 1
                    if stable >= 3:
                        return True, sz
                else:
                    stable = 0
                last = sz
        except OSError:
            pass
        time.sleep(0.6)
    try:
        if os.path.isfile(path) and os.path.getsize(path) > 0:
            return True, os.path.getsize(path)
    except OSError:
        pass
    return False, 0


def check_xlsx(path):
    """检查 xlsx 是合法 zip 且含 xl/workbook.xml；返回 True/False。"""
    try:
        import zipfile
        with zipfile.ZipFile(path) as z:
            return "xl/workbook.xml" in z.namelist()
    except Exception:
        return False


def ensure_foreground(hwnd):
    try:
        win32gui.ShowWindow(hwnd, win32con.SW_MAXIMIZE)
    except Exception:
        pass
    sleep(0.3)
    if win32gui.GetForegroundWindow() != hwnd:
        try:
            win32gui.SetForegroundWindow(hwnd)
        except Exception:
            pass
        sleep(0.5)
    if win32gui.GetForegroundWindow() != hwnd:
        # 再试一次：最小化再恢复
        try:
            win32gui.ShowWindow(hwnd, win32con.SW_MINIMIZE)
            time.sleep(0.3)
            win32gui.ShowWindow(hwnd, win32con.SW_MAXIMIZE)
            time.sleep(0.3)
            win32gui.SetForegroundWindow(hwnd)
        except Exception:
            pass
        sleep(0.5)
    return win32gui.GetForegroundWindow() == hwnd


def menu_open_stock():
    """鼠标导航：仓库管理 → 库存管理（悬停）→ 商品库存查询。"""
    ensure_foreground(MAIN_HWND)
    tap(VK_ESCAPE)
    sleep(0.2)
    click(*PT_MENU_WAREHOUSE)
    sleep(0.8)
    hover(*PT_MENU_STOCK_MGMT, 1.2)
    click(*PT_MENU_STOCK_QUERY)
    sleep(2.5)


def menu_open_inbound():
    """鼠标导航：进货管理 → 进货业务单据查询（悬停）→ 入库单查询。"""
    ensure_foreground(MAIN_HWND)
    tap(VK_ESCAPE)
    sleep(0.2)
    click(*PT_MENU_PURCHASE)
    sleep(0.8)
    hover(*PT_MENU_INBOUND_BILL, 1.2)
    click(*PT_MENU_INBOUND_QUERY)
    sleep(3.0)


def set_date_start(target_date):
    """设置入库单查询「业务日期」的开始日期（点击后选中「日」段 → 输入日 → 左移输入月；
    年份不同时再左移输入年；Tab 确认）。2026-12-31 实测：点击开始日期框后「日」段被选中。"""
    y, m, d = target_date.year, target_date.month, target_date.day
    click(*PT_INB_START_DATE)
    sleep(0.5)
    type_text("%02d" % d)
    tap(VK_LEFT)
    type_text("%02d" % m)
    if y != datetime.date.today().year:
        tap(VK_LEFT)
        type_text("%04d" % y)
    tap(VK_TAB)
    sleep(0.4)


def do_export(stock_out, inbound_out, days):
    global MAIN_HWND
    hwnd = find_main_window()
    if not hwnd:
        fail("未找到中宝客户端窗口（标题含「中宝数智供应链管理系统」）。请先打开「睿择 ERP 外网客户端」并登录。")
    MAIN_HWND = hwnd

    sw = win32api.GetSystemMetrics(0)
    sh = win32api.GetSystemMetrics(1)
    if sw < 1900 or sh < 1000:
        fail("屏幕分辨率不符合脚本坐标前提（需要 1920×1080）：当前 %dx%d" % (sw, sh))

    if not ensure_foreground(hwnd):
        fail("无法把中宝窗口切到前台（可能被锁屏、被其他窗口独占，或正在共享屏幕）")

    # 先关闭已打开的两个查询窗口，保证每次都是「新窗口默认状态」（默认：显示零库存未勾、业务日期=今天~今天、仅勾购进记录）
    for kw in (WIN_STOCK, WIN_INBOUND):
        close_windows(kw)

    tap(VK_ESCAPE)
    sleep(0.2)

    # ---------------- 1. 商品库存查询 ----------------
    if os.path.isfile(stock_out):
        os.remove(stock_out)
    menu_open_stock()
    if not wait_windows(WIN_STOCK):
        fail("菜单操作后未找到「商品库存查询」窗口（界面可能改版）。")
    click(*PT_STOCK_CHK_ZERO)       # 勾选「显示零库存商品」
    sleep(0.6)
    click(*PT_STOCK_REFRESH)        # 刷新
    sleep(5.0)
    click(*PT_STOCK_TABLE_RT, right=True)
    sleep(1.3)
    click(*PT_STOCK_EXPORT_ITEM)    # 文件导出
    sleep(2.2)
    saveas(stock_out)
    ok, sz = wait_file(stock_out, 40)
    if not ok or not check_xlsx(stock_out):
        fail("商品库存查询导出文件未生成或不是有效 xlsx：" + stock_out)
    stock_size = sz
    close_windows(WIN_STOCK)
    sleep(0.5)

    # ---------------- 2. 入库单查询 ----------------
    if os.path.isfile(inbound_out):
        os.remove(inbound_out)
    menu_open_inbound()
    if not wait_windows(WIN_INBOUND):
        fail("菜单操作后未找到「入库单查询」窗口（界面可能改版）。")
    today = datetime.date.today()
    start = today - datetime.timedelta(days=int(days))
    set_date_start(start)
    click(*PT_INB_CHK_RET)          # 购退记录
    sleep(0.45)
    click(*PT_INB_CHK_DIFF)         # 冲差记录
    sleep(0.45)
    click(*PT_INB_CHK_ADJ)          # 估价调整（通览用）
    sleep(0.45)
    click(*PT_INB_REFRESH)          # 刷新(F)
    sleep(12.0)
    click(*PT_INB_EXPORT)           # 导出
    sleep(2.5)
    saveas(inbound_out)
    ok, sz = wait_file(inbound_out, 40)
    if not ok or not check_xlsx(inbound_out):
        fail("入库单查询导出文件未生成或不是有效 xlsx：" + inbound_out)
    inbound_size = sz
    close_windows(WIN_INBOUND)

    return {
        "stockFile": stock_out, "stockBytes": stock_size,
        "inboundFile": inbound_out, "inboundBytes": inbound_size,
        "inboundStart": start.isoformat(), "inboundEnd": today.isoformat(),
    }


def main():
    ap = argparse.ArgumentParser(description="中宝 ERP 客户端桌面自动导出（商品库存查询 + 入库单查询）并重算应用数据")
    ap.add_argument("--stock-out", default="", help="商品库存查询导出 xlsx 路径（缺省 <appData>/zb-export/zb_stock_<时间>.xlsx）")
    ap.add_argument("--inbound-out", default="", help="入库单查询导出 xlsx 路径（缺省 <appData>/zb-export/zb_inbound_<时间>.xlsx）")
    ap.add_argument("--days", type=int, default=240, help="入库单查询「业务日期」开始日期 = 今天 − days（缺省 240 天，结束 = 今天；底本采购表自 2026-06-04 起）")
    ap.add_argument("--app-data", default=DEFAULT_APP_DATA, help="NewMax 应用数据目录")
    ap.add_argument("--no-update", action="store_true", help="只导出，不调用 tools/daily_zb_update.py")
    ap.add_argument("--no-close", action="store_true", help="导出后不关闭查询窗口")
    args = ap.parse_args()

    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    out_dir = os.path.join(args.app_data, "zb-export")
    os.makedirs(out_dir, exist_ok=True)
    # 另存为对话框的「文件名」框不接受正斜杠（会提示「文件名无效」），统一规范化为反斜杠路径
    stock_out = os.path.normpath(os.path.abspath(args.stock_out)) if args.stock_out else os.path.normpath(os.path.join(out_dir, "zb_stock_%s.xlsx" % stamp))
    inbound_out = os.path.normpath(os.path.abspath(args.inbound_out)) if args.inbound_out else os.path.normpath(os.path.join(out_dir, "zb_inbound_%s.xlsx" % stamp))
    for p in (stock_out, inbound_out):
        d = os.path.dirname(p)
        if d:
            os.makedirs(d, exist_ok=True)

    try:
        res = do_export(stock_out, inbound_out, args.days)
    except SystemExit:
        raise
    except Exception as e:
        fail("导出过程异常：" + (str(e) or e.__class__.__name__))

    result = {"ok": True}
    result.update(res)
    if args.no_update:
        out_json(result)
        return 0

    # 调用 daily_zb_update.py 重算（中宝库存 + 供应商入库金额）并写 latest.json
    cmd = [sys.executable, "-I", "-X", "utf8", UPDATE_SCRIPT, "--stock", stock_out, "--inbound", inbound_out, "--app-data", args.app_data]
    try:
        pr = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=600)
    except Exception as e:
        fail("导出成功但运行 daily_zb_update.py 失败：" + str(e), {"export": res})
    out = (pr.stdout or "").strip()
    upd = None
    for line in reversed(out.splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            try:
                upd = json.loads(line)
                break
            except Exception:
                pass
    result["update"] = upd if upd is not None else {"ok": False, "stdout": out[-1500:], "stderr": (pr.stderr or "")[-800:]}
    if pr.returncode != 0 or not (upd and upd.get("ok")):
        result["ok"] = False
        result["error"] = "导出成功，但 daily_zb_update.py 重算失败"
        out_json(result)
        return 1
    out_json(result)
    return 0


if __name__ == "__main__":
    sys.exit(main())
