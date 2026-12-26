/**
 * main.js —— 复现文章《Auto.js实现自动授权截屏权限》在 Bot.js Pro 里的完整用法
 *
 * 文章原版调用方式：
 *   var mydefine = require("MydefineFun.js");
 *   mydefine.getScreenCapture();
 *
 * 在 Bot.js 中的调用方式见下方：把 main.js 和 MydefineFun.js 放到同一个脚本目录，
 * 在 Bot.js 里运行 main.js 即可。
 */

// 1) 等无障碍服务就绪（自动点弹窗依赖无障碍；未开启会跳转到开启页并等待）
auto.waitFor();

// 2) 引入自定义函数库（优先当前目录相对路径，兼容部分版本不带 "./" 的写法）
var mydefine;
try {
    mydefine = require("./MydefineFun.js");
} catch (e) {
    mydefine = require("MydefineFun.js");
}

// 3) 自动申请截图权限：弹窗出现后由子线程点击“允许/立即开始”
//    options 为 Bot.js 的 $images.requestScreenCapture 参数：orientation 0 = 自动适应方向
var ok = mydefine.getScreenCapture({ orientation: 0 }, 15000);

if (!ok) {
    toastLog("请求截图权限失败");
} else {
    toastLog("已获得截图权限");

    // 4) 验证截图可用：截一张图并保存，确认权限真实生效
    var img = mydefine.captureScreenSafe({ orientation: 0 }, 5000);
    if (img) {
        var path = "/sdcard/botjs_capture_test.png";
        var saved = false;
        try {
            saved = $images.save(img, path);
        } catch (e) {
            try {
                saved = images.save(img, path);
            } catch (e2) {
                log("保存截图异常: " + e2);
            }
        }
        log("截图结果: " + (img ? ("宽 " + img.getWidth() + " 高 " + img.getHeight()) : "null"));
        log("保存截图到 " + path + ": " + saved);
        toastLog(saved ? "截图已保存: " + path : "截图成功但保存失败");
    } else {
        log("截图失败：权限已拿到但 captureScreen() 返回空");
    }
}