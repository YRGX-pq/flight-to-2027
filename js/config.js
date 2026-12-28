// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// Project: 2027 跨年烟火大会 (flight-to-2027) — fork updates by YRGX-pq
// Original author: 吮指原味小p (cccwinp) — https://v.douyin.com/0xs1NcfouF0/
// Original repo: https://github.com/cccwinp/flight-to-2027
// Non-commercial use only. Keep author attribution & LICENSE notice intact.

// ---------------------------------------------------------------------------
// 集中配置（改这里即可）
// ---------------------------------------------------------------------------
export const CONFIG = {
  // 照片快闪最多使用多少张（与 photoMontage.js 的 14 个切点一一对应）
  maxPhotos: 14,

  // 默认图片加载/解码失败时的占位图
  fallbackPhoto: './assets/photos/placeholder_01.svg',

  // 终场祝福语（“祝福”按钮可编辑；保存在当前浏览器 localStorage）
  blessing: {
    defaultText: '2027 新年快乐 · 愿你所愿皆所得',
    maxLength: 80,
    storageKey: 'flight-to-2027:blessing',
    showFrom: 25.65, // 2027 成形（约 25.2s）与第一枚四尺玉（25.60s）之后
    showUntil: 29.9, // 循环结束前淡出
  },

  // 录屏模式：倒计时结束后自动从片头开始、隐藏控制界面、请求全屏
  recording: {
    countdown: 3,
  },

  // 流星雨（2D canvas 叠加层；飞行/巡航/自由飞/终场/录屏时显示，照片快闪段自动隐藏）
  // 可按 L 或点左上角「流星」开关；偏好保存在当前浏览器。
  meteors: {
    enabled: true,
    ratePerSecond: 2.4,
    maxCount: 42,
    burstEveryMin: 6,
    burstEveryMax: 11,
    burstCountMin: 6,
    burstCountMax: 10,
    storageKey: 'flight-to-2027:meteors',
  },
};

// 默认使用 14 张极简数字占位图（不包含任何私人照片）。
// 想换成自己的照片：用页面「换照片」在本地导入，或替换 assets/photos/ 并改这里。
export const DEFAULT_PHOTO_URLS = [
  './assets/photos/placeholder_01.svg',
  './assets/photos/placeholder_02.svg',
  './assets/photos/placeholder_03.svg',
  './assets/photos/placeholder_04.svg',
  './assets/photos/placeholder_05.svg',
  './assets/photos/placeholder_06.svg',
  './assets/photos/placeholder_07.svg',
  './assets/photos/placeholder_08.svg',
  './assets/photos/placeholder_09.svg',
  './assets/photos/placeholder_10.svg',
  './assets/photos/placeholder_11.svg',
  './assets/photos/placeholder_12.svg',
  './assets/photos/placeholder_13.svg',
  './assets/photos/placeholder_14.svg',
];
