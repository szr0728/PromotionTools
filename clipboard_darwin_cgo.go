//go:build darwin && cgo

package main

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa

#import <Cocoa/Cocoa.h>

// writePasteboard 清空并重写系统剪贴板：先写 public.html，再写纯文本兜底。
// 返回 1 表示至少有一个 flavour 写入成功，返回 0 表示全部失败。
static int writePasteboard(const char *html, size_t htmlLen, const char *plain, size_t plainLen) {
	@autoreleasepool {
		NSPasteboard *pasteboard = [NSPasteboard generalPasteboard];
		[pasteboard clearContents];

		int written = 0;

		if (html != NULL && htmlLen > 0) {
			// HTML 按 UTF-8 字节直接交给 pasteboard，不接受 RTF：
			// 公众号编辑器只读取 public.html，RTF 会被当成纯文本。
			NSData *htmlData = [NSData dataWithBytes:html length:htmlLen];
			NSString *htmlString = [[NSString alloc] initWithData:htmlData encoding:NSUTF8StringEncoding];
			if (htmlString != nil) {
				if ([pasteboard setString:htmlString forType:NSPasteboardTypeHTML]) {
					written = 1;
				}
			}
		}

		if (plain != NULL && plainLen > 0) {
			NSData *plainData = [NSData dataWithBytes:plain length:plainLen];
			NSString *plainString = [[NSString alloc] initWithData:plainData encoding:NSUTF8StringEncoding];
			if (plainString != nil) {
				if ([pasteboard setString:plainString forType:NSPasteboardTypeString]) {
					written = 1;
				}
			}
		}

		return written;
	}
}
*/
import "C"

import (
	"errors"
	"unsafe"
)

// writeRichClipboard 用 macOS 原生 NSPasteboard 写入富文本：
// public.html 供公众号编辑器取出排版，纯文本（已去标签）作为兜底。
func writeRichClipboard(htmlContent, plainText string) error {
	htmlBytes := []byte(htmlContent)
	if len(htmlBytes) == 0 {
		return errors.New("没有可写入剪贴板的内容")
	}
	plainBytes := []byte(plainText)

	var plainPtr unsafe.Pointer
	if len(plainBytes) > 0 {
		plainPtr = unsafe.Pointer(&plainBytes[0])
	}

	written := C.writePasteboard(
		(*C.char)(unsafe.Pointer(&htmlBytes[0])),
		C.size_t(len(htmlBytes)),
		(*C.char)(plainPtr),
		C.size_t(len(plainBytes)),
	)
	if written == 0 {
		return errors.New("写入剪贴板失败")
	}
	return nil
}
