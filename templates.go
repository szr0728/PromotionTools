package main

import (
	_ "embed"
	"encoding/json"
	"html"
	"regexp"
	"sort"
	"strings"
	"time"
)

// suffix_templates.json 是公众号尾缀三段 HTML 的初始内容（来源：公众号推文克隆工具的变量文件）。
// 编译期嵌入，运行时不联网；用户在界面上改的是"字段"，不改 HTML。
//
//go:embed suffix_templates.json
var builtinTemplatesJSON []byte

// Segment 描述一段可以一键插入到公众号编辑器里的内容。
type Segment struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Note  string `json:"note"`
}

// segments 声明三段内容的展示顺序（也是默认的一键全插顺序）。
var segments = []Segment{
	{ID: "declaration", Label: "声明", Note: "文章开头的原创 / 转载声明"},
	{ID: "gongzhonghao", Label: "公众号信息", Note: "公众号名片与关注引导"},
	{ID: "suffix", Label: "尾缀", Note: "文章末尾的宣传尾缀与二维码"},
}

var defaultOrder = []string{"declaration", "gongzhonghao", "suffix"}

var builtinTemplates = loadBuiltinTemplates()

// loadBuiltinTemplates 把嵌入的 JSON 解析成 id -> HTML 的映射。
func loadBuiltinTemplates() map[string]string {
	templates := map[string]string{}
	if err := json.Unmarshal(builtinTemplatesJSON, &templates); err != nil {
		return map[string]string{}
	}
	for _, segment := range segments {
		if _, ok := templates[segment.ID]; !ok {
			templates[segment.ID] = ""
		}
	}
	return templates
}

// 字段类型：决定前端渲染什么控件。
const (
	KindText     = "text"
	KindTextarea = "textarea"
	KindNumber   = "number"
	KindDate     = "date"
	KindImage    = "image"
)

// 声明正文是一整段文字，单独提出来便于做字段锚点。
const declarationBody = "上述推文提及的项目是一项公募项目，名为“阳光支教”。该项目的公开募捐编号为5332010034148797XJA25001，可通过“慈善中国”官方网站进行查询验证。此外，该项目还附有内部公益活动审批表可访问我们的官方网站进行详细查询。"

// FieldDef 是界面上可编辑的一个字段，内部带有"在模板里定位"的参数，
// 这些参数不会输出到前端。
type FieldDef struct {
	ID      string `json:"id"`
	Segment string `json:"segment"`
	Group   string `json:"group"`
	Label   string `json:"label"`
	Kind    string `json:"kind"`
	Hint    string `json:"hint,omitempty"`
	Unit    string `json:"unit,omitempty"`
	Value   string `json:"value"`
	// NameField 指向负责「名称」的标签字段：设置页把这两个字段合并成一行，
	// 左边编辑模板里那段标签文字，右边编辑它对应的内容。
	NameField string `json:"nameField,omitempty"`

	anchor     string // 在模板中定位用的原始字符串（图片字段不使用）
	occurrence int    // anchor 的第几次出现，从 0 开始
	prefix     string // 数字类字段渲染时的前缀
	suffix     string // 数字类字段渲染时的后缀
	attr       bool   // anchor 是属性名+引号，替换到下一个引号为止
	imgIndex   int    // 图片字段：第几张带 src 的 <img>
}

// FieldGroup 是设置页里的一张分组卡片。
type FieldGroup struct {
	Name string `json:"name"`
	Note string `json:"note"`
}

// suffixGroups 决定设置页分组的顺序与说明。
var suffixGroups = []FieldGroup{
	{Name: "声明", Note: "文章开头的原创 / 转载声明"},
	{Name: "公众号信息", Note: "公众号名片与关注引导"},
	{Name: "尾缀统计", Note: "文章末尾的公益数据汇总"},
	{Name: "国内账户", Note: "人民币捐赠账户信息"},
	{Name: "海外账户", Note: "美元捐赠与银行代码"},
	{Name: "图片", Note: "尾缀里的装饰图、图标与二维码"},
}

