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
    id: 'image-watermark',
    name: '图片加水印',
    description: '给宣传图片批量添加水印，样式与位置可统一管理。',
    category: 'image',
    status: 'planned',
    accent: 'peach',
    icon: '水',
  },
];

export const statusText = {
  planned: '即将上线',
  available: '可用',
};
