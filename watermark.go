package main

import (
	"strings"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const imageWatermarkConfigName = "image_watermark.json"

// ImageWatermarkSettings 是「图片加水印」记住的参数。
// 水印是斜向平铺的文字块；FontSize / GapX / GapY 都按 1080px 图片宽度设计，
// 渲染时按图片实际宽度等比缩放，批量处理时每张图的观感保持一致。
type ImageWatermarkSettings struct {
	Enabled   bool    `json:"enabled"`
	Text      string  `json:"text"`
	FontSize  float64 `json:"fontSize"`
	GapX      float64 `json:"gapX"`
	GapY      float64 `json:"gapY"`
	Opacity   float64 `json:"opacity"`
	Angle     float64 `json:"angle"`
	Color     string  `json:"color"`
	Format    string  `json:"format"` // png | jpg
	Quality   int     `json:"quality"`
	OutputDir string  `json:"outputDir"`
}

func defaultImageWatermarkSettings() ImageWatermarkSettings {
	return ImageWatermarkSettings{
		Enabled:   true,
		Text:      "南京励志阳光心汇心公益基金会",
		FontSize:  30,
		GapX:      140,
		GapY:      140,
		Opacity:   0.16,
		Angle:     -30,
		Color:     "#8b5f59",
		Format:    "png",
		Quality:   92,
		OutputDir: defaultOutputDir(),
	}
}

// normalize 兜住被手改坏的配置，避免界面出现非法值。
func (s *ImageWatermarkSettings) normalize() {
	if s.FontSize < 8 {
		s.FontSize = 30
	}
	if s.FontSize > 160 {
		s.FontSize = 160
	}
	if s.GapX < 0 {
		s.GapX = 0
	}
	if s.GapX > 600 {
		s.GapX = 600
	}
	if s.GapY < 0 {
		s.GapY = 0
	}
	if s.GapY > 600 {
		s.GapY = 600
	}
	if s.Opacity < 0.02 {
		s.Opacity = 0.16
	}
	if s.Opacity > 0.9 {
		s.Opacity = 0.9
	}
	if s.Angle < -90 || s.Angle > 90 {
		s.Angle = -30
	}
	if s.Color == "" || !strings.HasPrefix(s.Color, "#") {
		s.Color = "#8b5f59"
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

// GetImageWatermarkSettings 读取「图片加水印」的已保存参数。
func (a *App) GetImageWatermarkSettings() ImageWatermarkSettings {
	settings := defaultImageWatermarkSettings()
	loadToolConfig(imageWatermarkConfigName, &settings)
	settings.normalize()
	return settings
}

// SaveImageWatermarkSettings 保存参数，水印文字随配置持久化。
func (a *App) SaveImageWatermarkSettings(settings ImageWatermarkSettings) (ImageWatermarkSettings, error) {
	settings.normalize()
	if err := saveToolConfig(imageWatermarkConfigName, settings); err != nil {
		return settings, err
	}
	return settings, nil
}

// PickWatermarkImages 选择一张或多张待加水印的图片，返回 data URI 供前端预览与合成。
func (a *App) PickWatermarkImages() ([]PickedImage, error) {
	paths, err := runtime.OpenMultipleFilesDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "选择要加水印的图片（可多选）",
		Filters: []runtime.FileFilter{
			{DisplayName: "图片", Pattern: "*.png;*.jpg;*.jpeg;*.webp;*.bmp"},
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
