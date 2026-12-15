//go:build windows

package main

import (
	"errors"
	"fmt"
	"syscall"
	"time"
	"unicode/utf16"
	"unsafe"
)

const (
	cfUnicodeText = 13
	gmemMoveable  = 0x0002
)

var (
	user32Clip   = syscall.NewLazyDLL("user32.dll")
	kernel32Clip = syscall.NewLazyDLL("kernel32.dll")

	procOpenClipboard    = user32Clip.NewProc("OpenClipboard")
	procCloseClipboard   = user32Clip.NewProc("CloseClipboard")
	procEmptyClipboard   = user32Clip.NewProc("EmptyClipboard")
	procSetClipboardData = user32Clip.NewProc("SetClipboardData")
	procRegisterFormatW  = user32Clip.NewProc("RegisterClipboardFormatW")
	procGlobalAlloc      = kernel32Clip.NewProc("GlobalAlloc")
	procGlobalLock       = kernel32Clip.NewProc("GlobalLock")
	procGlobalUnlock     = kernel32Clip.NewProc("GlobalUnlock")
	procGlobalFree       = kernel32Clip.NewProc("GlobalFree")
	procRtlMoveMemory    = kernel32Clip.NewProc("RtlMoveMemory")
)

// writeRichClipboard 把 HTML 以 CF_HTML 格式写入系统剪贴板，并附上纯文本兜底。
// 用户在公众号编辑器里 Ctrl+V 时，编辑器读取的正是 CF_HTML 这一段。
func writeRichClipboard(htmlContent, plainText string) error {
	formatName, err := syscall.UTF16PtrFromString("HTML Format")
	if err != nil {
		return err
	}
	htmlFormat, _, _ := procRegisterFormatW.Call(uintptr(unsafe.Pointer(formatName)))
	if htmlFormat == 0 {
		return errors.New("注册 HTML 剪贴板格式失败")
	}

	if !openClipboardWithRetry() {
		return errors.New("打开剪贴板失败，可能被其它程序占用，请稍后重试")
	}
	defer procCloseClipboard.Call()

	procEmptyClipboard.Call()

	htmlData := append([]byte(buildHTMLFormat(htmlContent)), 0)
	textData := utf16Bytes(plainText)

	written := false
	if handle := allocGlobal(textData); handle != 0 {
		if ok, _, _ := procSetClipboardData.Call(cfUnicodeText, handle); ok == 0 {
			procGlobalFree.Call(handle)
		} else {
			written = true
		}
	}
	if handle := allocGlobal(htmlData); handle != 0 {
		if ok, _, _ := procSetClipboardData.Call(htmlFormat, handle); ok == 0 {
			procGlobalFree.Call(handle)
		} else {
			written = true
		}
	}

	if !written {
		return errors.New("写入剪贴板失败")
	}
	return nil
}

// buildHTMLFormat 生成 CF_HTML 数据：头部四个偏移量都是「从数据起始位置算起的字节数”。
//
// 格式参考 Windows 官方 Clipboard Formats 文档：
//
//	Version:0.9
//	StartHTML:0000000105
//	EndHTML:0000012345
//	StartFragment:0000000141
//	EndFragment:0000012345
//	<html><body><!--StartFragment-->...<!--EndFragment--></body></html>
func buildHTMLFormat(fragment string) string {
	const headerTemplate = "Version:0.9\r\nStartHTML:%010d\r\nEndHTML:%010d\r\nStartFragment:%010d\r\nEndFragment:%010d\r\nSourceURL:about:blank\r\n"
	const prefix = "<html><body><!--StartFragment-->"
	const suffix = "<!--EndFragment--></body></html>"

	// 先用 0 占位算出头部长度，再回填真实偏移，保证十进制宽度一致。
	headerLength := len(fmt.Sprintf(headerTemplate, 0, 0, 0, 0))
	startFragment := headerLength + len(prefix)
	endFragment := startFragment + len(fragment)
	endHTML := endFragment + len(suffix)

	header := fmt.Sprintf(headerTemplate, headerLength, endHTML, startFragment, endFragment)
	return header + prefix + fragment + suffix
}

func openClipboardWithRetry() bool {
	for attempt := 0; attempt < 12; attempt++ {
		if ok, _, _ := procOpenClipboard.Call(0); ok != 0 {
			return true
		}
		time.Sleep(30 * time.Millisecond)
	}
	return false
}

// allocGlobal 把数据放进可移动全局内存，剪贴板接管后由系统释放。
func allocGlobal(data []byte) uintptr {
	if len(data) == 0 {
		return 0
	}
	handle, _, _ := procGlobalAlloc.Call(gmemMoveable, uintptr(len(data)))
	if handle == 0 {
		return 0
	}
	ptr, _, _ := procGlobalLock.Call(handle)
	if ptr == 0 {
		procGlobalFree.Call(handle)
		return 0
	}
	procRtlMoveMemory.Call(ptr, uintptr(unsafe.Pointer(&data[0])), uintptr(len(data)))
	procGlobalUnlock.Call(handle)
	return handle
}

// utf16Bytes 把字符串转成以 NUL 结尾的 UTF-16LE 字节串（CF_UNICODETEXT 要求）。
func utf16Bytes(text string) []byte {
	encoded := append(utf16.Encode([]rune(text)), 0)
	buf := make([]byte, len(encoded)*2)
	for index, unit := range encoded {
		buf[index*2] = byte(unit)
		buf[index*2+1] = byte(unit >> 8)
	}
	return buf
}
