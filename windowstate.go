package main

import (
	"encoding/json"
	"os"
	"path/filepath"
)

const (
	minWindowWidth  = 780
	minWindowHeight = 560

	defaultWindowWidth  = 1000
	defaultWindowHeight = 700
)

// WindowState 记录上次关闭时的窗口尺寸与位置，Valid 表示位置是否可用（首次启动为 false）。
type WindowState struct {
	X      int  `json:"x"`
	Y      int  `json:"y"`
	Width  int  `json:"width"`
	Height int  `json:"height"`
	Valid  bool `json:"valid"`
}

func windowStatePath() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "宣传工具箱", "window.json")
}

// LoadWindowState 读取上次的窗口状态，读不到或数据不可用时回退到默认尺寸。
func LoadWindowState() WindowState {
	state := WindowState{Width: defaultWindowWidth, Height: defaultWindowHeight}
	path := windowStatePath()
	if path == "" {
		return state
	}

	data, err := os.ReadFile(path)
	if err != nil {
		return state
	}
	if err := json.Unmarshal(data, &state); err != nil {
		return WindowState{Width: defaultWindowWidth, Height: defaultWindowHeight}
	}
	if state.Width < minWindowWidth || state.Height < minWindowHeight {
		state.Width = defaultWindowWidth
		state.Height = defaultWindowHeight
		state.Valid = false
	}
	return state
}

// SaveWindowState 持久化窗口状态，失败时静默忽略（不影响退出）。
func SaveWindowState(state WindowState) {
	path := windowStatePath()
	if path == "" {
		return
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return
	}
	data, err := json.MarshalIndent(state, "", "  ")
	if err != nil {
		return
	}
	_ = os.WriteFile(path, data, 0o644)
}
