/**
 * MydefineFun.js —— Bot.js Pro（v8 / Rhino 第一代 API）便捷函数库
 *
 * 移植自 CSDN 文章《Auto.js实现自动授权截屏权限》中的 getScreenCapture()：
 *   原文章思路：主线程调用 requestScreenCapture() 阻塞等待系统弹窗，
 *               子线程用无障碍选择器找到“允许/立即开始”按钮并点击，从而实现无人值守自动授权。
 *
 * Auto.js → Bot.js Pro (v8) 命令对照：
 *   requestScreenCapture()                   →  $images.requestScreenCapture(options)   （全局 requestScreenCapture() 同样保留）
 *   captureScreen()                          →  $images.captureScreen()                 （全局 captureScreen() 同样保留）
 *   threads.start(fn) / Thread.interrupt()   →  threads.start(fn) / thread.interrupt()   （Bot.js 保留 threads 模块）
 *   textMatches(/(...)/).findOne(10000)      →  textMatches(/(...)/).findOne(10000)      （UiSelector 语法一致，findOnce() 为单次查找）
 *   Allow.click()                            →  UiObject.click()；失败时退回 click(x, y)（Bot.js 保留坐标点击）
 *   auto.service                             →  auto.service（无障碍服务实例，未开启时为 null）
 *   （无）                                   →  $images.getScreenCaptureOptions()        （Bot.js 8.8.12+ 新增：未申请权限返回 null）
 *
 * 注意：本文件按 Rhino（ES5）语法书写，请使用 @var / function，不要改写成箭头函数或 const/let。
 */

var mydefine = {};

/**
 * 系统截屏授权弹窗里“确认”按钮的文案正则。
 * 覆盖：原生 Android（立即开始 / 开始录制 / 开始投射）、国内 ROM（允许 / 同意 / 确定）、英文系统（Start now / Allow / OK）。
 * 原文章的 /(允许|立即开始|统一)/ 中“统一”疑为“同意”的笔误，这里补全并保留原有关键字。
 */
mydefine.SCREEN_CAPTURE_ALLOW_REGEX =
    /(立即开始|开始录制|开始投射|立即录制|立即开始录制|允许|同意|确定|Start now|Start recording|Start casting|Allow|OK)/i;

/** 读取控件文字用于日志，出错返回空串 */
function nodeLabel(node) {
    try {
        return String(node.text() || node.desc() || "");
    } catch (e) {
        return "";
    }
}

/**
 * 当前脚本引擎是否已经持有系统截图权限。
 * Bot.js 8.8.12+ 提供 $images.getScreenCaptureOptions()：未申请时返回 null，已申请时返回配置对象。
 */
mydefine.hasScreenCapturePermission = function () {
    try {
        if (typeof $images !== "undefined" && $images.getScreenCaptureOptions) {
            return $images.getScreenCaptureOptions() !== null;
        }
    } catch (e) {
        log("hasScreenCapturePermission 异常: " + e);
    }
    return false;
};

/**
 * 自动申请系统截图权限：弹出授权框时由子线程用无障碍点击“允许/立即开始”，无需人工操作。
 *
 * @param {Object} [options] 透传给 $images.requestScreenCapture(options)
 *        { width: -1, height: -1, orientation: 0, async: false }
 *        orientation: -1 当前方向 / 0 自动适应 / 1 竖屏 / 2 横屏；async:true 时改为监听 screen_capture 事件
 * @param {number} [timeoutMs=15000] 子线程等待弹窗出现的最长时间（毫秒）
 * @returns {boolean} 是否已成功拿到截图权限
 */
mydefine.getScreenCapture = function (options, timeoutMs) {
    options = options || { orientation: 0 };
    timeoutMs = timeoutMs || 15000;

    // 0) Bot.js 新增能力：已有权限直接返回，避免重复申请抛异常
    if (mydefine.hasScreenCapturePermission()) {
        log("已持有截图权限，跳过申请");
        return true;
    }

    var finished = threads.atomic(0); // 0=还在等弹窗；1=申请流程已结束
    var clicked = threads.atomic(0);  // 是否已点到过按钮（仅用于日志）

    // 1) 子线程：轮询屏幕上的“允许/立即开始”按钮并点击
    var clickThread = threads.start(function () {
        if (auto.service == null) {
            log("无障碍服务未开启：无法自动点击授权弹窗，请手动点“立即开始/允许”");
            return;
        }
        var deadline = Date.now() + timeoutMs;
        while (finished.get() === 0 && Date.now() < deadline) {
            var btn = null;
            try {
                // 与 Auto.js 一致的 UiSelector：textMatches(正则).findOnce() 只查一次，避免死等
                btn = textMatches(mydefine.SCREEN_CAPTURE_ALLOW_REGEX).findOnce();
            } catch (e) {
                // 弹窗切换瞬间查询失败属正常，下一轮再试
            }
            if (btn != null) {
                var ok = false;
                try {
                    ok = btn.click(); // 首选控件点击（无障碍）
                } catch (e1) {
                    log("控件 click() 异常: " + e1);
                }
                if (!ok) {
                    try {
                        // 兜底：按控件 bounds 中心坐标点击（Bot.js 保留 click(x, y)）
                        var b = btn.bounds();
                        ok = click(b.centerX(), b.centerY());
                    } catch (e2) {
                        log("坐标点击异常: " + e2);
                    }
                }
                if (ok && clicked.get() === 0) {
                    clicked.set(1);
                    log("已点击截屏授权按钮: " + nodeLabel(btn));
                }
            }
            sleep(300);
        }
    });

    // 2) 主线程：阻塞等待系统弹窗结果（与原文章一致，由子线程去点弹窗）
    var granted = false;
    try {
        granted = $images.requestScreenCapture(options);
    } catch (e) {
        log("$images.requestScreenCapture 异常: " + e);
        granted = false;
    }

    // 3) 收尾：通知并中断子线程
    finished.set(1);
    try {
        clickThread.interrupt();
    } catch (e3) {
    }
    try {
        clickThread.join(2000);
    } catch (e4) {
    }

    // 4) 结果判断：返回值失败时再用 getScreenCaptureOptions() 复核一次（兼容旧版返回不准确的情况）
    if (!granted) {
        granted = mydefine.hasScreenCapturePermission();
    }

    if (granted) {
        log("已获得截图权限");
    } else {
        log("请求截图权限失败");
    }
    return granted;
};

/**
 * 便捷封装：确保拿到截图权限后立即截一张图。
 * 注意：$images.captureScreen() 返回的 Image 由系统托管，禁止手动 recycle()。
 *
 * @returns {Image|null}
 */
mydefine.captureScreenSafe = function (options, timeoutMs) {
    if (!mydefine.getScreenCapture(options, timeoutMs)) {
        return null;
    }
    try {
        return $images.captureScreen();
    } catch (e) {
        // 若 Bot.js 版本没有 $images.captureScreen，退回全局 captureScreen()
        try {
            return captureScreen();
        } catch (e2) {
            log("截图失败: " + e2);
            return null;
        }
    }
};

module.exports = mydefine;