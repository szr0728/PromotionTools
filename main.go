package main

import (
	"embed"
	"io/fs"
	"log"
	"runtime"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

// FramelessWindow 控制是否使用无边框自绘标题栏。
// Windows 保持自绘标题栏（含边缘缩放命中区）；
// macOS 交给系统原生标题栏（红绿灯），避免和自绘那条重复。
// 前端读 GetAppInfo 里的 frameless 字段，自动隐藏自绘标题栏并切到侧边栏品牌区。
var FramelessWindow = runtime.GOOS == "windows"

// appRuntime 是「关于」里展示的技术栈，按平台给出对应的渲染内核。
func appRuntime() string {
	switch runtime.GOOS {
	case "windows":
		return "Go + Wails · WebView2"
	case "darwin":
		return "Go + Wails · WKWebView"
	default:
		return "Go + Wails · WebKitGTK"
	}
}

//go:embed all:frontend
var embeddedAssets embed.FS

func main() {
	assets, err := fs.Sub(embeddedAssets, "frontend")
	if err != nil {
		log.Fatal(err)
	}

	state := LoadWindowState()
	app := NewApp(state, FramelessWindow)

	err = wails.Run(&options.App{
		Title:     "宣传工具箱",
		Width:     state.Width,
		Height:    state.Height,
		MinWidth:  minWindowWidth,
		MinHeight: minWindowHeight,
		Frameless: FramelessWindow,
		AssetServer: &assetserver.Options{
			Assets: assets,
			// 未命中静态资源的请求交给 pdfAssetHandler：只放行用户刚选中的 PDF。
			Handler: pdfAssetHandler{app: app},
		},
		BackgroundColour: &options.RGBA{R: 255, G: 249, B: 245, A: 1},
		OnStartup:        app.startup,
		OnBeforeClose:    app.beforeClose,
		Bind: []interface{}{
			app,
		},
	})
	if err != nil {
		log.Fatal(err)
	}
}
