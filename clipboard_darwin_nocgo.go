//go:build darwin && !cgo

package main

import "errors"

// writeRichClipboard 在未开启 cgo 的 darwin 构建里不可用。
// wails build 在 macOS 上默认开启 cgo，所以正常打包不会走到这里。
func writeRichClipboard(htmlContent, plainText string) error {
	return errors.New("当前构建未开启 cgo，无法写入 macOS 富文本剪贴板")
}
