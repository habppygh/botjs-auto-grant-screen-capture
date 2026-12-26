# Bot.js Pro 实现「自动授权截屏权限」（复现 CSDN Auto.js 文章）

对应文章：<https://blog.csdn.net/weixin_52605050/article/details/121875426>《Auto.js实现自动授权截屏权限》

## 1. 原文章做了什么

- 主线程调用 `requestScreenCapture()`，此时系统弹出「要开始录制或投射屏幕内容吗？」授权框，主线程被阻塞；
- 提前用 `threads.start()` 起一个子线程，在无障碍模式下用 `textMatches(/(允许|立即开始|统一)/).findOne(10*1000)` 找到确认按钮并 `click()`；
- 用 `module.exports = mydefine` 把 `getScreenCapture()` 封装成可复用的 `MydefineFun.js`，`main.js` 里 `require` 后调用。

## 2. Bot.js 里这些命令怎么写

Bot.js Pro 的 v8（Rhino，第一代 API）刻意保持了与 Auto.js 一致的写法，原文章里的命令几乎可以 1:1 迁移，只有申请权限和判断状态两处建议换成 Bot.js 的新接口：

| 原文章（Auto.js） | Bot.js Pro v8 写法 | 说明 |
| --- | --- | --- |
| `requestScreenCapture()` | `$images.requestScreenCapture(options)` 或全局 `requestScreenCapture()` | 全局函数仍保留；`$images.requestScreenCapture` 额外支持 `{width, height, orientation, async}`，`orientation`：-1 当前方向 / 0 自动适应 / 1 竖屏 / 2 横屏；`async:true` 时不再用 `captureScreen()`，改为监听 `$images.on("screen_capture", cb)` |
| `captureScreen()` | `$images.captureScreen()` 或全局 `captureScreen()` | 返回的 Image 由系统托管，**禁止** `recycle()` |
| `threads.start(fn)`、`Thread.interrupt()` | 同名同用法 | `threads.start / interrupt / join / shutDownAll / atomic / lock` 都在 |
| `textMatches(/(...)/)`、`.findOne(10000)` | 同名同用法 | 选择器语法一致；`findOne(timeout)` 超时返回 `null`；`findOnce()` 只查一次 |
| `Allow.click()` | `UiObject.click()` | 点不动时可用 `btn.bounds()` 取中心坐标，再调全局 `click(x, y)`（Bot.js 同样保留） |
| `auto.service != null` | 同名 | 无障碍服务实例，未开启为 `null` |
| （原文章没有） | `$images.getScreenCaptureOptions()` | Bot.js 8.8.12+ 新增：未申请截图权限返回 `null`，已申请返回 `{width,height,orientation,density,async}`，用来判断“已有权限直接跳过”，避免重复申请抛异常 |
| `require("MydefineFun.js")` | `require("./MydefineFun.js")` | Bot.js 同样支持 `module.exports` 模块 |

> 关于 MCP 的说明：本次会话所在电脑检测到 `127.0.0.1:9637` 没有人监听（拒绝连接），说明 Bot.js 的 MCP 服务当前没连到这台电脑，无法通过 MCP 实机调用或跑脚本。上面这些命令是直接按 Bot.js Pro 官方文档（MCP 的 `api_docs` 查的也是这份文档）核对的。等 MCP 连上后，可以直接用 MCP 的 `api_docs` 复核并实机跑 `main.js`，步骤见第 5 节。

## 3. 文件说明

- `MydefineFun.js`：自定义函数库（Bot.js v8 / Rhino ES5 语法）
  - `hasScreenCapturePermission()`：`$images.getScreenCaptureOptions()` 是否非 null；
  - `getScreenCapture(options, timeoutMs)`：主线程阻塞申请，子线程每 300ms 用 `textMatches(正则).findOnce()` 轮询弹窗按钮并点击，默认等待 15 秒；点完后 `interrupt()` + `join(2000)` 收尾，失败时再用 `getScreenCaptureOptions()` 复核一次；
  - `captureScreenSafe(options, timeoutMs)`：拿到权限后立即 `$images.captureScreen()` 截一张。
- `main.js`：演示脚本，完整复刻文章调用方式：`auto.waitFor()` → `require("./MydefineFun.js")` → `mydefine.getScreenCapture({orientation: 0}, 15000)` → 截一张图存到 `/sdcard/botjs_capture_test.png` 验证。

