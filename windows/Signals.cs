using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace SaysWho
{
    // This file is independent of Windows. The same classifier runs in the portable tests.
    public static class Labels
    {
        private const string Model =
            @"(?<model>(?:(?:GPT|ChatGPT)[ -]?\d{1,2}(?:\.\d{1,2})?o?(?:[ -](?:Astra|Sol|Terra|Luna|Pro|mini|Thinking|Instant|Codex))?|\d{1,2}(?:\.\d{1,2})?[ -](?:Astra|Sol|Terra|Luna|Pro)|o[1-9]\d?(?:-mini)?|Auto|Default|自动|自動|默认|預設))";
        private const string Effort =
            @"(?:[\s·,，:：/()（）\[\]\-]+(?:extra high|medium|high|xhigh|low|instant|light|normal|standard|extended|fast|ultrafast|thinking|ultra|max|pro|极高|超高|极致|最高|高|中|低|轻度|标准|即时|思考|快速|進階|標準|即時|加強|加长|默认|自动)){0,3}[\s)）\]⌄▽▼▾]*";
        private static Regex Rule(string value) => new Regex(value, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,TimeSpan.FromMilliseconds(35));
        private static readonly Regex Picker = Rule(
            @"^(?:(?:select model|choose model|switch model|model selector|model picker|current model|model|选择模型|切换模型|模型选择器|当前模型|模型|選擇模型|模型選擇器|目前模型)[,，:： ]*(?:(?:current model is|current model|currently selected|当前模型为|当前模型是|当前模型|目前模型為)[,，:： ]*)?)?" + Model + Effort + "$");
        private static readonly Regex Used = Rule(
            @"^(?:used|answered with|responded with|model used|已使用|使用了|本次使用|回答模型|回复模型|已使用模型|回覆模型)[,，:： ]*" + Model + @"[ 。.]?$");
        private static readonly Regex Stop = Rule(@"^(?:stop (?:generating|response|streaming|generation|reply|turn|task)|stop|停止生成|停止回复|停止回答|停止响应|停止流式传输|停止回覆|停止回應|停止|中止生成)(?:\s*\(esc\))?$");
        private static readonly Regex Prefix = Rule(@"^(?:gpt|chatgpt)[ -]?");
        private static readonly Regex Version = Rule(@"^(\d{1,2}(?:\.\d{1,2})?o?)");
        private static readonly Regex Marker = Rule(@"^(?:select model|choose model|switch model|model picker|model selector|current model|model[:： ]|选择模型|切换模型|模型选择器|当前模型|選擇模型|模型選擇器|目前模型|模型[:： ])");
        private static readonly Regex Gap = Rule(@"\s+");
        public static string Tidy(string s)
        {
            if (String.IsNullOrEmpty(s) || s.Length > 112) return "";
            return Gap.Replace(s.Replace('‑','-').Replace('–','-').Replace('−','-').Replace('‐','-')," ").Trim();
        }
        private static string Read(Regex regex, string name)
        {
            var m = regex.Match(Tidy(name));
            if (!m.Success) return "";
            var captured = m.Groups["model"].Value.ToLowerInvariant();
            if (new[]{"自动","自動","默认","預設","auto","default"}.Contains(captured)) return "Auto";
            var v = Prefix.Replace(captured,"");
            v = Version.Replace(v, "GPT-$1");
            foreach (var key in new[]{"astra","sol","terra","luna","pro","thinking","instant","codex","mini"})
            {
                if (!v.EndsWith(key,StringComparison.Ordinal)) continue;
                v = v.Substring(0,v.Length-key.Length).TrimEnd(' ','-')+" "+(key == "mini" ? key : Char.ToUpperInvariant(key[0])+key.Substring(1));
                break;
            }
            return v;
        }
        public static string Selection(string name) => Read(Picker,name);
        public static string Reply(string name) => Read(Used,name);
        public static bool IsStop(string name) => Stop.IsMatch(Tidy(name));
        public static bool Marked(string name) => Marker.IsMatch(Tidy(name));
    }

    // Only whitelisted, normalized model labels and short-lived control IDs cross the
    // UI Automation boundary. Never retain the original accessible name or the window title.
    public sealed class Sample
    {
        public long Window;
        public string App = "ChatGPT", Selected = "", Used = "", BadgeId = "";
        public bool Generating, Ambiguous, Failed;
        public int BadgeCount;
        public static Sample Missing(bool failed = false) => new Sample{Failed=failed};
    }

    public sealed class CandidateList
    {
        private readonly Dictionary<string,int> choices = new Dictionary<string,int>();
        private readonly Sample sample;
        private double lowest = -1;
        public CandidateList(Sample state) { sample=state; }
        public void Consider(string name, bool expandable, bool pickerId, double verticalPosition, string controlId)
        {
            if (Labels.IsStop(name)) { sample.Generating = true; return; }
            var used = Labels.Reply(name);
            if (used != "")
            {
                sample.BadgeCount++;
                if (verticalPosition >= lowest)
                {
                    lowest = verticalPosition;
                    sample.Used = used;
                    sample.BadgeId = controlId;
                }
                return;
            }
            var label = Labels.Selection(name);
            if (label.Length == 0) return;
            bool edge = verticalPosition < .22 || verticalPosition > .68;
            int score = pickerId ? 5 : Labels.Marked(name) ? 4 : expandable && edge ? 3 : expandable ? 2 : edge && label != "Auto" ? 1 : 0;
            if (score > 0 && (!choices.TryGetValue(label,out var old) || old < score))
                choices[label] = score;
        }
        public Sample Finish()
        {
            if (choices.Count > 0)
            {
                int best = choices.Values.Max();
                var top = choices.Where(x=>x.Value == best).ToArray();
                sample.Ambiguous = top.Length > 1;
                if (!sample.Ambiguous) sample.Selected = top[0].Key;
            }
            return sample;
        }
    }

    public enum Observation { Waiting, Unreadable, Ambiguous, Hidden, Selected, Changed, Busy, Missing, NewBadge, BadgeDiff, Auto }
    public sealed class Report
    {
        public Observation State;
        public string App="", Picker="", Previous="", Used="";
        public bool Warn => State == Observation.BadgeDiff || State == Observation.Changed;
        public bool FromTurn => State == Observation.Missing || State == Observation.NewBadge || State == Observation.BadgeDiff || State == Observation.Auto;
        public DateTime At;
    }

    // A picker and an old visible label are NOT evidence about the same turn. Only
    // compare if we observed a complete idle -> generating -> idle cycle and the
    // newest reply control is demonstrably new. Even then this is a UI observation.
    public sealed class Tracker
    {
        private Sample last, start;
        private DateTime? stopped;
        private string pendingChoice = "";
        private Report held;
        private bool invalid;
        public void Reset() { last = start = null; stopped = null; held = null; pendingChoice = ""; invalid = false; }
        public Report Update(Sample s, DateTime now)
        {
            var r = new Report{At=now, App=s.App, Picker=s.Selected, Used=s.Used};
            if (s.Window == 0 || s.Failed)
            {
                Reset();
                r.State = s.Failed ? Observation.Unreadable : Observation.Waiting;
                return r;
            }
            if (last == null || s.Window != last.Window) Reset();
            if (s.Ambiguous || String.IsNullOrEmpty(s.Selected))
            {
                Reset();
                r.State = s.Ambiguous ? Observation.Ambiguous : Observation.Hidden;
                return r;
            }
            if (s.Generating)
            {
                if (last == null || !last.Generating)
                {
                    start = last;
                    stopped = null;
                    invalid = start == null || start.Selected != s.Selected;
                    held = null;
                }
                if (start != null && start.Selected != s.Selected) invalid = true;
                pendingChoice = "";
                last = s;
                r.State = Observation.Busy;
                return r;
            }
            if (last != null && last.Generating) stopped = now;
            if (stopped.HasValue)
            {
                bool comparable = start != null && !invalid && start.Selected == s.Selected;
                bool newControl = comparable && s.Used.Length > 0 && s.BadgeId.Length > 0 &&
                    s.BadgeId != start.BadgeId && (start.BadgeCount == 0 || s.BadgeCount > start.BadgeCount);
                last = s;
                if (!newControl && comparable && (now-stopped.Value).TotalSeconds < 3)
                {
                    r.State = Observation.Busy;
                    return r;
                }
                r.State = !newControl ? Observation.Missing :
                    (s.Selected == "Auto" || s.Used == "Auto") ? Observation.Auto :
                    s.Selected == s.Used ? Observation.NewBadge : Observation.BadgeDiff;
                stopped = null;
                start = null;
                held = r;
                return r;
            }
            if (last != null && last.Selected != s.Selected)
            {
                if (pendingChoice != s.Selected)
                {
                    pendingChoice = s.Selected;
                    r.State = Observation.Selected;
                    return r;
                }
                r.Previous = last.Selected;
                r.State = Observation.Changed;
                held = r;
            }
            else if (held != null && held.Picker == s.Selected && last != null &&
                last.BadgeId == s.BadgeId && last.Used == s.Used && (now-held.At).TotalSeconds < 25)
            {
                pendingChoice = "";
                last = s;
                return held;
            }
            else { r.State = Observation.Selected; held = null; }
            last = s;
            pendingChoice = "";
            return r;
        }
    }
}
