package main

import (
	"bytes"
	"encoding/base64"
	"errors"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"mime"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const imageLogoConfigName = "image_logo.json"

// CropRect 是相对底图的裁剪框：X/Y 为左上角比例，W/H 为宽高比例。
// 批量处理时同一组比例套用到每张图片，保证构图一致。
type CropRect struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
}

// cropAspects 是可选的裁剪固定比例；free 表示自由裁剪。
var cropAspects = map[string]bool{
	"free": true,
	"4:3":  true,
	"2:3":  true,
	"16:9": true,
	"3:2":  true,
	"3:4":  true,
	"9:16": true,
}

// ImageLogoSettings 是「图片加 logo」记住的参数。
// X / Y 是 logo 中心点在裁剪后图片上的相对位置（0~1），SizePercent 是 logo 宽度占图片宽度的百分比。
type ImageLogoSettings struct {
	Logo        string   `json:"logo"`        // color=内置彩色，white=内置描边，custom=用户上传
	CustomLogo  string   `json:"customLogo"`  // 自定义 logo，data URI 内嵌，避免依赖外部临时路径
	SizePercent float64  `json:"sizePercent"` // 相对图片宽度
	X           float64  `json:"x"`
	Y           float64  `json:"y"`
	Crop        CropRect `json:"crop"`
	CropAspect  string   `json:"cropAspect"` // 裁剪框固定比例：free=自由，其余为「宽:高」
	Format      string   `json:"format"`     // png | jpg
	Quality     int      `json:"quality"`
	OutputDir   string   `json:"outputDir"`
}

func defaultImageLogoSettings() ImageLogoSettings {
	return ImageLogoSettings{
		Logo:        "color",
		SizePercent: 24,
		X:           0.5,
		Y:           0.87,
		Crop:        CropRect{X: 0, Y: 0, W: 1, H: 1},
		CropAspect:  "free",
		Format:      "png",
		Quality:     92,
		OutputDir:   defaultOutputDir(),
	}
}

// normalize 兜住被手改坏的配置，避免界面出现非法值。
func (s *ImageLogoSettings) normalize() {
	if s.Logo != "white" && s.Logo != "custom" {
		s.Logo = "color"
	}
	if s.Logo == "custom" && !strings.HasPrefix(s.CustomLogo, "data:image/") {
		s.Logo = "color"
	}
	if s.SizePercent < 4 {
		s.SizePercent = 4
	}
	if s.SizePercent > 80 {
		s.SizePercent = 80
	}
	if s.X < 0 || s.X > 1 {
		s.X = 0.5
	}
	if s.Y < 0 || s.Y > 1 {
		s.Y = 0.87
	}
	s.Crop.normalize()
	if !cropAspects[s.CropAspect] {
		s.CropAspect = "free"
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
	if strings.TrimSpace(s.OutputDir) == "" {
		s.OutputDir = defaultOutputDir()
	}
}

// GetImageLogoSettings 读取「图片加 logo」的已保存参数。
func (a *App) GetImageLogoSettings() ImageLogoSettings {
	settings := defaultImageLogoSettings()
	loadToolConfig(imageLogoConfigName, &settings)
	settings.normalize()
	return settings
}

// SaveImageLogoSettings 保存参数，自定义 logo 会随配置一起存下来。
func (a *App) SaveImageLogoSettings(settings ImageLogoSettings) (ImageLogoSettings, error) {
	settings.normalize()
	if err := saveToolConfig(imageLogoConfigName, settings); err != nil {
		return settings, err
	}
	return settings, nil
}

// normalize 兜住被手改坏的裁剪参数，保证裁剪框始终落在图片内且不至于过小。
func (c *CropRect) normalize() {
	if c.W <= 0 || c.H <= 0 || c.W > 1 || c.H > 1 ||
		c.X < 0 || c.Y < 0 || c.X+c.W > 1.001 || c.Y+c.H > 1.001 {
		c.X, c.Y, c.W, c.H = 0, 0, 1, 1
	}
	if c.W < 0.02 || c.H < 0.02 {
		c.X, c.Y, c.W, c.H = 0, 0, 1, 1
	}
	// 接近整图时直接归位成「不裁剪」，避免浮点误差反复保存。
	if c.X < 0.002 && c.Y < 0.002 && c.W > 0.998 && c.H > 0.998 {
		c.X, c.Y, c.W, c.H = 0, 0, 1, 1
	}
}

// PickedImage 是用户选中的图片，Data 是 data URI，前端可直接用来预览与合成。
type PickedImage struct {
	Path string `json:"path"`
	Name string `json:"name"`
	Size int64  `json:"size"`
	Data string `json:"data"`
}

// PickLogoImages 选择一张或多张待处理的图片。
func (a *App) PickLogoImages() ([]PickedImage, error) {
	paths, err := runtime.OpenMultipleFilesDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "选择要加 logo 的图片（可多选）",
		Filters: []runtime.FileFilter{
			{DisplayName: "图片", Pattern: "*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.gif"},
		},
	})
	if err != nil || len(paths) == 0 {
		return nil, err
	}

	list := make([]PickedImage, 0, len(paths))
	for _, path := range paths {
		item, err := readImageFile(path)
		if err != nil {
			return nil, err
		}
		list = append(list, item)
	}
	return list, nil
}

