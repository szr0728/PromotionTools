//go:build windows

package main

import (
	"syscall"
	"unsafe"
)

// 无边框窗口会丢掉系统提供的可缩放边框，这里通过子类化窗口过程处理
// WM_NCHITTEST，把窗口四边与四角的几个像素重新映射成缩放命中区。
// Wails 自带的 frameless 缩放通道保留作为兜底，两者不冲突。
const (
	wmNCHitTest = 0x0084
	gwlWndProc  = ^uintptr(3) // -4，按无符号保存

	htLeft        = 10
	htRight       = 11
	htTop         = 12
	htTopLeft     = 13
	htTopRight    = 14
	htBottom      = 15
	htBottomLeft  = 16
	htBottomRight = 17

	resizeBorder = 6 // 逻辑像素，命中区宽度
)

var (
	user32                  = syscall.NewLazyDLL("user32.dll")
	procSetWindowLongPtrW   = user32.NewProc("SetWindowLongPtrW")
	procCallWindowProcW     = user32.NewProc("CallWindowProcW")
	procDefWindowProcW      = user32.NewProc("DefWindowProcW")
	procGetWindowRect       = user32.NewProc("GetWindowRect")
	procGetCursorPos        = user32.NewProc("GetCursorPos")
	procIsZoomed            = user32.NewProc("IsZoomed")
	procGetDpiForWindow     = user32.NewProc("GetDpiForWindow")
	procFindWindowW         = user32.NewProc("FindWindowW")

	hitTestCallback uintptr // 保存回调地址，避免被 GC 回收
	hitTestOldProc  uintptr
	hitTestActive   bool
)

type winRect struct {
	Left   int32
	Top    int32
	Right  int32
	Bottom int32
}

type winPoint struct {
	X int32
	Y int32
}

// installFramelessHitTest 给主窗口装上边缘缩放命中区。
func installFramelessHitTest() {
	title, err := syscall.UTF16PtrFromString(appName)
	if err != nil {
		return
	}
	hwnd, _, _ := procFindWindowW.Call(0, uintptr(unsafe.Pointer(title)))
	if hwnd == 0 {
		return
	}

	if hitTestCallback == 0 {
		hitTestCallback = syscall.NewCallback(framelessWndProc)
	}
	old, _, _ := procSetWindowLongPtrW.Call(hwnd, gwlWndProc, hitTestCallback)
	if old == 0 {
		return
	}
	hitTestOldProc = old
	hitTestActive = true
}

func framelessWndProc(hwnd uintptr, msg uint32, wParam, lParam uintptr) uintptr {
	if msg == wmNCHitTest {
		if hit := resizeHitTest(hwnd); hit != 0 {
			return hit
		}
	}

	if hitTestActive {
		ret, _, _ := procCallWindowProcW.Call(hitTestOldProc, hwnd, uintptr(msg), wParam, lParam)
		return ret
	}
	ret, _, _ := procDefWindowProcW.Call(hwnd, uintptr(msg), wParam, lParam)
	return ret
}

// resizeHitTest 返回光标所在边缘对应的缩放命中码，窗口内部返回 0。
func resizeHitTest(hwnd uintptr) uintptr {
	if zoomed, _, _ := procIsZoomed.Call(hwnd); zoomed != 0 {
		return 0
	}

	var rect winRect
	if ok, _, _ := procGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&rect))); ok == 0 {
		return 0
	}

	var pt winPoint
	if ok, _, _ := procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt))); ok == 0 {
		return 0
	}

	border := int32(resizeBorder)
	if dpi, _, _ := procGetDpiForWindow.Call(hwnd); dpi > 0 {
		scaled := int32(int(dpi) * resizeBorder / 96)
		if scaled > border {
			border = scaled
		}
	}

	x, y := pt.X, pt.Y
	onLeft := x >= rect.Left && x < rect.Left+border
	onRight := x <= rect.Right && x >= rect.Right-border
	onTop := y >= rect.Top && y < rect.Top+border
	onBottom := y <= rect.Bottom && y >= rect.Bottom-border

	switch {
	case onTop && onLeft:
		return htTopLeft
	case onTop && onRight:
		return htTopRight
	case onBottom && onLeft:
		return htBottomLeft
	case onBottom && onRight:
		return htBottomRight
	case onLeft:
		return htLeft
	case onRight:
		return htRight
	case onTop:
		return htTop
	case onBottom:
		return htBottom
	}

	return 0
}
