using System;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Automation;

namespace SaysWho
{
    // Run on a background MTA thread. No invocation patterns or input simulation.
    internal sealed class Reader
    {
        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr handle);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr handle);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr handle, out uint processId);
        private static readonly string[] Apps = { "ChatGPT", "Codex", "OpenAI.ChatGPT" };
        private IntPtr last;
        private static string AppAt(IntPtr w)
        {
            if (w == IntPtr.Zero || !IsWindowVisible(w) || IsIconic(w)) return null;
            GetWindowThreadProcessId(w, out var pid);
            if (pid == 0) return null;
            try
            {
                using (var p = Process.GetProcessById((int)pid))
                {
                    var name = p.ProcessName;
                    return Apps.Any(a=>String.Equals(name,a,StringComparison.OrdinalIgnoreCase))
                        ? (name.Equals("Codex",StringComparison.OrdinalIgnoreCase) ? "Codex" : "ChatGPT") : null;
                }
            }
            catch { return null; }
        }
        private IntPtr Target()
        {
            var fg = GetForegroundWindow();
            if (AppAt(fg) != null) return last = fg;
            if (AppAt(last) != null) return last;
            IntPtr candidate = IntPtr.Zero;
            bool ambiguous = false;
            foreach (var name in Apps)
            foreach (var p in Process.GetProcessesByName(name))
            using (p)
            {
                try
                {
                    var handle = p.MainWindowHandle;
                    if (AppAt(handle) == null) continue;
                    if (candidate != IntPtr.Zero && handle != candidate) ambiguous = true;
                    candidate = handle;
                }
                catch { }
            }
            return last = ambiguous ? IntPtr.Zero : candidate;
        }

        internal Sample Read()
        {
            try
            {
                var w = Target();
                var app = AppAt(w);
                if (app == null) return Sample.Missing();
                var element = AutomationElement.FromHandle(w);
                var rect = element.Current.BoundingRectangle;
                if (rect.IsEmpty || rect.Width < 150 || rect.Height < 90) return Sample.Missing();
                var candidates = new CandidateList(new Sample{Window=w.ToInt64(),App=app});
                var filter = new AndCondition(
                    new PropertyCondition(AutomationElement.IsOffscreenProperty, false),
                    new PropertyCondition(AutomationElement.IsPasswordProperty, false),
                    new OrCondition(
                        new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Button),
                        new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.SplitButton),
                        new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.ComboBox)));
                var cache = new CacheRequest { TreeScope=TreeScope.Element, AutomationElementMode=AutomationElementMode.None };
                cache.Add(AutomationElement.NameProperty);
                cache.Add(AutomationElement.AutomationIdProperty);
                cache.Add(AutomationElement.BoundingRectangleProperty);
                cache.Add(AutomationElement.IsExpandCollapsePatternAvailableProperty);
                cache.Add(AutomationElement.RuntimeIdProperty);
                using (cache.Activate())
                {
                    var controls = element.FindAll(TreeScope.Descendants,filter);
                    for (int i=0; i<controls.Count && i<1200; i++)
                    {
                        var control = controls[i];
                        var bounds = control.Cached.BoundingRectangle;
                        if (bounds.IsEmpty || !bounds.IntersectsWith(rect) || bounds.Height > 200 || bounds.Width < 5) continue;
                        var aid = control.Cached.AutomationId ?? "";
                        bool selector = aid.IndexOf("model-selector",StringComparison.OrdinalIgnoreCase) >= 0 ||
                            aid.IndexOf("model-switcher",StringComparison.OrdinalIgnoreCase) >= 0 ||
                            aid.IndexOf("model-picker",StringComparison.OrdinalIgnoreCase) >= 0;
                        string tag = "";
                        string name = control.Cached.Name;
                        if (Labels.Reply(name).Length > 0 && control.GetCachedPropertyValue(AutomationElement.RuntimeIdProperty) is int[] rid)
                            tag = String.Join(".",rid.Take(24));
                        bool expanded = true.Equals(control.GetCachedPropertyValue(AutomationElement.IsExpandCollapsePatternAvailableProperty));
                        candidates.Consider(name, expanded, selector, (bounds.Top - rect.Top + bounds.Height/2)/rect.Height, tag);
                    }
                }
                return AppAt(w) == app ? candidates.Finish() : Sample.Missing();
            }
            catch { return Sample.Missing(true); }
        }
    }
}
