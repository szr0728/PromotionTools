package main

// 模块状态
const (
	StatusPlanned   = "planned"   // 即将上线
	StatusAvailable = "available" // 可用
)

// Category 描述侧边栏的一个工具分类。
// 新增分类：在 categories 里追加一项，并在前端的 modules.js 同步一项。
type Category struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Note string `json:"note"`
}

// Module 描述一个功能模块，Category 指向它所属的分类。
type Module struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Category    string `json:"category"`
	Status      string `json:"status"`
}

var categories = []Category{
	{ID: "wechat", Name: "公众号工具", Note: "公众号内容相关的排版与发布辅助"},
	{ID: "image", Name: "图片工具", Note: "宣传图片的处理与标注"},
	{ID: "doc", Name: "文档工具", Note: "文档与图片之间的格式转换"},
}

var registry = []Module{
	{
		ID:          "wechat-suffix",
		Name:        "公众号尾缀",
		Description: "把声明、公众号信息与尾缀一键复制成富文本，粘到公众号编辑器即可。",
		Category:    "wechat",
		Status:      StatusAvailable,
	},
	{
		ID:          "image-logo",
		Name:        "图片加 logo",
		Description: "给单张或一批宣传图套上同一套 logo，位置可拖拽、可九宫格对齐。",
		Category:    "image",
		Status:      StatusAvailable,
	},
	{
		ID:          "image-watermark",
		Name:        "图片加水印",
		Description: "给单张或一批宣传图平铺文字水印，字号与间距随图片宽度等比缩放。",
		Category:    "image",
		Status:      StatusPlanned,
	},
	{
		ID:          "pdf-to-image",
		Name:        "PDF 转图片",
		Description: "把 PDF 每页转成图片，可拼成一张长图或按页导出，支持斜向平铺水印。",
		Category:    "doc",
		Status:      StatusAvailable,
	},
}

// Catalog 是首页所需的完整数据：分类清单 + 模块清单。
type Catalog struct {
	Categories []Category `json:"categories"`
	Modules    []Module   `json:"modules"`
}

// Modules 返回当前注册的全部模块。
func Modules() []Module {
	return registry
}

// CatalogData 返回分类与模块清单。
func CatalogData() Catalog {
	return Catalog{
		Categories: categories,
		Modules:    registry,
	}
}
