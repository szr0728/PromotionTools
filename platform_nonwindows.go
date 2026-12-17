//go:build !windows

package main

// installFramelessHitTest 在非 Windows 平台无需补缩放命中区：
// macOS 的系统窗口自带边缘缩放，不需要子类化窗口过程。
func installFramelessHitTest() {}
