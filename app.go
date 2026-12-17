package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const (
	appName        = "宣传工具箱"
	appVersion     = "0.1.0"
	appDescription = "把公众号与图片处理里重复的宣传活儿收进一个桌面工具盒，模块化扩展，用到哪个开哪个。"
)

// App 是暴露给前端的后端服务：模块清单、应用信息、窗口状态。
type App struct {
	ctx       context.Context
	state     WindowState
	frameless bool

	// pdfFiles 记录用户选中的 PDF（token -> 本地路径），只读提供给 pdf.js 加载。
	pdfMu    sync.Mutex
	pdfFiles map[string]string
}

func NewApp(state WindowState, frameless bool) *App {
	return &App{state: state, frameless: frameless}
}

// startup 恢复上次的窗口尺寸与位置，并在无边框模式下补上边缘缩放命中区。
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	runtime.WindowSetSize(ctx, a.state.Width, a.state.Height)
	if a.state.Valid {
		runtime.WindowSetPosition(ctx, a.state.X, a.state.Y)
	}
	if a.frameless {
		installFramelessHitTest()
	}
}

// beforeClose 在关闭前记录窗口尺寸与位置，最大化时保留上一次的普通窗口状态。
func (a *App) beforeClose(ctx context.Context) bool {
	if runtime.WindowIsNormal(ctx) {
		width, height := runtime.WindowGetSize(ctx)
		x, y := runtime.WindowGetPosition(ctx)
		SaveWindowState(WindowState{X: x, Y: y, Width: width, Height: height, Valid: true})
	}
	return false
}

// GetCatalog 返回分类与模块清单，前端据此渲染侧边栏与工具网格。
func (a *App) GetCatalog() Catalog {
	return CatalogData()
}

// AppInfo 是「关于」对话框需要展示的应用信息。
type AppInfo struct {
	Name        string `json:"name"`
	Version     string `json:"version"`
	Description string `json:"description"`
	Runtime     string `json:"runtime"`
	Frameless   bool   `json:"frameless"`
}

// GetAppInfo 返回应用名称、版本、简介，以及当前是否为无边框自绘标题栏。
func (a *App) GetAppInfo() AppInfo {
	return AppInfo{
		Name:        appName,
		Version:     appVersion,
		Description: appDescription,
		Runtime:     appRuntime(),
		Frameless:   a.frameless,
	}
}

/* ---------- 公众号尾缀 ---------- */

// SuffixState 是模块界面需要的全部数据：字段定义（含当前值）、分段与插入顺序。
type SuffixState struct {
	Fields   []FieldDef   `json:"fields"`
	Groups   []FieldGroup `json:"groups"`
	Segments []Segment    `json:"segments"`
	Order    []string     `json:"order"`
}

// CopyResult 是一次插入操作的结果。
type CopyResult struct {
	Copied bool `json:"copied"`
	Length int  `json:"length"`
}

func suffixStateOf(settings SuffixSettings) SuffixState {
	list := make([]FieldDef, 0, len(suffixFields))
	for _, field := range suffixFields {
		item := field
		if value, ok := settings.Fields[field.ID]; ok {
			item.Value = value
		}
		list = append(list, item)
	}
	return SuffixState{Fields: list, Groups: suffixGroups, Segments: segments, Order: settings.Order}
}

// GetSuffixSettings 读取字段当前值与插入顺序。
func (a *App) GetSuffixSettings() SuffixState {
	return suffixStateOf(loadSuffixSettings())
}

// SaveSuffixSettings 保存字段值与插入顺序。
func (a *App) SaveSuffixSettings(settings SuffixSettings) (SuffixState, error) {
	if len(settings.Fields) == 0 {
		return SuffixState{}, errors.New("没有可保存的字段")
	}
	if err := saveSuffixSettings(settings); err != nil {
		return SuffixState{}, err
	}
	return suffixStateOf(loadSuffixSettings()), nil
}

// ResetSuffixFields 返回内置初始值，供界面上的「恢复默认」使用。
func (a *App) ResetSuffixFields() map[string]string {
	return fieldDefaults()
}

// CopySegments 按当前保存的字段值渲染选中片段并写入剪贴板（富文本 + 纯文本兜底）。
func (a *App) CopySegments(ids []string) (CopyResult, error) {
	settings := loadSuffixSettings()

	valid := make([]string, 0, len(ids))
	for _, id := range ids {
		if _, ok := segmentByID(id); ok {
			valid = append(valid, id)
		}
	}
	if len(valid) == 0 {
		return CopyResult{}, errors.New("没有可插入的内容")
	}

	content := renderSegments(valid, settings.Fields)
	plain := plainTextFromHTML(content)
	if strings.TrimSpace(plain) == "" {
		return CopyResult{}, errors.New("当前模板内容为空")
	}
	if err := writeRichClipboard(content, plain); err != nil {
		return CopyResult{}, err
	}
	return CopyResult{Copied: true, Length: len(content)}, nil
}

// PickSuffixImage 选择本地图片并转成 data URI，供模板里的二维码等图片替换。
func (a *App) PickSuffixImage() (string, error) {
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "选择要替换的图片",
		Filters: []runtime.FileFilter{
			{DisplayName: "图片", Pattern: "*.png;*.jpg;*.jpeg;*.gif;*.webp;*.bmp"},
		},
	})
	if err != nil {
		return "", err
	}
	if path == "" {
		return "", nil
	}

	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	ext := strings.ToLower(filepath.Ext(path))
	contentType := mime.TypeByExtension(ext)
	if contentType == "" {
		contentType = "image/png"
	}
	return fmt.Sprintf("data:%s;base64,%s", contentType, base64.StdEncoding.EncodeToString(data)), nil
}

// ExportSuffixSettings 把当前配置导出成 JSON 文件，返回保存路径（取消时为空）。
func (a *App) ExportSuffixSettings() (string, error) {
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title:           "导出尾缀配置",
		DefaultFilename: "公众号尾缀配置.json",
		Filters: []runtime.FileFilter{
			{DisplayName: "JSON 配置", Pattern: "*.json"},
		},
	})
	if err != nil || path == "" {
		return "", err
	}

	settings := loadSuffixSettings()
	data, err := json.MarshalIndent(settings, "", "  ")
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return "", err
	}
	return path, nil
}

// ImportResult 表示导入结果：用户取消时 Imported 为 false，State 仍是当前配置。
type ImportResult struct {
	Imported bool        `json:"imported"`
	State    SuffixState `json:"state"`
}

// ImportSuffixSettings 从 JSON 文件导入配置并立即生效，返回导入后的状态。
func (a *App) ImportSuffixSettings() (ImportResult, error) {
	current := suffixStateOf(loadSuffixSettings())

	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "导入尾缀配置",
		Filters: []runtime.FileFilter{
			{DisplayName: "JSON 配置", Pattern: "*.json"},
		},
	})
	if err != nil || path == "" {
		return ImportResult{State: current}, err
	}

	data, err := os.ReadFile(path)
	if err != nil {
		return ImportResult{State: current}, err
	}
	var settings SuffixSettings
	if err := json.Unmarshal(data, &settings); err != nil {
		return ImportResult{State: current}, errors.New("配置文件格式不正确")
	}
	if len(settings.Fields) == 0 {
		return ImportResult{State: current}, errors.New("配置文件里没有字段内容")
	}
	if err := saveSuffixSettings(settings); err != nil {
		return ImportResult{State: current}, err
	}
	return ImportResult{Imported: true, State: suffixStateOf(loadSuffixSettings())}, nil
}
