# Changelog

## 1.7.1

The whole UI is now bilingual — it follows your VS Code display language automatically:

- Panel, status bar, dialogs, output panel, mirroring overlays and the environment check all go through a new i18n layer; a Chinese VS Code shows Chinese, everything else shows English
- `i18n.js` holds 334 strings in both languages; the webview gets the whole table injected once instead of keeping a second copy in front-end code
- Unit tests now assert on i18n keys instead of hard-coded strings from one language

中文说明：界面全面双语化。面板、状态栏、弹窗、输出面板、投屏提示、环境自检全部接入 i18n，跟随 VSCode 界面语言自动切换；单元测试改为按 key 断言，不再绑定具体语言。

## 1.7.0

Internationalization — the extension is now usable by people who don't read Chinese:

- `description` and `README.md` are in English (the marketplace listing is what non-Chinese users see first); the full Chinese documentation is kept as `README.zh-CN.md`
- Command titles are localized the official VS Code way: `package.nls.json` (English) / `package.nls.zh-cn.json` (Chinese). The palette shows Chinese on a Chinese VS Code and English everywhere else — no code changes involved
- Configuration descriptions and enum descriptions rewritten in English (VS Code does not support l10n for configuration contributions, so English is the single source)
- Sidebar view name changed from 运行 to Runner

中文说明：插件已国际化。市场页描述与 README 改为英文（面向海外用户），完整中文文档保留在 `README.zh-CN.md`；命令标题按 VS Code 界面语言自动切换中英文。

## 1.6.2

- 修复多 `MAIN/LAUNCHER` 入口的工程「装完启动不起来」：系统 `resolve-activity` 会返回 `com.android.intentresolver/.ResolverActivity`，旧实现直接 `am start` 它只会拉起系统选择器，应用实际没被打开。改为用 `query-activities` 解析全部入口，并拒绝启动系统选择器
- 多入口时不再弹选择框：自动优先非 debug 专用入口（`src/debug*` 源集里声明的，如调试页），输出面板会打印实际启动的入口
- 新增设置 `androidRunner.launchActivity`：直接指定启动入口（`包名/.Activity` 或 `.Activity`），适合 CI / 固定入口场景
- 新增命令「Android: 选择启动入口（多入口工程）」：手动指定并记住入口，也可恢复自动；选择结果按包名记住
- 指定入口启动失败时自动回退到 `monkey` 的 LAUNCHER 意图，并在输出面板说明

## 1.6.1

- 修复版本回退装不上：设备上已装版本的 `versionCode` 更高时，自动用 `adb install -d` 降级安装并保留应用数据，不再只能卸载重装；完成后侧栏状态区标明「已降级安装」，不弹窗打断
- 签名不一致与版本回退分开提示；签名冲突且未识别到包名时给出明确指引，不再静默失败

## 1.6.0

- 新增「清理重建」：面板按钮 + 命令「Android: 清理缓存并重新编译」，先清理构建缓存残留再编译，不需要离开 VSCode
- 编译失败自动识别增量缓存问题：Gradle 输出命中 `defined multiple times`、`Duplicate class`、`DexArchiveMergerException` 等特征时，失败提示直接给出「清理缓存并重试」，输出面板同时说明原因
- 新增设置 `androidRunner.cleanScope`：`stale`（默认，只清 `transforms`/`dex` 等缓存，最快）/ `intermediates`（清整个中间产物目录）/ `gradle`（`gradlew :<module>:clean`）
- 清理后会打印实际删掉的目录与释放空间，便于判断是否命中问题

## 1.5.0

