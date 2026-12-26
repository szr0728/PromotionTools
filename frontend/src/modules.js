// 前端清单：与后端 modules.go 里的 categories / registry 一一对应。
// 以后新增分类或模块，只需要在这里追加一项，侧边栏和网格会自动渲染。
export const categories = [
  {
    id: 'wechat',
    name: '公众号工具',
    note: '公众号内容相关的排版与发布辅助',
    icon: '公',
  },
  {
    id: 'image',
    name: '图片工具',
    note: '宣传图片的处理与标注',
    icon: '图',
  },
  {
    id: 'doc',
    name: '文档工具',
    note: '文档与图片之间的格式转换',
    icon: '文',
  },
];

export const modules = [
  {
    id: 'wechat-suffix',
    name: '公众号尾缀',
    description: '把声明、公众号信息与尾缀一键复制成富文本，粘到公众号编辑器即可。',
    category: 'wechat',
    status: 'available',
    accent: 'pink',
    icon: '尾',
  },
  {
    id: 'image-logo',
    name: '图片加 logo',
    description: '给单张或一批宣传图套上同一套 logo，位置可拖拽、可九宫格对齐。',
    category: 'image',
    status: 'available',
    accent: 'peach',
    icon: '标',
  },
  {
    id: 'image-watermark',
    name: '图片加水印',
    description: '给单张或一批宣传图平铺文字水印，字号与间距随图片宽度等比缩放。',
    category: 'image',
    status: 'planned',
    accent: 'pink',
    icon: '水',
  },
  {
    id: 'pdf-to-image',
    name: 'PDF 转图片',
    description: '把 PDF 每页转成图片，可拼成一张长图或按页导出，支持斜向平铺水印。',
    category: 'doc',
    status: 'available',
    accent: 'mint',
    icon: '页',
  },
];

export const statusText = {
  planned: '即将上线',
  available: '可用',
};
