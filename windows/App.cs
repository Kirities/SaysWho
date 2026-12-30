using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Threading;
using Microsoft.Win32;
using Forms = System.Windows.Forms;
using static SaysWho.Copy;

namespace SaysWho
{
    internal static class Entry
    {
        [STAThread]
        public static int Main(string[] args)
        {
            if (args.Length == 1 && args[0] == "--self-test")
            {
                var view = new MonitorWindow(true);
                return view.TestView() ? 0 : 1;
            }
            using (var single = new Mutex(true, @"Local\SaysWho.ModelMonitor.0.2", out var first))
            {
                if (!first) return 0;
                var app = new Application {ShutdownMode=ShutdownMode.OnMainWindowClose};
                return app.Run(new MonitorWindow(false));
            }
        }
    }

    internal sealed class MonitorWindow : Window
    {
        private readonly Reader reader = new Reader();
        private readonly Tracker tracker = new Tracker();
        private readonly List<Report> history = new List<Report>();
        private readonly DispatcherTimer timer = new DispatcherTimer { Interval=TimeSpan.FromMilliseconds(1250) };
        private readonly Forms.NotifyIcon tray;
        private readonly System.Drawing.Icon glyph;
        private readonly string labFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"SaysWho-Lab.html");
        private Report current = new Report {State=Observation.Waiting,At=DateTime.Now};
        private bool small, historyView, paused, dark, reading, closed, timedOut, dragging;
        private DateTime started;
        private int epoch;
        private Point dragStart;
        private string signature="";

        internal MonitorWindow(bool test)
        {
            Width=386; SizeToContent=SizeToContent.Height; ShowInTaskbar=true;
            WindowStyle=WindowStyle.None; AllowsTransparency=true; ResizeMode=ResizeMode.NoResize;
            UseLayoutRounding=true; SnapsToDevicePixels=true; Topmost=true;
            Title="SaysWho"; Background=Brushes.Transparent; ShowActivated=false;
            FontFamily=new FontFamily("Segoe UI Variable Text, Segoe UI, Microsoft YaHei UI, Arial");
            TextOptions.SetTextFormattingMode(this,TextFormattingMode.Display);
            TextOptions.SetTextRenderingMode(this,TextRenderingMode.ClearType);
            WindowStartupLocation=WindowStartupLocation.Manual;
            var area=SystemParameters.WorkArea;
            Left=Math.Max(area.Left,area.Right-Width-4); Top=area.Top+60;
            try
            {
                var color=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize","AppsUseLightTheme",1);
                dark=color is int value && value == 0;
            } catch {}
            if (!test)
            {
                glyph=System.Drawing.Icon.ExtractAssociatedIcon(System.Reflection.Assembly.GetExecutingAssembly().Location);
                tray=new Forms.NotifyIcon{Text="SaysWho", Icon=glyph,Visible=true};
                tray.MouseClick+=(o,a)=>{ if(a.Button==Forms.MouseButtons.Left) Restore(); };
                RefreshTray();
                Loaded+=(o,e)=>{ timer.Start(); Tick(); };
                timer.Tick+=(o,e)=>Tick();
                Closed+=(o,e)=>{
                    closed=true; timer.Stop(); tray.Visible=false;
                    tray.ContextMenuStrip?.Dispose(); tray.Dispose(); glyph?.Dispose();
                };
                StateChanged+=(o,e)=>{ if(WindowState==WindowState.Minimized) Hide(); };
                KeyDown+=(o,e)=>{
                    if(e.Key==Key.Escape) { if(historyView){historyView=false;Draw(true);} else SetSmall(true); }
                    if(e.Key==Key.F5) Tick();
                };
            }
            SizeChanged+=(o,e)=>KeepVisible();
            Draw();
        }

        // Windows CI can exercise native WPF measurement and localization without
        // looking at another program or requiring a logged-in chat session.
        internal bool TestView()
        {
            foreach (var lang in new[]{true,false})
            foreach (var night in new[]{true,false})
            foreach (Observation state in Enum.GetValues(typeof(Observation)))
            {
                Chinese=lang; dark=night;
                current=new Report{State=state,App="ChatGPT",Picker="GPT-6.3 Astra",Used="GPT-6",At=DateTime.Now};
                foreach (var tiny in new[]{false,true})
                {
                    small=tiny;Draw();
                    var frame=(FrameworkElement)Content;
                    frame.Measure(new Size(Width,Double.PositiveInfinity));
                    if(frame.DesiredSize.Height < 20 || frame.DesiredSize.Height > 560) return false;
                    frame.Arrange(new Rect(0,0,Width,frame.DesiredSize.Height));
                    frame.UpdateLayout();
                }
            }
            return true;
        }

