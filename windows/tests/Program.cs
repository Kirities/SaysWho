using SaysWho;
int count=0;
void Check(bool ok, string name)
{
    if (!ok) throw new Exception("Failed: " + name);
    count++;
}
var cases = new Dictionary<string,string> {
    ["GPT‑6.3 Astra"]="GPT-6.3 Astra", ["GPT-6.3-Astra"]="GPT-6.3 Astra",
    ["选择模型，当前模型为 GPT-6"]="GPT-6", ["Model selector, current model is GPT-6.3 Astra Extra High"]="GPT-6.3 Astra",
    ["6.3 Astra · High"]="GPT-6.3 Astra",["ChatGPT 6.2 Sol"]="GPT-6.2 Sol",["GPT-6 Pro"]="GPT-6 Pro",
    ["GPT-4o mini"]="GPT-4o mini",["自动"]="Auto",["o3-mini"]="o3 mini",["6 Pro"]="GPT-6 Pro",
    ["GPT-6.3 Astra (Max)"]="GPT-6.3 Astra",["Auto"]="Auto",["GPT-6.3 Astra 高"]="GPT-6.3 Astra",
    ["GPT-6.3 Astra\nMedium"]="GPT-6.3 Astra",["选择模型：GPT-6.3 Astra"]="GPT-6.3 Astra",
    ["Model switcher, current model: GPT-6.3 Astra"]="GPT-6.3 Astra",
    ["CURRENT MODEL IS GPT-6.3 Astra · Work"]="GPT-6.3 Astra",
    ["Currently selected model: gpt-6-3-astra-wm"]="GPT-6.3 Astra",
    ["Select a model. Selected model: GPT–6.3 Astra (High reasoning effort)"]="GPT-6.3 Astra",
    ["切換模型，目前使用的模型為 GPT－6.3\u202FAstra"]="GPT-6.3 Astra",
    ["当前所选模型是 GPT-6 · 高"]="GPT-6", ["o3-pro"]="o3 Pro", ["GPT-4.1 nano"]="GPT-4.1 nano"
};
foreach (var p in cases) Check(Labels.Selection(p.Key) == p.Value,p.Key+" -> "+Labels.Selection(p.Key));
foreach(var str in new[]{"Discuss GPT-6.3 Astra","How to use GPT-6","GPT-6 said hello","Used GPT-6.3 Astra","6.3","Model","Astra","GPT-6 Pro vs Sol","Models: GPT-6",new string('A',400)}) Check(Labels.Selection(str)=="",str);
Check(Labels.Reply("Used GPT‑6")=="GPT-6","reply");
Check(Labels.Reply("已使用 GPT-6.3 Astra")=="GPT-6.3 Astra","reply cn");
Check(Labels.Reply("用户提到 已使用 GPT-6")=="","embedded text ignored");
Check(Labels.IsStop("Stop generating") && Labels.IsStop("停止生成") && !Labels.IsStop("Stop subscriptions"),"stop");
foreach (var str in new[]{"Used model: GPT-6","Answered by GPT‑6","Response by GPT-6","已使用模型 GPT-6","使用 GPT-6 回复","本輪使用 GPT-6 回覆"})
    Check(Labels.Reply(str)=="GPT-6",str);
foreach (var str in new[]{"Used model: GPT-6 yesterday","使用 GPT-6 回复这个问题","It was answered by GPT-6","Answered by GPT-6 or GPT-5","当前模型 GPT-6"})
    Check(Labels.Reply(str)=="","refuse "+str);
foreach (var str in new[]{"Stop generating response (Esc)","停止生成回复（Esc）","Stop streaming response","停止生成回覆"})
    Check(Labels.IsStop(str),str);
foreach (var aid in new[]{"model-switcher-button","model_picker","modelPicker","composer-model-selector","modelSwitcherButton"})
    Check(Labels.IsPicker(aid) && Labels.Selection(Labels.ControlName("",aid,"Current model is GPT-6"))=="GPT-6","selector ID "+aid);