// suffixFields 是尾缀模块的全部可编辑字段，覆盖三段模板里所有会变的内容。
var suffixFields = []FieldDef{
	// ---- 声明 ----
	{
		ID: "dcl_body", Segment: "declaration", Group: "声明", Label: "声明正文", Kind: KindTextarea,
		Hint:   "整段文字，可自行调整措辞，句中保留项目名称与募捐编号",
		anchor: declarationBody,
	},

	// ---- 公众号信息 ----
	{ID: "gzh_text", Segment: "gongzhonghao", Group: "公众号信息", Label: "引导文案", Kind: KindText, anchor: "更多精彩可关注公众号抢先查看"},
	{ID: "gzh_name", Segment: "gongzhonghao", Group: "公众号信息", Label: "公众号名称", Kind: KindText, anchor: "阳光少年养成计划"},
	{ID: "gzh_alias", Segment: "gongzhonghao", Group: "公众号信息", Label: "微信号", Kind: KindText, anchor: "SunshineYouth-2025"},
	{
		ID: "gzh_signature", Segment: "gongzhonghao", Group: "公众号信息", Label: "公众号简介", Kind: KindTextarea,
		Hint: "粘贴后公众号名片里显示的介绍", anchor: `data-signature="`, attr: true,
	},
	{
		ID: "gzh_headimg", Segment: "gongzhonghao", Group: "公众号信息", Label: "公众号头像", Kind: KindImage,
		Hint: "选本地图片会自动转成内嵌图片", anchor: `data-headimg="`, attr: true,
	},

	// ---- 尾缀：统计数据（按模板里出现的先后排列）----
	{ID: "sfx_intro_lead", Segment: "suffix", Group: "尾缀统计", Label: "日期前的开头文字", Kind: KindText, Hint: "日期前面的那句，比如「截至」", anchor: "截至"},
	{ID: "sfx_stat_date", Segment: "suffix", Group: "尾缀统计", Label: "统计截止日期", Kind: KindDate, anchor: "2026年4月30日", NameField: "sfx_intro_lead"},
	{ID: "sfx_intro_org1", Segment: "suffix", Group: "尾缀统计", Label: "机构名前半句", Kind: KindText, Hint: "日期后面的机构名，含前面的逗号", anchor: "，励志阳光"},
	{ID: "sfx_intro_org2", Segment: "suffix", Group: "尾缀统计", Label: "机构名后半句", Kind: KindText, Hint: "接在前半句后面，同一行加粗", anchor: "心汇心"},
	{ID: "sfx_lead_schools", Segment: "suffix", Group: "尾缀统计", Label: "覆盖学校说明文字", Kind: KindText, Hint: "数值接在这句后面", anchor: "累计项目覆盖学校"},
	{ID: "sfx_schools", Segment: "suffix", Group: "尾缀统计", Label: "覆盖学校数量", Kind: KindNumber, Unit: "所", anchor: "792所", suffix: "所", NameField: "sfx_lead_schools"},
	{ID: "sfx_lead_teachers", Segment: "suffix", Group: "尾缀统计", Label: "培训教师说明文字", Kind: KindText, Hint: "数值接在这句后面", anchor: "累计培训乡村教师"},
	{ID: "sfx_teachers", Segment: "suffix", Group: "尾缀统计", Label: "培训教师数量", Kind: KindNumber, Unit: "万人次", anchor: "1.3万", suffix: "万", NameField: "sfx_lead_teachers"},
	{ID: "sfx_unit_teachers", Segment: "suffix", Group: "尾缀统计", Label: "培训教师人数单位", Kind: KindText, Hint: "紧跟在人数后面，比如「人次」", anchor: "人次"},
	{ID: "sfx_lead_students", Segment: "suffix", Group: "尾缀统计", Label: "受益学生说明文字", Kind: KindText, Hint: "数值接在这句后面", anchor: "累计受益乡村学生"},
	{ID: "sfx_students", Segment: "suffix", Group: "尾缀统计", Label: "受益学生数量", Kind: KindNumber, Unit: "万人次", anchor: "44", occurrence: 10, NameField: "sfx_lead_students"},
	{ID: "sfx_unit_students", Segment: "suffix", Group: "尾缀统计", Label: "受益学生人数单位", Kind: KindText, Hint: "紧跟在人数后面，比如「万人次」", anchor: "万人次", occurrence: 1},
	{ID: "sfx_lead_hours", Segment: "suffix", Group: "尾缀统计", Label: "志愿时长说明文字", Kind: KindText, Hint: "数值接在这句后面", anchor: "累计志愿服务时长"},
	{ID: "sfx_hours", Segment: "suffix", Group: "尾缀统计", Label: "志愿时长数量", Kind: KindNumber, Unit: "万小时", anchor: "23万", suffix: "万", NameField: "sfx_lead_hours"},
	{ID: "sfx_unit_hours", Segment: "suffix", Group: "尾缀统计", Label: "志愿时长单位", Kind: KindText, Hint: "紧跟在时长后面，比如「小时」", anchor: "小时"},
	{ID: "sfx_slogan_lead", Segment: "suffix", Group: "尾缀统计", Label: "口号上半句", Kind: KindText, Hint: "下一行是「助力 __ 万乡村少年梦想启航！」", anchor: "励志阳光心汇心课堂，"},
	{
		ID: "sfx_slogan", Segment: "suffix", Group: "尾缀统计", Label: "口号里的少年数量", Kind: KindNumber, Unit: "万",
		Hint: "「助力 __ 万乡村少年梦想启航！」", anchor: "助力30万乡村少年梦想启航！",
		prefix: "助力", suffix: "万乡村少年梦想启航！",
	},

	// ---- 尾缀：国内账户 ----
	{ID: "sfx_cny_title", Segment: "suffix", Group: "国内账户", Label: "国内账户标题", Kind: KindText, Hint: "国内账户这一段的小标题", anchor: "国内爱心捐款账户"},
	{ID: "sfx_cny_name_label", Segment: "suffix", Group: "国内账户", Label: "户名标签", Kind: KindText, Hint: "户名前面的文字", anchor: "户名："},
	{ID: "sfx_acct_name", Segment: "suffix", Group: "国内账户", Label: "户名", Kind: KindText, anchor: "南京励志阳光心汇心公益基金会", NameField: "sfx_cny_name_label"},
	{ID: "sfx_cny_bank_label", Segment: "suffix", Group: "国内账户", Label: "开户行标签", Kind: KindText, Hint: "开户行前面的文字", anchor: "开户行："},
	{ID: "sfx_bank_branch", Segment: "suffix", Group: "国内账户", Label: "开户行", Kind: KindText, anchor: "招商银行南京分行长江路支行", NameField: "sfx_cny_bank_label"},
	{ID: "sfx_cny_acct_label", Segment: "suffix", Group: "国内账户", Label: "账号标签", Kind: KindText, Hint: "账号前面的文字", anchor: "账号："},
	{ID: "sfx_acct_cny", Segment: "suffix", Group: "国内账户", Label: "人民币账号", Kind: KindText, anchor: "125906662310601", NameField: "sfx_cny_acct_label"},

	// ---- 尾缀：海外账户 ----
	{ID: "sfx_os_title", Segment: "suffix", Group: "海外账户", Label: "海外账户标题", Kind: KindText, Hint: "海外账户这一段的小标题", anchor: "海外爱心捐款账户"},
	{ID: "sfx_en_name_label", Segment: "suffix", Group: "海外账户", Label: "英文名称标签", Kind: KindText, Hint: "公司英文名称上一行的文字", anchor: "公司英文名称 Company name:"},
	{ID: "sfx_en_name", Segment: "suffix", Group: "海外账户", Label: "公司英文名称", Kind: KindText, anchor: "Nanjing Sunshine Charity Foundation", NameField: "sfx_en_name_label"},
	{ID: "sfx_bank_en_label", Segment: "suffix", Group: "海外账户", Label: "银行名称标签", Kind: KindText, Hint: "银行英文名称上一行的文字", anchor: "银行名称 Account name："},
	{ID: "sfx_bank_en", Segment: "suffix", Group: "海外账户", Label: "银行名称（英文）", Kind: KindText, anchor: "CHINA MERCHANTS BANK NANJINGBRANCH", NameField: "sfx_bank_en_label"},
	{ID: "sfx_bank_addr_label", Segment: "suffix", Group: "海外账户", Label: "银行地址标签", Kind: KindText, Hint: "银行地址上一行的文字", anchor: "银行地址 Bank address："},
	{ID: "sfx_bank_addr1", Segment: "suffix", Group: "海外账户", Label: "银行地址第一行", Kind: KindText, anchor: "NO 119 RUANJIANDADAO YUHUATAIDISTRICT NANJING", NameField: "sfx_bank_addr_label"},
	{ID: "sfx_bank_addr2", Segment: "suffix", Group: "海外账户", Label: "银行地址第二行", Kind: KindText, Hint: "当地名等第二行地址", anchor: "JIANGSU CHINA"},
	{ID: "sfx_swift_label", Segment: "suffix", Group: "海外账户", Label: "银行代码标签", Kind: KindText, Hint: "SWIFT 代码上一行的文字", anchor: "银行代码 SWIFT CODE："},
	{ID: "sfx_swift", Segment: "suffix", Group: "海外账户", Label: "银行代码 SWIFT", Kind: KindText, anchor: "CMBCCNBS261", NameField: "sfx_swift_label"},
	{ID: "sfx_usd_label", Segment: "suffix", Group: "海外账户", Label: "美元账号标签", Kind: KindText, Hint: "美元账号上一行的文字", anchor: "公司美元经常户账号 Bank account："},
	{ID: "sfx_acct_usd", Segment: "suffix", Group: "海外账户", Label: "基金会美元经常项目捐赠外汇账户", Kind: KindText, anchor: "125906662332000", NameField: "sfx_usd_label"},

	// ---- 尾缀：图片 ----
	{ID: "sfx_img_header", Segment: "suffix", Group: "图片", Label: "顶部装饰图", Kind: KindImage, imgIndex: 0},
	{ID: "sfx_img_heart", Segment: "suffix", Group: "图片", Label: "爱心图标", Kind: KindImage, imgIndex: 1},
	{ID: "sfx_img_qrcode", Segment: "suffix", Group: "图片", Label: "二维码图片", Kind: KindImage, imgIndex: 2},
}