        private void KeepVisible()
        {
            if(!IsLoaded || dragging) return;
            if(!Double.IsNaN(Left) && !Double.IsNaN(Top))
            {
                var corner=PointToScreen(new Point(ActualWidth/2,ActualHeight/2));
                var screen=Forms.Screen.FromPoint(new System.Drawing.Point((int)corner.X,(int)corner.Y)).WorkingArea;
                var a=PointFromScreen(new Point(screen.Left,screen.Top));
                var b=PointFromScreen(new Point(screen.Right,screen.Bottom));
                Left+=Math.Max(a.X,Math.Min(0,b.X-ActualWidth));
                Top+=Math.Max(a.Y,Math.Min(0,b.Y-ActualHeight));
            }
        }
        private void Restore()
        {
            Show();WindowState=WindowState.Normal;SetSmall(false);Activate();
        }
        private void SetSmall(bool flag)
        {
            var right=Left+Width;
            small=flag;historyView=false;Width=small?268:386;
            Left=right-Width;Draw(true);KeepVisible();
        }
        private void SwitchPaused()
        {
            epoch++;paused=!paused;tracker.Reset();signature="";current=new Report{State=Observation.Waiting,At=DateTime.Now};
            timer.Stop();
            RefreshTray(); Draw(true);
            if(!paused){timer.Start();Tick();}
        }
        private void OpenLab()
        {
            try
            {
                if(!File.Exists(labFile)) throw new FileNotFoundException();
                Process.Start(new ProcessStartInfo(labFile){UseShellExecute=true});
            }
            catch { MessageBox.Show(this,T("Open SaysWho-Lab.html from the extracted folder.","请从完整解压后的文件夹打开 SaysWho-Lab.html。"),"SaysWho"); }
        }
        private void RefreshTray()
        {
            if(tray==null)return;
            var menu=new Forms.ContextMenuStrip();
            menu.Items.Add(T("Show SaysWho","显示 SaysWho"),null,(o,e)=>Restore());
            menu.Items.Add(paused?T("Resume","继续观察"):T("Pause","暂停观察"),null,(o,e)=>SwitchPaused());
            menu.Items.Add(Topmost?T("Unpin","取消置顶"):T("Keep on top","保持置顶"),null,(o,e)=>{Topmost=!Topmost;RefreshTray();});
            menu.Items.Add(dark?T("Light mode","浅色模式"):T("Dark mode","深色模式"),null,(o,e)=>{dark=!dark;RefreshTray();Draw();});
            menu.Items.Add(Chinese?"English":"简体中文",null,(o,e)=>{Chinese=!Chinese;RefreshTray();Draw();});
            menu.Items.Add(T("Behavior test","行为自测"),null,(o,e)=>OpenLab());
            menu.Items.Add(T("Exit","退出"),null,(o,e)=>Close());
            var prior=tray.ContextMenuStrip;tray.ContextMenuStrip=menu;
            if(prior!=null)Dispatcher.BeginInvoke(new Action(prior.Dispose));
        }

        private async void Tick()
        {
            if(paused || closed)return;
            if(reading)
            {
                if((DateTime.UtcNow-started).TotalSeconds>8 && !timedOut)
                {timedOut=true;Apply(Sample.Missing(true));}
                return;
            }
            reading=true;started=DateTime.UtcNow;timedOut=false;
            int seen=epoch;
            try
            {
                var s=await Task.Run(()=>reader.Read());
                if(seen==epoch && !paused && !closed && !timedOut)Apply(s);
            }
            catch { if(seen==epoch && !paused && !closed)Apply(Sample.Missing(true)); }
            finally { reading=false; }
        }
        private void Apply(Sample sample)
        {
            var interval=TimeSpan.FromMilliseconds(sample.IntervalMs);
            if(timer.Interval!=interval)timer.Interval=interval;
            var next=tracker.Update(sample,DateTime.Now);
            var key=String.Join("/",next.State,next.App,next.Picker,next.Used,next.Previous);
            if(next==current || (key==signature && !next.Log))return;
            signature=key;current=next;
            if(next.Log)
            {
                history.Insert(0,next);
                if(history.Count>24)history.RemoveAt(24);
                if(next.Warn && tray!=null) tray.ShowBalloonTip(4500,"SaysWho · "+Copy.Title(next.State),
                    next.State==Observation.Changed ? next.Previous+" → "+next.Picker : next.Picker+" → "+next.Used,Forms.ToolTipIcon.Info);
            }
            if(!historyView)Draw();
        }

