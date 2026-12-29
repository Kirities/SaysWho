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
    ["GPT-6.3 Astra\nMedium"]="GPT-6.3 Astra",["选择模型：GPT-6.3 Astra"]="GPT-6.3 Astra"
};
foreach (var p in cases) Check(Labels.Selection(p.Key) == p.Value,p.Key+" -> "+Labels.Selection(p.Key));
foreach(var str in new[]{"Discuss GPT-6.3 Astra","How to use GPT-6","GPT-6 said hello","Used GPT-6.3 Astra","6.3","Model","Astra","GPT-6 Pro vs Sol","Models: GPT-6",new string('A',400)}) Check(Labels.Selection(str)=="",str);
Check(Labels.Reply("Used GPT‑6")=="GPT-6","reply");
Check(Labels.Reply("已使用 GPT-6.3 Astra")=="GPT-6.3 Astra","reply cn");
Check(Labels.Reply("用户提到 已使用 GPT-6")=="","embedded text ignored");
Check(Labels.IsStop("Stop generating") && Labels.IsStop("停止生成") && !Labels.IsStop("Stop subscriptions"),"stop");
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
Console.WriteLine($"{count} desktop checks passed");