// initFieldDefaults 从内置模板里把每个字段的初始值取出来，避免在两处维护同一份文案。
func init() {
	for index := range suffixFields {
		field := &suffixFields[index]
		if start, end, ok := locateField(builtinTemplates[field.Segment], *field); ok {
			matched := builtinTemplates[field.Segment][start:end]
			field.Value = normalizeDefault(*field, matched)
		}
	}
}

func normalizeDefault(field FieldDef, matched string) string {
	switch field.Kind {
	case KindImage:
		// 模板里的图片地址带 &amp;，取出时还原成普通 URL，界面才能正常预览。
		return html.UnescapeString(matched)
	case KindDate:
		if parsed, err := time.Parse("2006年1月2日", matched); err == nil {
			return parsed.Format("2006-01-02")
		}
		return matched
	case KindNumber:
		trimmed := strings.TrimSuffix(strings.TrimPrefix(matched, field.prefix), field.suffix)
		return strings.TrimSpace(trimmed)
	default:
		return matched
	}
}

// fieldByID 按 id 找字段定义。
func fieldByID(id string) (FieldDef, bool) {
	for _, field := range suffixFields {
		if field.ID == id {
			return field, true
		}
	}
	return FieldDef{}, false
}

// fieldDefaults 返回全部字段的初始值。
func fieldDefaults() map[string]string {
	values := make(map[string]string, len(suffixFields))
	for _, field := range suffixFields {
		values[field.ID] = field.Value
	}
	return values
}

