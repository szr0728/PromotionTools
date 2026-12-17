package main

import (
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// 各模块的参数都落在同一个配置目录里，一个模块一个 JSON，
// 与「公众号尾缀」的 config.json 互不影响。

// toolConfigPath 返回某个模块配置文件的完整路径。
func toolConfigPath(name string) (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, appName, name), nil
}

// loadToolConfig 把配置读进 target；读不到或格式不对时返回 false，target 保持默认值。
func loadToolConfig(name string, target any) bool {
	path, err := toolConfigPath(name)
	if err != nil {
		return false
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return false
	}
	return json.Unmarshal(data, target) == nil
}

// saveToolConfig 把配置写回磁盘，目录不存在时自动创建。
func saveToolConfig(name string, value any) error {
	path, err := toolConfigPath(name)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}

// defaultOutputDir 是没选过输出目录时的默认位置：用户目录下的图片\宣传工具箱。
func defaultOutputDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, "Pictures", appName)
}

const appConfigName = "app.json"

// 主题清单，前后端保持一致；不在白名单里的值一律回落到奶油马卡龙。
var themeIDs = []string{"cream", "white", "morandi", "peach", "night"}

// AppTheme 是全局主题配置。
type AppTheme struct {
	Theme string `json:"theme"`
}

// GetTheme 读取当前主题。
func (a *App) GetTheme() AppTheme {
	theme := AppTheme{Theme: "cream"}
	loadToolConfig(appConfigName, &theme)
	theme.Theme = normalizeThemeID(theme.Theme)
	return theme
}

// SaveTheme 保存主题，非法值回落到默认主题。
func (a *App) SaveTheme(id string) (AppTheme, error) {
	theme := AppTheme{Theme: normalizeThemeID(id)}
	if err := saveToolConfig(appConfigName, theme); err != nil {
		return theme, err
	}
	return theme, nil
}

func normalizeThemeID(id string) string {
	for _, item := range themeIDs {
		if item == id {
			return id
		}
	}
	return "cream"
}

// OpenFolder 用系统文件管理器打开输出目录。
func (a *App) OpenFolder(dir string) error {
	dir = strings.TrimSpace(dir)
	if dir == "" {
		dir = defaultOutputDir()
	}
	if dir == "" {
		return errors.New("输出目录为空")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}

	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer", dir)
	case "darwin":
		cmd = exec.Command("open", dir)
	default:
		cmd = exec.Command("xdg-open", dir)
	}
	if err := cmd.Start(); err != nil {
		return errors.New("打开目录失败：" + err.Error())
	}
	// explorer 打开成功也可能返回非 0，这里只负责释放进程句柄。
	go cmd.Wait()
	return nil
}
