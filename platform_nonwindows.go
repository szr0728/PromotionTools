//go:build !windows

package main

import (
	"errors"
	"os/exec"
	"runtime"
	"strings"
)

// installFramelessHitTest 在非 Windows 平台无需补缩放命中区：
// macOS 的系统窗口自带边缘缩放，不需要子类化窗口过程。
func installFramelessHitTest() {}

// writeRichClipboard 把富文本写入系统剪贴板。
// macOS 上借助系统自带的 textutil 与 pbcopy，把 HTML 转成 RTF 后写入，
// 公众号编辑器粘贴时仍能保留加粗、颜色等格式。
func writeRichClipboard(htmlContent, plainText string) error {
	if runtime.GOOS != "darwin" {
		return errors.New("当前系统暂不支持富文本剪贴板")
	}

	cmd := exec.Command("/bin/sh", "-c", "textutil -convert rtf -stdin -stdout | pbcopy -Prefer rtf")
	cmd.Stdin = strings.NewReader(htmlContent)
	if err := cmd.Run(); err != nil {
		return errors.New("写入剪贴板失败，请稍后重试")
	}
	return nil
}
