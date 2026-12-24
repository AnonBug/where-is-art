const name = "虫子的艺术小筑";

export const miniApp = {
  autoEnabled: true,
  artworkThreshold: 3,
  activeSeconds: 60,
  dismissDays: 7,
  copyDays: 30,
  // Use the original WeChat code URL. Leave empty for copy-only mode.
  qrCodeUrl: "",
  cover: {
    id: "van-gogh-q1432536-whole",
    src: "media/masters/van-gogh-q1432536/b2e63c25e9f7/preview.webp",
    alt: "梵高《盛开的杏花》局部",
  },
  name,
  entry: "微信小程序",
  title: "把美术馆装进口袋",
  subtitle: "在微信里，随时随地高清看画",
  note: "2.4 万幅中外名画，免费免登录",
  scan: "微信扫码看画",
  copy: "复制小程序名称",
  resume: "继续看画",
  close: "关闭小程序引导",
  success: `已复制「${name}」，打开微信搜索即可。`,
  failure: "自动复制失败，请手动复制上方名称，打开微信搜索。",
};
