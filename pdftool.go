package main

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const pdfToolConfigName = "pdf_to_image.json"

// PDFWatermark 是斜向平铺水印的参数。
// FontSize / Gap 以 1080px 输出宽度为基准设计，渲染时按实际宽度等比缩放。
type PDFWatermark struct {
	Enabled  bool    `json:"enabled"`
	Text     string  `json:"text"`
	FontSize float64 `json:"fontSize"`
	Gap      float64 `json:"gap"`
	Opacity  float64 `json:"opacity"`
	Color    string  `json:"color"`
	Angle    float64 `json:"angle"`
}

// PDFToolSettings 是「PDF 转图片」记住的参数。
type PDFToolSettings struct {
	Watermark PDFWatermark `json:"watermark"`
	Format    string       `json:"format"` // png | jpg
	Quality   int          `json:"quality"`
	Mode      string       `json:"mode"` // long=长图，pages=按页
	Width     int          `json:"width"`
	OutputDir string       `json:"outputDir"`
}

func defaultPDFToolSettings() PDFToolSettings {
	return PDFToolSettings{
		Watermark: PDFWatermark{
			Enabled:  true,
			Text:     "南京励志阳光心汇心公益基金会",
			FontSize: 30,
			Gap:      140,
			Opacity:  0.16,
			Color:    "#8b5f59",
			Angle:    -30,
		},
		Format:    "png",
		Quality:   92,
		Mode:      "long",
		Width:     1080,
		OutputDir: defaultOutputDir(),
	}
}

func (s *PDFToolSettings) normalize() {
	if s.Watermark.FontSize < 8 {
		s.Watermark.FontSize = 30
	}
	if s.Watermark.FontSize > 200 {
		s.Watermark.FontSize = 200
	}
	if s.Watermark.Gap < 0 {
		s.Watermark.Gap = 0
	}
	if s.Watermark.Gap > 800 {
		s.Watermark.Gap = 800
	}
	if s.Watermark.Opacity < 0.01 {
		s.Watermark.Opacity = 0.16
	}
	if s.Watermark.Opacity > 0.9 {
		s.Watermark.Opacity = 0.9
	}
	if s.Watermark.Angle < -90 || s.Watermark.Angle > 90 {
		s.Watermark.Angle = -30
	}
	if s.Watermark.Color == "" || !strings.HasPrefix(s.Watermark.Color, "#") {
		s.Watermark.Color = "#8b5f59"
	}
	if s.Format != "jpg" {
		s.Format = "png"
	}
	if s.Quality < 30 {
		s.Quality = 92
	}
	if s.Quality > 100 {
		s.Quality = 100
	}
	if s.Mode != "pages" {
		s.Mode = "long"
	}
	if s.Width < 320 {
		s.Width = 1080
	}
	if s.Width > 4000 {
		s.Width = 4000
	}
	if strings.TrimSpace(s.OutputDir) == "" {
		s.OutputDir = defaultOutputDir()
	}
}

// GetPDFToolSettings 读取「PDF 转图片」的已保存参数。
func (a *App) GetPDFToolSettings() PDFToolSettings {
	settings := defaultPDFToolSettings()
	loadToolConfig(pdfToolConfigName, &settings)
	settings.normalize()
	return settings
}

// SavePDFToolSettings 保存参数，水印文字随配置持久化。
func (a *App) SavePDFToolSettings(settings PDFToolSettings) (PDFToolSettings, error) {
	settings.normalize()
	if err := saveToolConfig(pdfToolConfigName, settings); err != nil {
		return settings, err
	}
	return settings, nil
}

// PickedPDF 是用户选中的 PDF。前端通过 URL 把文件交给 pdf.js 读取，避免整份文件走 JSON 桥。
type PickedPDF struct {
	Path string `json:"path"`
	Name string `json:"name"`
	Size int64  `json:"size"`
	URL  string `json:"url"`
}

// PickPDFFile 选择 PDF 文件，并在本地 HTTP 路由上登记一个临时只读地址。
func (a *App) PickPDFFile() (PickedPDF, error) {
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "选择要转换的 PDF 文件",
		Filters: []runtime.FileFilter{
			{DisplayName: "PDF 文件", Pattern: "*.pdf"},
		},
	})
	if err != nil || path == "" {
		return PickedPDF{}, err
	}
	info, err := os.Stat(path)
	if err != nil {
		return PickedPDF{}, err
	}

	token := randomToken()
	a.pdfMu.Lock()
	if a.pdfFiles == nil {
		a.pdfFiles = map[string]string{}
	}
	a.pdfFiles[token+".pdf"] = path
	a.pdfMu.Unlock()

	return PickedPDF{
		Path: path,
		Name: filepath.Base(path),
		Size: info.Size(),
		URL:  "local-pdf/" + token + ".pdf",
	}, nil
}

// randomToken 生成 16 字节随机串，作为 PDF 临时地址的凭据。
func randomToken() string {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "fallback-token"
	}
	return hex.EncodeToString(buf)
}

// pdfAssetHandler 只负责把用户刚选中的 PDF 通过 local-pdf/<token>.pdf 提供给页面，
// 其余未命中静态资源的请求一律 404。
// 单独成类型而不是挂在 App 上，避免 ServeHTTP 被 Wails 当成可调用绑定。
type pdfAssetHandler struct {
	app *App
}

func (h pdfAssetHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	const prefix = "/local-pdf/"
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.NotFound(w, r)
		return
	}
	if !strings.HasPrefix(r.URL.Path, prefix) {
		http.NotFound(w, r)
		return
	}

	name := strings.TrimPrefix(r.URL.Path, prefix)
	h.app.pdfMu.Lock()
	path, ok := h.app.pdfFiles[name]
	h.app.pdfMu.Unlock()
	if !ok {
		http.NotFound(w, r)
		return
	}

	file, err := os.Open(path)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()

	info, err := file.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	// ServeContent 支持 Range 请求，pdf.js 可以按需分段读取大文件。
	http.ServeContent(w, r, info.Name(), info.ModTime(), file)
}
