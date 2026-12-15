package main

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// SuffixSettings 是「公众号尾缀」模块的可配置内容：
// Fields 是各字段的当前值（图片以 data URI 内嵌），Order 是一键全插的顺序。
type SuffixSettings struct {
	Fields map[string]string `json:"fields"`
	Order  []string          `json:"order"`
}

func configPath() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "宣传工具箱", "config.json")
}

// defaultSuffixSettings 返回内置的初始配置。
func defaultSuffixSettings() SuffixSettings {
	return SuffixSettings{
		Fields: fieldDefaults(),
		Order:  append([]string{}, defaultOrder...),
	}
}

// normalize 补齐缺失的字段与顺序，避免配置文件被改坏后界面空白。
func (s *SuffixSettings) normalize() {
	if s.Fields == nil {
		s.Fields = map[string]string{}
	}
	for _, field := range suffixFields {
		if _, ok := s.Fields[field.ID]; !ok {
			s.Fields[field.ID] = field.Value
		}
	}

	valid := map[string]bool{}
	order := make([]string, 0, len(segments))
	for _, id := range s.Order {
		if _, ok := segmentByID(id); ok && !valid[id] {
			valid[id] = true
			order = append(order, id)
		}
	}
	for _, id := range defaultOrder {
		if !valid[id] {
			order = append(order, id)
		}
	}
	s.Order = order
}

// loadSuffixSettings 读取本地配置，读不到时用内置字段值。
func loadSuffixSettings() SuffixSettings {
	settings := defaultSuffixSettings()
	path := configPath()
	if path == "" {
		return settings
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return settings
	}
	if err := json.Unmarshal(data, &settings); err != nil {
		return defaultSuffixSettings()
	}
	settings.normalize()
	return settings
}

// saveSuffixSettings 写回本地配置。
func saveSuffixSettings(settings SuffixSettings) error {
	path := configPath()
	if path == "" {
		return os.ErrNotExist
	}
	settings.normalize()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(settings, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}
