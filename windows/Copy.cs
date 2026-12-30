using System.Globalization;
namespace SaysWho
{
    internal static class Copy
    {
        public static bool Chinese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
        public static string T(string en,string zh) => Chinese ? zh : en;
        public static string Title(Observation state)
        {
            switch(state)
            {
                case Observation.Waiting: return T("Waiting for ChatGPT","等待 ChatGPT");
                case Observation.Unreadable: return T("Controls unavailable","暂时无法读取");
                case Observation.Ambiguous: return T("Multiple labels","多个模型标签");
                case Observation.Hidden: return T("No picker label","未见选择器标注");
                case Observation.VisibleBadge: return T("Reply label visible","读到回复标注");
                case Observation.BadgeOnly: return T("New label in view","出现新标注");
                case Observation.Changed: return T("Selection changed","模型选择已变化");
                case Observation.Busy: return T("Observing a reply","正在观察回复");
                case Observation.Missing: return T("No new label","未见新标注");
                case Observation.NewBadge: return T("Visible labels match","界面标注一致");
                case Observation.BadgeDiff: return T("Visible labels differ","界面标注不同");
                case Observation.Auto: return T("Automatic selection","自动选择");
                default: return T("Selection visible","已读到所选模型");
            }
        }
        public static string Details(Observation state)
        {
            switch(state)
            {
                case Observation.Waiting: return T("Open ChatGPT and bring a chat window to the front. Monitoring starts automatically.","打开 ChatGPT 并切到对话窗口，SaysWho 会自动开始观察。");
                case Observation.Unreadable: return T("This window may not expose accessible controls. SaysWho will keep trying.","当前窗口可能没有开放辅助功能控件。SaysWho 会自动重试。");
                case Observation.Ambiguous: return T("Several pickers are visible. Close the menu so SaysWho can check again.","发现多个可能的模型选择器。关闭菜单后会自动重试。");
                case Observation.Hidden: return T("Keep the model picker in view. Some clients do not expose a readable label.","请让模型选择器保持可见。部分客户端没有提供可读取的标注。");
                case Observation.VisibleBadge: return T("The app shows a reply label. Bring the picker into view to follow new replies.","已读到界面上的回复标注。让选择器保持可见，即可对照接下来的回复。");
                case Observation.BadgeOnly: return T("This label appeared between checks. The reply it belongs to is unclear.","两次观察之间出现了新标注，尚无法对应到具体回复。");
                case Observation.Changed: return T("The picker changed. This can happen when you open another chat.","选择器显示的名称变了。切换对话也可能产生变化。");
                case Observation.Busy: return T("Waiting for the reply label.","等待这次回复的模型标注。");
                case Observation.Missing: return T("The reply finished without a new label in view.","回复已结束，界面上没有出现新的标注。");
                case Observation.NewBadge: return T("The new reply label matches your selection.","这次回复的标注与所选模型相符。");
                case Observation.BadgeDiff: return T("A new reply label differed from the picker. Check both labels in the app.","检测到新回复标注与选择器不同。请在客户端核对两个标注。");
                case Observation.Auto: return T("Automatic mode was visible. SaysWho will not infer a model change.","检测到自动模式，仅展示界面标注。");
                default: return T("Ready for your next reply.","等待下一条回复。");
            }
        }
    }
}