Check(Labels.Selection(Labels.ControlName("Choose model","","GPT-6"))=="GPT-6","generic selector with help");
Check(Labels.Selection(Labels.ControlName("GPT-6","model-picker","GPT-6.3 Astra"))=="GPT-6","caption wins");
Check(Labels.Selection(Labels.ControlName("Open a file","","GPT-6"))=="","ignore unrelated help");
Check(Labels.Selection(Labels.ControlName("","model-picker","Used GPT-6"))=="","ignore reply in help");
Check(Labels.IsStop(Labels.ControlName("","stop-button","")) && !Labels.IsStop(Labels.ControlName("Stop plan","stop-button","")),"unnamed stop button");
Check(Sample.Missing().IntervalMs > new Sample{Window=9}.IntervalMs && new Sample{Window=9}.IntervalMs > new Sample{Window=9,Foreground=true}.IntervalMs && new Sample{Window=9,Generating=true}.IntervalMs < 800,"adaptive scheduling");
var list = new CandidateList(new Sample());
list.Consider("GPT-6",false,false,0.9,"1");
list.Consider("6.3 Astra",true,false,0.85,"2");
list.Consider("Used GPT-6.2 Sol",false,false,.2,"3");
list.Consider("Used GPT-6",false,false,.7,"4");
var sample=list.Finish();
Check(sample.Selected=="GPT-6.3 Astra" && sample.Used=="GPT-6" && sample.BadgeCount==2 && sample.BadgeId=="4","selector and latest badge");
list.Consider("GPT-6",true,false,.86,"5");
Check(list.Finish().Ambiguous,"multiple selectors");
var app = new Tracker();
var now = DateTime.UtcNow;
const string a="GPT-6.3 Astra",b="GPT-6";
Report Send(string value = a, bool busy = false, string used="", string tag="", int size=0, int win=9, int seconds=1)
{
    now=now.AddSeconds(seconds);
    return app.Update(new Sample{Window=win,Selected=value,Generating=busy,Used=used,BadgeId=tag,BadgeCount=size}, now);
}
Check(!Send(a,false,b,"old",1).Warn,"no old mismatch");
Check(!Send(a,true,b,"old",1).Warn,"wait");
Check(!Send(a,false,b,"old",1).Warn,"same old");
Check(Send(a,false,b,"old",1,seconds:4).State==Observation.Missing,"expired without new badge");
Send(a,true,b,"old",1);
Check(Send(a,false,b,"new",2).State==Observation.BadgeDiff,"fresh marker");
Check(Send(a,false,b,"new",2,seconds:27).State==Observation.Selected,"expire marker");
Send(a,true,b,"new",2);
Check(Send(a,false,a,"fresh",3).State==Observation.NewBadge,"same marker");
Check(!Send(b).Warn,"avoid flicker");
Check(Send(b).State==Observation.Changed,"picker changed");
Check(Send(a,win:10).State==Observation.Selected,"new window");
Send(a,true,win:10);
Check(!Send(b,false,a,"stale",1,win:10).Warn,"picker switched inside turn");
app.Reset(); Send(a,true);
Check(!Send(a,false,b,"old",1).Warn,"attached during generation");
Send("Auto",win:11); Send("Auto",true,win:11);
Check(Send("Auto",false,a,"auto",1,win:11).State==Observation.Auto,"auto");
Check(Send("",win:11).State==Observation.Hidden,"no picker");
Check(Send(a,win:0).State==Observation.Waiting,"no window");
Check(!app.Update(Sample.Missing(true),now).Warn,"unreadable");
app.Reset();
Check(Send("",false,b,"v",1).State==Observation.VisibleBadge,"visible badge with hidden picker");
Check(!Send(a,false,b,"v",1).Log,"picker reappears");
Check(!Send(a,false,b,"next",2).Log,"fast badge before confirmation");
var fast=Send(a,false,b,"next",2);
Check(fast.State==Observation.BadgeOnly && !fast.Warn && fast.Log && !fast.FromTurn,"fast reply unpaired");
Check(ReferenceEquals(fast,Send(a,false,b,"next",2)),"one history item");
Check(Send(a,false,b,"next",2,seconds:26).State==Observation.Selected,"unpaired expires");
Send(a,false,b,"old",3);
Check(Send(a,false,b,"next",2).State==Observation.Selected,"transient label ignored");
Send(a,false,b,"new",3);
Check(Send(a,false,b,"new",3,win:10).State==Observation.Selected,"unpaired across windows");
Send(a,false,b,"newer",4,win:10);
Check(Send(a,true,b,"newer",4,win:10).State==Observation.Busy,"stop takes priority");
Check(!app.Update(new Sample{Window=10,Ambiguous=true,Used=b,Selected=a},now).Log,"ambiguous never paired");
Console.WriteLine($"{count} desktop checks passed");