// fieldsBySegment 按分段返回字段定义。
func fieldsBySegment(segmentID string) []FieldDef {
	list := []FieldDef{}
	for _, field := range suffixFields {
		if field.Segment == segmentID {
			list = append(list, field)
		}
	}
	return list
}

// nthIndex 返回 needle 第 occurrence 次出现的下标。
func nthIndex(content, needle string, occurrence int) int {
	if needle == "" {
		return -1
	}
	offset := 0
	for i := 0; i <= occurrence; i++ {
		index := strings.Index(content[offset:], needle)
		if index < 0 {
			return -1
		}
		offset += index
		if i < occurrence {
			offset += len(needle)
		}
	}
	return offset
}

var imgTagPattern = regexp.MustCompile(`(?is)<img\b[^>]*>`)
var imgSrcPattern = regexp.MustCompile(`(?i)\bsrc\s*=\s*"([^"]*)"`)

// locateField 在模板里找到字段对应的可替换区间 [start, end)。
func locateField(content string, field FieldDef) (int, int, bool) {
	// 没有文本锚点的图片字段：按"第几张带 src 的 <img>"定位。
	if field.anchor == "" {
		matches := imgTagPattern.FindAllStringIndex(content, -1)
		seen := 0
		for _, match := range matches {
			tag := content[match[0]:match[1]]
			src := imgSrcPattern.FindStringSubmatchIndex(tag)
			if src == nil {
				continue
			}
			if seen == field.imgIndex {
				return match[0] + src[2], match[0] + src[3], true
			}
			seen++
		}
		return 0, 0, false
	}

	index := nthIndex(content, field.anchor, field.occurrence)
	if index < 0 {
		return 0, 0, false
	}
	start := index
	if field.attr {
		start = index + len(field.anchor)
		end := strings.Index(content[start:], `"`)
		if end < 0 {
			return 0, 0, false
		}
		return start, start + end, true
	}
	return start, start + len(field.anchor), true
}