## 4. 相对原文章的增强

1. 已有截图权限时直接返回 `true`（用 `$images.getScreenCaptureOptions()` 判断），不会重复弹窗或抛「已有权限」异常。
2. 按钮正则补全：`立即开始|开始录制|开始投射|立即录制|允许|同意|确定|Start now|Start recording|Start casting|Allow|OK`，原文章里的「统一」应为「同意」的笔误，已保留原有关键字并修正。
3. 子线程用「轮询 `findOnce()` + 截止时间」代替一次性 `findOne(10000)`，弹窗来得晚也能点到；主线程结束后一定会中断子线程，不会残留线程。
4. `btn.click()` 失败时自动退回按 `bounds()` 中心坐标调用 `click(x, y)`。
5. 申请失败时会用 `getScreenCaptureOptions()` 再复核，避免个别版本返回值不准；关键步骤全部打日志。

## 5. 在 Bot.js 里运行

1. 把 `main.js` 和 `MydefineFun.js` 复制到手机的同一目录（例如 `/sdcard/脚本/main.js`、`/sdcard/脚本/MydefineFun.js`）。
2. 打开 Bot.js 的无障碍服务（自动点弹窗依赖无障碍）。
3. **在 Bot.js 应用内**运行 `main.js`（文档提示：在其他 App 界面或后台申请容易一闪黑屏或一直阻塞）。
4. 首次弹窗如果 1~2 秒内被自动点掉并看到日志 `已点击截屏授权按钮: 立即开始`、`已获得截图权限`，且 `/sdcard/botjs_capture_test.png` 生成，即验证成功。

### 想让 AI 通过 MCP 复核/实机测试时

1. Bot.js Pro → 首页左侧抽屉 → **MCP 服务** → 打开开关；
2. 局域网：MCP 设置 → 网络 → 允许局域网连接，客户端地址 `http://<手机IP>:9637/mcp`；
   或 USB：手机开 USB 调试后电脑执行 `adb forward tcp:9637 tcp:9637`，地址用 `http://127.0.0.1:9637/mcp`；
3. 认证页复制 Bearer 令牌，首次调用在手机上点「允许」配对；
4. 之后可让 AI 用 MCP 的 `api_docs` 核对 `requestScreenCapture / threads / textMatches` 的最新用法，用 `engines` 运行 `main.js` 并回读日志（`console`），用 `screen` 截图验证。

## 6. 注意事项

- 截图权限**不能跨脚本引擎共享**，每个新脚本引擎都要重新申请一次（原文章同样如此）。
- Bot.js v8（Rhino）只支持 ES5 + 部分 ES6，改代码时不要引入箭头函数、`let/const`、模板字符串。
- Android 11+ 可备选 `$automator.takeScreenshot()`（无障碍直接截图，不需要截屏权限弹窗，但系统限制约每秒 1 次），适合只需低频截图的场景；高频/游戏场景仍建议用系统截图权限方案。
- `$images.captureScreen()` 返回的 Image 不要手动 `recycle()`，否则下一帧可能拿到已释放对象。

## 7. 本次核对的文档来源

- Bot.js Pro MCP 服务说明：<https://docs.botjs.org/guide/ai/mcp>
- images（截图权限、`$images.requestScreenCapture(options)`、`$images.getScreenCaptureOptions()`、`$images.stopScreenCapture()`）：<http://docs.smartcloudscript.com/v8/api/images.html>
- threads（多线程、`threads.atomic`、`Thread.interrupt/join`）：<http://docs.smartcloudscript.com/v8/api/threads.html>
- 选择器 `UiSelector`（`textMatches`、`findOne(timeout)`、`findOnce`）：<http://docs.smartcloudscript.com/v8/api/auto/selector.html>
- automator（`auto.service`、`auto.waitFor()`、`$automator.takeScreenshot()`）：<http://docs.smartcloudscript.com/v8/api/auto/automator.html>
- 权限引导（`$images.getScreenCaptureOptions()` 判断截图权限）：<http://docs.smartcloudscript.com/v8/api/ui/permission-guide.html>
- 坐标操作（全局 `click(x, y)`、`UiObject.bounds()`）：<https://docs.botdevhub.com/v8/api/coordinatesBasedAutomation.html>