        private SolidColorBrush B(uint rgb,byte opacity=255) =>
            new SolidColorBrush(Color.FromArgb(opacity,(byte)(rgb>>16),(byte)(rgb>>8),(byte)rgb));
        private SolidColorBrush Ink => dark?B(0xf7f8fc):B(0x161923);
        private SolidColorBrush Dim => dark?B(0xb9bfce):B(0x5f6776);
        private SolidColorBrush Link => dark?B(0x8cc4ff):B(0x0063c7);
        private SolidColorBrush Accent => paused?Dim:current.Warn?(dark?B(0xffb274):B(0xa54400)):
            current.State==Observation.Busy?Link:current.State==Observation.NewBadge?
                (dark?B(0x60e8b1):B(0x007958)):Dim;
        private SolidColorBrush Soft => dark?B(0xffffff,16):B(0x25355c,13);
        private TextBlock Label(string text,double size=13,Brush color=null,bool bold=false)
        {
            return new TextBlock{Text=text,Foreground=color??Ink,FontWeight=bold?FontWeights.SemiBold:FontWeights.Normal,
                FontSize=size,VerticalAlignment=VerticalAlignment.Center,TextWrapping=TextWrapping.Wrap};
        }
        private Border Box(UIElement child,double radius,Brush color,Thickness padding)
        {
            return new Border{Child=child,Background=color,CornerRadius=new CornerRadius(radius),Padding=padding};
        }
        private Button Button(string visible,string hint,Action act,bool round=false)
        {
            var b=new Button {Content=visible,FontSize=round?15:12.5,FontWeight=FontWeights.Medium,ToolTip=hint,
                Padding=round?new Thickness(0):new Thickness(5,3,5,3),Foreground=round?Dim:Link,Background=round?Soft:Brushes.Transparent,
                BorderThickness=new Thickness(0),Height=28,MinWidth=28,Cursor=Cursors.Hand,Margin=new Thickness(2,0,2,0)};
            AutomationProperties.SetName(b,hint);
            var template=new ControlTemplate(typeof(Button));
            var border=new FrameworkElementFactory(typeof(Border));
            border.SetValue(Border.CornerRadiusProperty,new CornerRadius(round?15:8));
            border.SetValue(Border.BackgroundProperty,new TemplateBindingExtension(Control.BackgroundProperty));
            border.SetValue(Border.PaddingProperty,new TemplateBindingExtension(Control.PaddingProperty));
            var body=new FrameworkElementFactory(typeof(ContentPresenter));
            body.SetValue(VerticalAlignmentProperty,VerticalAlignment.Center);
            body.SetValue(HorizontalAlignmentProperty,HorizontalAlignment.Center);
            border.AppendChild(body); template.VisualTree=border; b.Template=template;
            b.MouseEnter+=(o,e)=>b.Background=dark?B(0xffffff,28):B(0x263b71,24);
            b.MouseLeave+=(o,e)=>b.Background=round?Soft:Brushes.Transparent;
            b.Click+=(o,e)=>act();
            return b;
        }
        private static void AddDocked(DockPanel row,UIElement item,Dock side)
        { DockPanel.SetDock(item,side);row.Children.Add(item); }
        private void HandleDrag(FrameworkElement element,bool canExpand)
        {
            element.Cursor=canExpand?Cursors.Hand:Cursors.SizeAll;
            element.MouseLeftButtonDown+=(o,e)=>{
                if(e.Handled || e.OriginalSource is Button)return;
                dragStart=e.GetPosition(this);
                if(e.ClickCount==2){SetSmall(!small);e.Handled=true;return;}
                element.CaptureMouse();
            };
            element.MouseMove+=(o,e)=>{
                if(!element.IsMouseCaptured || e.LeftButton!=MouseButtonState.Pressed)return;
                if((e.GetPosition(this)-dragStart).Length<5)return;
                element.ReleaseMouseCapture();
                try{dragging=true;DragMove();}catch(InvalidOperationException){}finally{dragging=false;}
            };
            element.MouseLeftButtonUp+=(o,e)=>{
                if (!element.IsMouseCaptured) return;
                element.ReleaseMouseCapture(); if(canExpand) SetSmall(false);
            };
        }
        private FrameworkElement Pair(string k,string v,Brush color)
        {
            var row=new DockPanel{Margin=new Thickness(0,4,0,4)};
            AddDocked(row,Label(k,12.5,Dim),Dock.Left);
            var value=Label(String.IsNullOrEmpty(v)?"—":v,14,color,true);
            value.TextAlignment=TextAlignment.Right;row.Children.Add(value);
            return row;
        }
        private FrameworkElement Header()
        {
            var line=new DockPanel{Margin=new Thickness(3,0,1,12),Background=Brushes.Transparent};
            var circles=new GeometryGroup{FillRule=FillRule.EvenOdd,Transform=new RotateTransform(-42,128,128)};
            circles.Children.Add(new EllipseGeometry(new Point(90,128),60,60));
            circles.Children.Add(new EllipseGeometry(new Point(166,128),60,60));
            circles.Freeze();
            var tile=new Canvas{Width=256,Height=256};
            tile.Children.Add(new System.Windows.Shapes.Path{Data=circles,Fill=Brushes.White});
            var logo=Box(new Viewbox{Child=tile},7,new SolidColorBrush(Color.FromRgb(29,29,31)),new Thickness(0));
            logo.Height=logo.Width=26;logo.Margin=new Thickness(0,0,8,0);AddDocked(line,logo,Dock.Left);
            AddDocked(line,Button("×",T("Exit","退出"),Close,true),Dock.Right);
            AddDocked(line,Button("−",T("Compact view","收成胶囊"),()=>SetSmall(true),true),Dock.Right);
            AddDocked(line,Button(paused?"▷":"Ⅱ",paused?T("Resume","继续观察"):T("Pause","暂停观察"),SwitchPaused,true),Dock.Right);
            var title=Label("SaysWho",17,Ink,true);HandleDrag(title,false);
            line.Children.Add(title);return line;
        }
        private FrameworkElement Card()
        {
            var content=new StackPanel();
            var title=paused?T("Paused","已暂停"):Copy.Title(current.State);
            var status=new DockPanel();
            var dot=Box(null,6,Accent,new Thickness(0));dot.Width=dot.Height=9;dot.Margin=new Thickness(2,0,10,0);
            AddDocked(status,dot,Dock.Left);status.Children.Add(Label(title,17,Ink,true));
            content.Children.Add(status);
            var source=Label((current.App.Length==0?"ChatGPT":current.App)+T("  ·  Visible controls","  ·  界面控件"),11.5,Dim);
            source.Margin=new Thickness(20,3,0,8);content.Children.Add(source);
            content.Children.Add(new Border{Height=1,Background=Soft,Margin=new Thickness(0,3,0,5)});
            if(current.State==Observation.Changed)content.Children.Add(Pair(T("Previously","上次选择"),current.Previous,Dim));
            content.Children.Add(Pair(T("Picker","当前选择"),current.Picker,Ink));
            bool paired=current.State==Observation.BadgeDiff||current.State==Observation.NewBadge||current.State==Observation.Auto;
            content.Children.Add(Pair(paired?T("New reply label","新回复标注"):T("Visible badge","可见标注"),current.Used,paired?Accent:Dim));
            var explanation=Label(paused?T("Use Resume to start again.","点击继续即可重新观察。"):Details(current.State),12.5,Dim);
            explanation.LineHeight=19;explanation.Margin=new Thickness(0,9,0,0);content.Children.Add(explanation);
            var tone=Accent.Color;
            return Box(content,16,new LinearGradientBrush(Color.FromArgb(dark?(byte)30:(byte)21,tone.R,tone.G,tone.B),
                Color.FromArgb(7,tone.R,tone.G,tone.B),36),new Thickness(16,15,16,14));
        }
        private FrameworkElement History()
        {
            var rows=new StackPanel();
            if(history.Count==0)rows.Children.Add(Label(T("No observed turns or changes yet.","还没有观察到回复或选择变化。"),13,Dim));
            foreach(var r in history)
            {
                var line=new StackPanel {Margin=new Thickness(5,5,5,6)};
                line.Children.Add(Label(r.At.ToString("HH:mm:ss")+"   "+Copy.Title(r.State),12,Dim));
                string pair=r.State==Observation.Changed?r.Previous+" → "+r.Picker:r.State==Observation.BadgeOnly?r.Used:r.Picker+"  ·  "+
                    (r.State==Observation.Missing?"—":r.Used);
                line.Children.Add(Label(pair,13,Ink,true));rows.Children.Add(line);
            }
            return new ScrollViewer{Content=rows,MaxHeight=260,VerticalScrollBarVisibility=ScrollBarVisibility.Auto,Margin=new Thickness(4,0,4,4)};
        }
        private FrameworkElement Body()
        {
            var box=new StackPanel();box.Children.Add(Header());
            box.Children.Add(historyView?History():Card());
            if(historyView)
            {
                var caption=Label(T("Across windows · Memory only","本次运行的所有窗口 · 仅在内存保留"),11.5,Dim);
                caption.Margin=new Thickness(6,10,4,0);box.Children.Add(caption);
            }
            box.Children.Add(new Border{Height=1,Background=Soft,Margin=new Thickness(3,11,3,0)});
            var tools=new DockPanel{Margin=new Thickness(0,6,0,0)};
            string recent=historyView?T("Back","返回"):T("Recent","最近记录")+"  "+history.Count;
            AddDocked(tools,Button(recent,recent,()=>{historyView=!historyView;Draw(true);}),Dock.Left);
            var lab=historyView?T("Clear","清空记录"):T("Behavior test","行为自测");
            AddDocked(tools,Button(lab,lab,()=>{if(historyView){history.Clear();Draw();}else OpenLab();}),Dock.Right);
            tools.Children.Add(new Border());box.Children.Add(tools);return box;
        }
        private FrameworkElement Pill()
        {
            var row=new DockPanel{Height=30,Background=Brushes.Transparent};
            var dot=Box(null,6,Accent,new Thickness(0));dot.Width=dot.Height=9;dot.Margin=new Thickness(2,0,10,0);
            AddDocked(row,dot,Dock.Left);
            AddDocked(row,Label("⌄",16,Dim),Dock.Right);
            string label=paused?T("Paused","已暂停"):current.State==Observation.BadgeOnly || current.State==Observation.VisibleBadge?
                T("Label · ","标注 · ")+current.Used:current.State==Observation.Selected?
                T("Picker · ","已选 · ")+current.Picker:Copy.Title(current.State);
            row.Children.Add(Label(label,13,Ink,true));HandleDrag(row,true);
            row.ToolTip=T("Click to expand. Drag to move.","点击展开，拖动可移动。");
            return row;
        }
        private void Draw(bool transition=false)
        {
            var content=Box(small?Pill():Body(),small?25:24,dark?B(0x21232b,250):B(0xfcfdff,250),
                small?new Thickness(14,5,14,5):new Thickness(13,13,13,9));
            content.BorderThickness=new Thickness(1);content.BorderBrush=dark?B(0xffffff,34):B(0x2d4166,25);
            content.Effect=new DropShadowEffect{BlurRadius=16,Direction=270,ShadowDepth=4,Opacity=dark?.34:.16,Color=Color.FromRgb(18,27,44)};
            content.Margin=new Thickness(13,12,13,17);
            Content=content;
            if(!transition || !IsVisible || !SystemParameters.ClientAreaAnimation || RenderCapability.Tier<0x10000)return;
            // Only animate user navigation. Observations never restart an animation.
            var offset=new TranslateTransform();
            content.Child.RenderTransform=offset;
            var duration=new Duration(TimeSpan.FromMilliseconds(165));
            var ease=new CubicEase{EasingMode=EasingMode.EaseOut};
            offset.BeginAnimation(TranslateTransform.YProperty,new DoubleAnimation(4,0,duration){EasingFunction=ease,FillBehavior=FillBehavior.Stop});
            content.Child.BeginAnimation(OpacityProperty,new DoubleAnimation(.65,1,duration){EasingFunction=ease,FillBehavior=FillBehavior.Stop});
        }
    }
}
