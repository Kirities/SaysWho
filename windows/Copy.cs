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
                case Observation.Changed: return T("Selection changed","模型选择已变化");
                case Observation.Busy: return T("Observing a reply","正在观察回复");
                case Observation.Missing: return T("No paired label","未配对到回复标注");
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
                case Observation.Changed: return T("The picker shows a different name. A selection change does not establish a backend change.","选择器显示的名称变了。打开其他对话或手动选择都可能产生变化。");
                case Observation.Busy: return T("Watching for a new model label in the app. Nothing is sent or modified.","等待这次回复出现新的模型标注，全程不会发送或修改内容。");
                case Observation.Missing: return T("No new reply label could be paired. The route is unknown.","没有可配对的新标注，无法确认本轮路由。");
                case Observation.NewBadge: return T("A new reply label matched the picker. This does not verify the underlying model.","新出现的回复标注与选择器相符，仍无法验证后台实际模型。");
                case Observation.BadgeDiff: return T("A new reply label differed from the picker. Check both labels in the app.","检测到新回复标注与选择器不同。请在客户端核对两个标注。");
                case Observation.Auto: return T("Automatic mode was visible. SaysWho will not infer a model change.","检测到自动模式，仅展示界面标注。");
                default: return T("The picker shows your choice. An existing reply label may belong to another turn.","选择器只代表当前选择。已存在的回复标注可能属于其他轮次。");
            }
        }
    }
}