- 新增内嵌投屏（实验）：画面显示在 VSCode 面板里，用鼠标键盘操作（点击、滑动、滚轮、常用按键）。默认不启用，通过命令「Android: 投屏（内嵌面板 · 实验）」触发
- 扩展自带 scrcpy server（`bin/scrcpy-server`），目标是让内嵌投屏不依赖本机安装 scrcpy
- 新增设置 `androidRunner.mirrorMode`：默认 `window`（外部 scrcpy 窗口）；`panel` 为内嵌实验路径；`auto` 优先内嵌、失败回退
- 内嵌模式用 WebCodecs 硬解 H.264 Annex-B，解码器参数从码流 SPS 推导，不硬编码 profile/level
- 画面隐藏时自动暂停解码，恢复时重新要关键帧，避免后台空转
- 随包附上 scrcpy 的 Apache 2.0 许可声明（`bin/scrcpy-server.LICENSE`）

## 1.4.0

- 新增投屏：面板「投屏」按钮与命令「Android: 投屏到电脑」，基于 scrcpy 在电脑上显示并操作手机（点击、滑动、输入、音量、旋转）
- 自动探测 scrcpy（设置项 → `PATH` → Homebrew / 常见安装目录），未安装时提示安装命令并支持一键复制
- 把探测到的 adb 路径通过 `ADB` 环境变量传给 scrcpy，SDK 不在默认位置也能用
- 每台设备只保留一个投屏窗口，关闭窗口即释放；扩展停用时回收残留进程
- 新增设置 `androidRunner.scrcpyPath`、`androidRunner.scrcpyArgs`

## 1.3.0

- 支持多渠道工程（`productFlavors`）：新增 `androidRunner.flavor` 设置与面板「渠道」输入框（下拉候选 + 自由输入，留空自动）
- 渠道识别：静态解析 `build.gradle(.kts)` 的 `productFlavors`（含 `create("x")` 写法），再从已构建的 `outputs/apk/<flavor>/` 反推动态生成的渠道
- 渠道选择优先级：显式设置 → 多维度降级 → 唯一渠道 → `official` → `dev` → 自动取第一个；原则是「总能跑起来」，不会因为渠道有歧义把按钮禁用
- **修复多渠道工程误触发全量构建**：未确定渠道时不再退回无意义的 `assembleDebug`（单维度多渠道会一次编译所有渠道），改为自动选中一个渠道
- **修复多渠道装错包**：指定渠道后只在 `outputs/apk/<flavor>/<variant>/` 下查找 APK，不再回退到无渠道的 `outputs/apk/debug`
- 多维度渠道（两个及以上 `flavorDimensions`）按普通 `assembleDebug` 构建，APK 定位放宽到「任一以变体名结尾的产物」，保证能装上一个包
- Gradle 任务名按 AGP 规则生成：`assemble<Flavor><Variant>`（如 `assembleOfficialDebug`、`assemble_360Debug`）
- 支持 AGP 3.x 的 `output.json` 产物清单
- 签名冲突重装前先用 `pm list packages` 核对设备实际包名，正确处理 `applicationIdSuffix`

## 1.2.5

- Android 11+（SDK ≥ 30）使用 `adb install --fastdeploy` 增量安装，只传输 APK 中变化的块，170 MB 的包改几行代码通常只传几 MB
- 增量安装失败时自动回退到全量安装，不影响成功率
- 安装日志输出实际耗时，便于对比增量与全量
- 修复：签名冲突提示中点「取消」后仍然继续启动应用的问题

## 1.2.4

- 扩展更名为 `android-device-runner` / "Android Device Runner"（原 `android-runner` 与 Marketplace 已有扩展同名，无法发布）

## 1.2.3

首个公开版本。

- 活动栏面板：设备列表、模块 / 变体选择、一键「运行到设备」
- 环境自动探测：`adb`、Android SDK、JDK、Gradle 工程根，探测不到才需要改设置
- 命令：编译并安装启动、仅编译、仅安装 APK、仅启动、查看 logcat、环境自检、取消编译
- 状态栏显示设备数量与应用运行状态，按可配置间隔轮询
- 签名不一致 / 版本回退时提示并支持一键卸载重装
- 支持 macOS / Windows / Linux，最低 VS Code 1.70