// PickLogoImage 选择自定义 logo，返回 data URI 供前端预览并记住。
func (a *App) PickLogoImage() (PickedImage, error) {
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "选择 logo 图片",
		Filters: []runtime.FileFilter{
			{DisplayName: "图片", Pattern: "*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.gif"},
		},
	})
	if err != nil || path == "" {
		return PickedImage{}, err
	}
	return readImageFile(path)
}

// readImageFile 读文件并转成 data URI。
func readImageFile(path string) (PickedImage, error) {
	info, err := os.Stat(path)
	if err != nil {
		return PickedImage{}, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return PickedImage{}, err
	}
	contentType := mime.TypeByExtension(strings.ToLower(filepath.Ext(path)))
	if !strings.HasPrefix(contentType, "image/") {
		contentType = "image/png"
	}
	return PickedImage{
		Path: path,
		Name: filepath.Base(path),
		Size: info.Size(),
		Data: "data:" + contentType + ";base64," + base64.StdEncoding.EncodeToString(data),
	}, nil
}

// RenderedImage 是写出的一张成品图，带回尺寸方便界面提示。
type RenderedImage struct {
	Path   string `json:"path"`
	Name   string `json:"name"`
	Dir    string `json:"dir"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Bytes  int64  `json:"bytes"`
}

// SaveRenderedImage 把前端画好的 data URI 落盘；同名文件自动加序号，不覆盖旧图。
func (a *App) SaveRenderedImage(dir, name, dataURL string) (RenderedImage, error) {
	comma := strings.Index(dataURL, "base64,")
	if comma < 0 {
		return RenderedImage{}, errors.New("图片数据不完整")
	}
	payload, err := base64.StdEncoding.DecodeString(dataURL[comma+len("base64,"):])
	if err != nil || len(payload) == 0 {
		return RenderedImage{}, errors.New("图片数据解析失败")
	}

	if strings.TrimSpace(dir) == "" {
		dir = defaultOutputDir()
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return RenderedImage{}, err
	}

	ext := ".png"
	if strings.Contains(strings.ToLower(dataURL[:comma]), "jpeg") {
		ext = ".jpg"
	}
	base := sanitizeFileName(strings.TrimSuffix(name, filepath.Ext(name)))
	if base == "" {
		base = "output"
	}
	path := uniquePath(dir, base, ext)
	if err := os.WriteFile(path, payload, 0o644); err != nil {
		return RenderedImage{}, err
	}

	result := RenderedImage{
		Path:  path,
		Name:  filepath.Base(path),
		Dir:   dir,
		Bytes: int64(len(payload)),
	}
	if cfg, _, err := image.DecodeConfig(bytes.NewReader(payload)); err == nil {
		result.Width = cfg.Width
		result.Height = cfg.Height
	}
	return result, nil
}

// PickOutputDir 让用户选择输出目录，取消时返回空字符串。
func (a *App) PickOutputDir(title, current string) (string, error) {
	if strings.TrimSpace(title) == "" {
		title = "选择输出目录"
	}
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title:            title,
		DefaultDirectory: current,
	})
}

var invalidNameChars = strings.NewReplacer(
	`<`, "", `>`, "", `:`, "", `"`, "", `/`, "", `\`, "", `|`, "", `?`, "", `*`, "",
	"\r", "", "\n", "", "\t", "",
)

// sanitizeFileName 去掉 Windows 文件名里不允许的字符。
func sanitizeFileName(name string) string {
	name = invalidNameChars.Replace(strings.TrimSpace(name))
	if name == "" {
		return ""
	}
	return strings.Trim(name, " .")
}

// uniquePath 在目录里找一个不冲突的文件名：<base><ext>、<base>-1<ext>、<base>-2<ext>……
func uniquePath(dir, base, ext string) string {
	path := filepath.Join(dir, base+ext)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		return path
	}
	for index := 1; index < 1000; index++ {
		candidate := filepath.Join(dir, base+"-"+strconv.Itoa(index)+ext)
		if _, err := os.Stat(candidate); os.IsNotExist(err) {
			return candidate
		}
	}
	return path
}
