# 本 Fork 的改动与验证

本仓库是 [cccwinp/flight-to-2027](https://github.com/cccwinp/flight-to-2027) 的非商用 Fork（原作者：**吮指原味小p**，CC BY-NC-SA 4.0）。原版的时间轴（125.85 BPM / 30.025s）、2027 终场、默认音乐与视觉设计保持；默认占位图补齐为 14 张。本次在保留完整卡点的前提下，把照片段从固定 14 张扩展为**按上传数量自动排布 1–100 个切点**（14 张仍保留原版编排），新增**换音乐/自定义音乐 + 自动节拍对齐**、祝福语、流星雨、录屏模式，并做健壮性、首屏、无障碍、文档与分享优化，恢复页面左下角原作者署名。

## 一、新增功能

- **祝福语卡片**：左上角「祝福」或 `B` 打开，最多 80 字，保存在当前浏览器 `localStorage`（不上传）；终场 `25.65–29.9s` 以暖金卡片显示在画面下方（字幕上方）；留空则不显示，可「恢复默认」。配置在 `js/config.js → CONFIG.blessing`。
- **录屏模式**：左上角「录屏」或 `R`，请求全屏 → 3 秒倒计时 → 自动从片头播放并进入纯净模式；倒计时中 `Esc`/`R`/「取消」退出；录制中按 `H`/`Esc` 退出纯净模式。不内置视频编码，请用系统录屏/OBS；倒计时可在 `CONFIG.recording.countdown` 调整。
- **流星雨**：`js/meteorShower.js` 在 WebGL 舞台上方绘制发光拖尾流星（2D canvas + additive）；默认开启，巡航/自由飞/终场/录屏与纯净模式下显示，照片快闪段自动隐藏；带随机小爆发与大流星；按 `L` 或左上角「流星」开关并记住偏好；`prefers-reduced-motion` 下自动降密度、取消爆发；配置在 `CONFIG.meteors`。
- **换音乐**：底部「换歌」或 `N` 打开弹窗；默认保留 `assets/bgm.mp3`；新增 3 首原创合成备选（`assets/music/countdown.m4a` / `snow-bells.m4a` / `golden-ember.m4a`，均 125.85 BPM / 约 30s，完整卡点）；内置选择写入 `localStorage`；支持上传自定义音频（≥30s、≤25MB、浏览器可解码），`js/beatSync.js` 自动检测 BPM/拍点并把照片切点对齐到检测节拍，超长歌曲按 30.025s 手动回卷；自定义音乐仅当前会话有效。详见 `assets/music/NOTICE.md`。
- **照片按上传数量输出（1–100 张）**：新增 `placeholder_13.svg`、`placeholder_14.svg`，默认 14 张占位图；上传 N 张即生成 N 个切点、每张只出现一次（不再固定 14 张/循环复用）。1–18 张落在拍点（14 张保留原版编排），19–36 张落半拍，37–72 张落 1/4 拍，73–100 张落 1/6 拍；自定义音乐按检测 BPM 自动选 1/1–1/16 拍细分。超过 100 张忽略并提示；设置上传上限 100。大数量（>36）跳过逐张人脸检测/逐张模糊背景并降低压缩分辨率；HEIC/坏文件跳过；图片失败回退占位图。
- **移动端 4:3 照片卡片**：宽图/竖图 `contain` 保护内容，空带用同图模糊填充；底栏在“开启音乐”长文案下不换行、不与署名重叠。

## 二、健壮性与体验修复

- 纯模式：`#hud`/署名/隐藏控件加 `visibility`/`pointer-events`/`inert`，隐藏按钮不可点、不可 Tab 聚焦。
- 首次点击竞态：`2027`/`齐射`/手势先 `await` 音乐启动，再执行动作，不再被 `jumpTo(0)` 清掉。
- 音频/循环：`audioEl` error 监听、失败提示；循环同步改用音频 `currentTime` 回退/大跳检测静默重同步，去掉会批量补发 cue 的条件；不裁剪 gapless 的引擎下不提前回卷。
- 后台/失焦/键鼠：`blur`/`visibilitychange`/`pointercancel`/`lostpointercapture` 清理；指针捕获；`e.repeat`、Ctrl/Meta/Alt 屏蔽、按钮上的 Space/Enter 交还控件；长按 `G/2` 不重复触发。
- 手势：照片段 `setPaused` 接线；Worker 请求 id、迟到回复丢弃、连续失败自动关闭提示；外部停止同步按钮；加载中重复点击不取消启动。
- WebGL/启动：启动前 WebGL2 探测；构造 try/catch；启动/失败遮罩与“刷新页面”；`webglcontextlost/restored` 提示；`<noscript>`；12 秒加载超时提示。
- 音乐按钮语义：未播放「开启音乐」/播放中「音乐」/静音「已静音」，`aria-pressed` 同步。
- 无障碍：`prefers-reduced-motion` 关闭全屏闪、切镜缩放/倾斜、beat 脉冲与震动；`:focus-visible`；`aria-pressed/live/busy`；`sr-only` 手势说明；`100dvh`；移动端按钮热区 ≥34px。
- 首屏与分享：全景改为 2048px WebP（约 42KB，原 1.55MB JPEG）；照片与音乐改为首帧渲染后再加载；新增 `docs/og-cover.jpg`（1200×630）、`docs/apple-touch-icon.png`；补 `og:image/og:url/canonical/twitter:card`。
- 署名：恢复页面左下角 `by 吮指原味小p`，并标注 Fork 更新者与 CC BY-NC-SA 4.0 链接（CC BY 要求署名与注明修改）；正常观看时刻意调暗（约 30% 不透明度，悬停变亮），纯净/录屏模式下完全隐藏，不进入录屏画面。

## 三、验证结果

本机无头 Chrome（Chrome 158 + SwiftShader 软件渲染）实测：

- 桌面 1440×900：`boot_ok=True`，0 个 404、0 console error、0 exception、无元素重叠；照片段、2027 终场、祝福语卡片、控制按钮、音乐/静音均正常；音频 `duration=30.024807`。
- 手机 390×844：4:3 照片卡片正常、无布局重叠；底栏单行；祝福语终场显示正常；照片延后加载仍能在 15.71s 切点前就绪。
- 功能探针：首点 2027（音乐未播放）后 `manual2027Timer≈4.7`、`finaleAnchor=true`；祝福语保存/显示/隐藏；录屏倒计时→纯模式→从头播放→退出/取消；换照片 2 有效+1 坏文件、15 张全部接收（旧 14 张上限已取消）。
- 换音乐专项（`tools/music_probe.py`）：弹窗显示 4 个内置选项；点击「星夜倒计时」后 `audioSrc=countdown.m4a`、`duration≈30.025`、切点保持原版；自定义上传 125.85 BPM 曲目检测约 126 BPM、切点约 15.70–23.80s；上传 100 BPM 测试曲检测 100 BPM、切点按 0.6s 半拍网格（15.29–23.09s）；10 秒短音频被拒绝并提示；`N` 打开、`Esc` 关闭；自定义音乐异步分析后自动播放被拦截时会出现「点击开启音乐」并可点击继续。
- 照片数量专项（`tools/photo_probe.py`，5/20/100/1 张）：5 张→5 切点（拍点，时长约 1.43/1.91s 均衡）；20 张→20 切点（半拍，15.71–23.81s）；100 张→100 切点（1/6 拍，15.71–24.13s，`imgNodes=100`、`bgNodes=0`）；100 BPM 自定义音乐下 100 张→1/8 拍、20 张→1/2 拍；切回原版后 20 张重新按内置 125.85 BPM 网格排布；1 张→1 切点并保持到 24.29s；上传 100 张在本机无头 Chrome 下约 1–2 秒完成（测试图为 640×480）。
- 流星雨：飞行/巡航画面可见（`meteorBurst` 调试截图）；按 `L` 可开关并持久化；照片段 `montage-hidden` 隐藏、终场恢复；录屏/纯净模式下仍可见。
- 署名：正常模式颜色约 30% 不透明度；`recording-mode` / `pure-mode` 下 `opacity:0`、`visibility:hidden`；退出纯净/录屏后恢复暗色显示（悬停可临时变亮）。
- 文档：README 新增「完整操作说明（所有功能）」：30 秒时间轴、基础操作与全部快捷键、音乐/音效、照片更换、祝福语、录屏、流星雨、手势、纯净模式、手机/触屏、常见问题；并修正了此前快捷键表中「B 关闭弹窗」等不准确描述。
- 手势：软件渲染下 Worker 初始化超时后自动回退主线程 CPU 并成功就绪；真机应远快于此。
- 注：软件渲染下手机终场 bloom 偏糊，真机性能与画质请以实际设备为准；Safari/微信内置浏览器未在本机实测。

## 四、常用配置

- `js/config.js`：照片上限（100）、默认占位图路径、祝福语默认文案/显示时段/字数、录屏倒计时、流星雨参数、音乐曲目列表与自定义限制、失败兜底图。
- `js/fpvFlight.js`：`LOOP_DURATION`（30.025）、`BEAT_CUES`、`VOCAL_SLOWMO_START/END`。
- `js/photoMontage.js`：`MONTAGE_CUTS`（14 个基础动作模板）、`MONTAGE_START/END`、`VISUAL_LEAD_SEC`；运行时切点由 `setCutTiming()` 动态设置。
- `js/beatSync.js`：自定义音乐拍点检测、`buildPhotoCutPlan()` 按数量/节拍细分排布切点。
- `js/audio.js`：`src` 切换、`loopEnd` 手动循环、原版/内置/自定义曲目统一时钟。
- `js/main.js`：`SUBTITLES`、Bloom 时段。
- 替换照片/音乐后请同步检查以上切点/时长；详见 README。

## 五、协议

- 原项目与本 Fork 均沿用 **CC BY-NC-SA 4.0**；原作者：**吮指原味小p（cccwinp）**，<https://github.com/cccwinp/flight-to-2027>。
- 请保留页面与源码中的原作者署名、许可证与修改说明；禁止商用、禁止冒充原创。
- 如你将本仓库二次部署到自己的公开域名，请自行确认音频与照片的版权授权。
