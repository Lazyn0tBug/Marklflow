//! **窗口外框** ✓：这一层决定窗口有没有系统画的边框与标题栏 ✓ ⇒ ⇒ 那处判断在这里 ✓
//! ⇒ ⇒ 页面侧只读结果 ✓ ⇒ ⇒ 页面不复制平台规则 ✓ ⇒ ⇒
//! **它管什么** ✓：边框 ✓、阴影 ✓、标题栏样式 ✓ ⇒ ⇒
//! **不归它管** ✓：拖拽区与窗口按钮长什么样 ✓ ⇒ ⇒ 那是页面侧的事 ✓ ⇒ ⇒
//! （`INV-CHROME-1` ✓ ⇒ ⇒ 《自绘窗口外框》§3 ✓）

/// **外框有三种样子** ✓ ⇒ ⇒ 一个地方列全 ✓ ⇒ ⇒ 页面按名字认它 ✓ ⇒ ⇒
///
/// **死代码随平台而不同** ✓：三种里只有当前目标那一个会被构造 ✓ ⇒⇒
/// ⇒⇒ 其余两个在**每种**目标下都是死的 ✓ ⇒⇒ 告警在不在取决于构建形状 ✓ ⇒⇒
/// ⇒⇒ 故用 `allow` 不用 `expect` ✓（`expect` 在另一种目标下会变成"未兑现" ⇒⇒ 构建失败 ✓ ⇒⇒
/// ⇒⇒ 与 `lib.rs` 里那两处平台专属模块同一口径 ✓ ⇒⇒）
#[allow(
    dead_code,
    reason = "外框模式随平台而不同：每种目标下只有一种会被构造，其余两种在那种目标下是死的"
)]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ChromeMode {
    /// **自绘** ✓：没有系统边框与标题栏 ⇒ 页面自己画 ✓。
    Custom,
    /// **覆盖** ✓：系统标题栏压在内容上 ⇒ 系统按钮还在 ⇒ 页面给它留位 ✓。
    Overlay,
    /// **原生** ✓：系统画的边框与标题栏原样留着 ✓。
    Native,
}

impl ChromeMode {
    /// **这个名字就是页面看到的那一个** ✓ ⇒ ⇒ 页面那侧是封闭词表 ✓ ⇒ ⇒
    /// ⇒ ⇒ 两边对同一个词 ⇒⇒ 不会出现"原生说自绘、页面按原生画" ✓ ⇒ ⇒
    pub fn name(self) -> &'static str {
        match self {
            ChromeMode::Custom => "custom",
            ChromeMode::Overlay => "overlay",
            ChromeMode::Native => "native",
        }
    }
}

/// **这一台机器的外框该长什么样** ✓ ⇒ ⇒ 一个函数两处用 ✓ ⇒ ⇒
/// ⇒ ⇒ 改窗口的那个答案与报给页面的那个答案是同一个 ✓ ⇒ ⇒
/// ⇒ ⇒ 不会出现"窗口已经是自绘的、页面却按原生画"的错位 ✓ ⇒ ⇒
/// （`INV-CHROME-1` ✓ ⇒ ⇒ 《自绘窗口外框》§3.1 ✓）
pub fn mode() -> ChromeMode {
    // **Windows 是发布目标** ✓ ⇒ ⇒ 去掉系统标题栏 ⇒ 顶栏自己就是标题栏 ✓。
    #[cfg(target_os = "windows")]
    {
        ChromeMode::Custom
    }
    // **macOS 保留系统红绿灯** ✓ ⇒ ⇒ 标题栏压在内容上 ⇒ 顶栏左侧给它留位 ✓ ⇒ ⇒
    // ⇒ ⇒ 红绿灯是 macOS 的惯用 affordance ⇒⇒ 换掉它反而是倒退 ✓ ⇒ ⇒
    #[cfg(target_os = "macos")]
    {
        ChromeMode::Overlay
    }
    // **Linux 留原生外框** ✓ ⇒ ⇒ GTK 下无边框窗口八个方向都不能边缘缩放 ✓ ⇒ ⇒
    // ⇒ ⇒ 那个代价比"外框不一致"更大 ⇒ ⇒（tauri#16266 ✓）
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        ChromeMode::Native
    }
}

/// **把外框改成这一台机器该有的样子** ✓ ⇒ ⇒ 页面侧不需要知道任何平台细节 ✓ ⇒ ⇒
/// （`INV-CHROME-1` ✓ ⇒ ⇒ 《自绘窗口外框》§3.2 ✓）
///
/// **失败不阻断启动** ✓ ⇒ ⇒ 外框不对也照常能干活 ⇒ ⇒ 失败由调用方记日志 ✓ ⇒ ⇒
pub fn apply(window: &tauri::WebviewWindow) -> Result<(), tauri::Error> {
    match mode() {
        ChromeMode::Custom => {
            // **去掉系统画的边框与标题栏** ✓ ⇒ ⇒ 顶栏自己就是标题栏 ✓ ⇒ ⇒
            window.set_decorations(false)?;
            // **无边框窗口在 Win11 会留一条 1px 白边** ✓ ⇒ ⇒ 那是原生阴影的副产品 ✓ ⇒ ⇒
            // ⇒ ⇒ 留着它就是"外框又不一致了" ⇒⇒ 关掉 ⇒⇒ 窗口边缘与应用一个颜色 ✓ ⇒ ⇒
            window.set_shadow(false)?;
        }
        ChromeMode::Overlay => {
            // **标题栏压在内容上** ✓ ⇒ ⇒ 红绿灯还在原处 ⇒⇒ 顶栏左侧给它留位 ✓ ⇒ ⇒
            window.set_title_bar_style(tauri::TitleBarStyle::Overlay)?;
            // **标题文字会画在内容上** ✓ ⇒ ⇒ 那行字不要 ⇒⇒ 应用自己的顶栏已经说了自己是谁 ✓ ⇒ ⇒
            window.set_title("")?;
        }
        ChromeMode::Native => {}
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **模式与平台对得上** ✓ ⇒⇒ 页面按这个模式画 ⇒⇒ 窗口得是那个样子 ✓ ⇒⇒
    #[test]
    fn mode_matches_the_target_platform() {
        if cfg!(target_os = "windows") {
            assert_eq!(mode(), ChromeMode::Custom);
        } else if cfg!(target_os = "macos") {
            assert_eq!(mode(), ChromeMode::Overlay);
        } else {
            assert_eq!(mode(), ChromeMode::Native);
        }
    }

    /// **页面看到的那三个词就是那三个词** ✓ ⇒⇒ 两边对得上 ✓ ⇒⇒
    #[test]
    fn names_are_the_words_the_page_knows() {
        assert_eq!(ChromeMode::Custom.name(), "custom");
        assert_eq!(ChromeMode::Overlay.name(), "overlay");
        assert_eq!(ChromeMode::Native.name(), "native");
    }
}