// renderFieldValue 把字段值转成写回 HTML 的字符串。
func renderFieldValue(field FieldDef, value string) string {
	switch field.Kind {
	case KindImage:
		return strings.NewReplacer("&", "&amp;", `"`, "&quot;").Replace(value)
	case KindDate:
		if parsed, err := time.Parse("2006-01-02", value); err == nil {
			return parsed.Format("2006年1月2日")
		}
		return html.EscapeString(value)
	case KindNumber:
		return html.EscapeString(field.prefix + value + field.suffix)
	default:
		return html.EscapeString(value)
	}
}

// renderSegment 用当前字段值把某一段模板渲染成最终 HTML。
func renderSegment(segmentID string, values map[string]string) string {
	content, ok := builtinTemplates[segmentID]
	if !ok {
		return ""
	}

	type edit struct {
		start int
		end   int
		text  string
	}
	edits := []edit{}

	for _, field := range suffixFields {
		if field.Segment != segmentID {
			continue
		}
		start, end, ok := locateField(content, field)
		if !ok {
			continue
		}
		value, set := values[field.ID]
		if !set {
			value = field.Value
		}
		edits = append(edits, edit{start: start, end: end, text: renderFieldValue(field, value)})
	}

	// 从后往前替换，避免前面的改动影响后面字段的下标。
	sort.Slice(edits, func(i, j int) bool { return edits[i].start > edits[j].start })
	for _, item := range edits {
		content = content[:item.start] + item.text + content[item.end:]
	}
	return content
}

// renderSegments 按给定顺序渲染多段并拼接。
func renderSegments(ids []string, values map[string]string) string {
	parts := make([]string, 0, len(ids))
	for _, id := range ids {
		if _, ok := segmentByID(id); !ok {
			continue
		}
		parts = append(parts, renderSegment(id, values))
	}
	return strings.Join(parts, "\n")
}

// segmentByID 按 id 找片段定义。
func segmentByID(id string) (Segment, bool) {
	for _, segment := range segments {
		if segment.ID == id {
			return segment, true
		}
	}
	return Segment{}, false
}

var (
	scriptPattern  = regexp.MustCompile(`(?is)<script[^>]*>.*?</script>`)
	stylePattern   = regexp.MustCompile(`(?is)<style[^>]*>.*?</style>`)
	brPattern      = regexp.MustCompile(`(?i)<br\s*/?>`)
	blockEndRegexp = regexp.MustCompile(`(?i)</(p|section|div|h[1-6]|li)>`)
	tagPattern     = regexp.MustCompile(`(?s)<[^>]+>`)
)

// plainTextFromHTML 生成纯文本兜底内容：去标签、反转义、压缩空白。
func plainTextFromHTML(content string) string {
	text := scriptPattern.ReplaceAllString(content, "")
	text = stylePattern.ReplaceAllString(text, "")
	text = brPattern.ReplaceAllString(text, "\n")
	text = blockEndRegexp.ReplaceAllString(text, "\n")
	text = tagPattern.ReplaceAllString(text, "")
	text = html.UnescapeString(text)
	lines := strings.Split(text, "\n")
	out := make([]string, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line != "" {
			out = append(out, line)
		}
	}
	return strings.Join(out, "\n")
}
