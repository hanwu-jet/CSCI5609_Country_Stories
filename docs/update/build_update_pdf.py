#!/usr/bin/env python3
"""Rebuild the six-page team update. Requires reportlab; no network calls.
The default repository/site URLs are release targets; verify publication before sharing.
"""
from pathlib import Path
import argparse, json, math
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, Color
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase.pdfmetrics import stringWidth, registerFont, registerFontFamily
from reportlab.pdfbase.ttfonts import TTFont

ROOT=Path(__file__).resolve().parent
p=argparse.ArgumentParser()
p.add_argument('--output',type=Path,default=ROOT/'CSCI5609_Country_Stories.pdf')
p.add_argument('--repo',default='https://github.com/hanwu-jet/CSCI5609_Country_Stories')
p.add_argument('--site',default='https://hanwu-jet.github.io/CSCI5609_Country_Stories/journey')
a=p.parse_args()
# Embed standard installed fonts to keep text independent of a viewer's fontconfig.
fontdir=Path('/System/Library/Fonts/Supplemental')
if fontdir.exists():
    for family, filename in [('Helvetica','Arial.ttf'),('Helvetica-Bold','Arial Bold.ttf'),('Times-Roman','Georgia.ttf'),('Times-Italic','Georgia Italic.ttf')]:
        registerFont(TTFont(family,str(fontdir/filename)))
    registerFontFamily('Helvetica',normal='Helvetica',bold='Helvetica-Bold',italic='Helvetica',boldItalic='Helvetica-Bold')
W,H=960,540
BG='#F7FAFC'; PALE='#EDF6F8'; INK='#203F4D'; TEAL='#337D80'; MUTED='#607D89'; LINE='#DCE9ED'; WHITE='#FFFFFF'
C=canvas.Canvas(str(a.output),pagesize=(W,H),pageCompression=1)
C.setTitle('Country Stories - CSCI 5609 Interface Update')
C.setAuthor('Han Wu; project team: Han Wu, Muhammad Shakil, Shuyu Gan, William Walker')
C.setSubject('Progressive disclosure, country identity, animated transitions, and trajectory comparison')

def rect(x,y,w,h,color,rad=0,stroke=None):
    C.setFillColor(HexColor(color)); C.setStrokeColor(HexColor(stroke or color))
    if rad:C.roundRect(x,H-y-h,w,h,rad,fill=1,stroke=bool(stroke))
    else:C.rect(x,H-y-h,w,h,fill=1,stroke=bool(stroke))
def line(x1,y1,x2,y2,color=LINE,width=1):
    C.setStrokeColor(HexColor(color)); C.setLineWidth(width); C.line(x1,H-y1,x2,H-y2)
def text(s,x,y,size=16,color=INK,font='Helvetica',width=870,leading=None):
    style=ParagraphStyle('p',fontName=font,fontSize=size,leading=leading or size*1.3,textColor=HexColor(color),spaceAfter=0)
    para=Paragraph(s,style); aw,ah=para.wrap(width,H)
    para.drawOn(C,x,H-y-ah)
    return ah

def image(name,x,y,w,h):
    path=ROOT/'assets'/name
    im=ImageReader(str(path)); iw,ih=im.getSize(); scale=min(w/iw,h/ih)
    ww,hh=iw*scale,ih*scale
    C.drawImage(im,x+(w-ww)/2,H-y-(h+hh)/2,width=ww,height=hh,mask='auto')
def pill(s,x,y,w,url=None,dark=False):
    rect(x,y,w,36,INK if dark else '#E2F0F1',18)
    text(s,x+15,y+10,12,WHITE if dark else TEAL,'Helvetica-Bold',w-30)
    if url:C.linkURL(url,(x,H-y-36,x+w,H-y),relative=0,thickness=0)
def link(s,url,x,y,size=14,width=870):
    hh=text(s,x,y,size,TEAL,width=width)
    C.linkURL(url,(x,H-y-hh,x+width,H-y),relative=0,thickness=0)

def base(page,section,title=None,sub=None):
    rect(0,0,W,H,BG)
    text('CSCI 5609  /  COUNTRY STORIES',44,23,9,MUTED,'Helvetica-Bold')
    text(section.upper(),700,23,9,MUTED,'Helvetica-Bold',216)
    line(44,48,916,48)
    if title:text(title,44,67,34,INK,'Times-Roman',872,37)
    if sub:text(sub,45,111,14,MUTED,width=870)
    line(44,501,916,501)
    text('INTERFACE UPDATE  /  DEC 1, 2026',44,513,8,MUTED,'Helvetica-Bold')
    text(f'{page} / 6',880,513,8,MUTED,width=36)

def end():C.showPage()

# 1
base(1,'Overview')
text('From a country<br/>to its story.',44,84,49,INK,'Times-Roman',390,51)
text('More money.<br/>More happiness?',46,214,24,TEAL,'Times-Italic',340,29)
text('A playful entry into the same<br/>GDP and life-evaluation question.',46,292,17,MUTED,width=340)
image('06-marble-detail.jpg',410,95,506,330)
pill('Explore the website',46,369,174,a.site,True)
pill('View the repository',232,369,174,a.repo)
text('167 countries  |  Country stories, comparisons, and shared patterns',46,442,12,MUTED,width=870)
end()

# 2
base(2,'Responding to feedback','Show one meaningful step at a time.','The entry becomes simpler while the analytical tools stay available.')
feedback=[
('A crowded first view','Start with one jar.','Country details appear after a selection. Progressive disclosure lowers the initial visual load.'),
('Updates scattered down the page','Keep the context close.','Sticky country navigation connects the chapters. The full Explorer retains linked views in its compact workspace.'),
('One trajectory at a time','Make comparisons visible.','Compare countries directly, then inspect four groups of similar trajectories and the variation within them.')]
for i,(problem,solution,body) in enumerate(feedback):
    x=44+i*298
    rect(x,161,276,230,WHITE,12,LINE)
    text(problem,x+20,181,12,MUTED,'Helvetica-Bold',236)
    text(solution,x+20,219,25,INK,'Times-Roman',236,28)
    text(body,x+20,289,14,MUTED,width=236,leading=19)
steps=['Choose a country','Meet its values','Follow its history','Compare and find patterns']
for i,s in enumerate(steps):
    x=44+i*224
    rect(x,421,200,40,PALE,8)
    text(s,x+12,434,12,TEAL,'Helvetica-Bold',180)
    if i<3:line(x+204,441,x+220,441,TEAL,1.5)
end()

# 3
base(3,'Country identity','Meet a country before the chart.','Etched flag patterns make the marbles distinct without introducing national flag colors.')
image('06-marble-detail.jpg',28,147,545,310)
items=[('SIZE IN THE JAR','Log-scaled GDP per capita','Purchasing-power-adjusted GDP. Twice the area does not mean twice the income.'),('SURFACE COLOR','Life evaluation','The existing low-to-high happiness palette fills the sphere. Flag patterns vary lightness.'),('IDENTITY AND PLAY','A recognizable object','Hover reveals the name and values. Gentle nudges and stirring invite exploration.')]
for i,(k,h,b) in enumerate(items):
    y=153+i*106
    text(k,610,y,9,TEAL,'Helvetica-Bold',306)
    text(h,610,y+18,21,INK,'Times-Roman',306)
    text(b,610,y+48,12.5,MUTED,width=300,leading=17)
text('Missing happiness is gray; missing GDP has a dashed outline. Position and motion inside the jar encode no data.',45,472,11,MUTED,width=872)
end()

# 4
base(4,'Object continuity','Keep the same country in view.','Jar selection, analytical position, and time progression become one continuous action.')
for i,s in enumerate(['Pick a marble','Land on its scatterplot value','Follow its happiness curve']):
    x=44+i*298
    pill(s,x,153,276,dark=i==0)
    if i<2:line(x+280,171,x+293,171,TEAL,1.4)
rect(44,211,424,232,WHITE,12,LINE);rect(492,211,424,232,WHITE,12,LINE)
image('03-scatter.jpg',50,217,412,220)
image('04-time-trajectory.jpg',498,217,412,220)
text('The same marker preserves identity across views. Markers have a fixed size in charts. Playback follows observed segments; missing windows stay gaps.',45,457,12.5,MUTED,width=870,leading=17)
end()

# 5 - direct vector reproduction of the model's small multiples
base(5,'Comparisons and patterns','Compare whole paths, then inspect the differences.','Four exploratory groups summarize trajectories; every small multiple uses the same scales.')
model=json.loads((ROOT/'assets'/'trajectory-model.json').read_text())
pts=[p for t in model['trajectories'] if t['complete'] for p in t['points'] if p]
xlo=math.floor(min(-20,min(p['gdpChange'] for p in pts))/20)*20
xhi=math.ceil(max(20,max(p['gdpChange'] for p in pts))/20)*20
ylo=math.floor(min(-.5,min(p['happinessChange'] for p in pts))*2)/2
yhi=math.ceil(max(.5,max(p['happinessChange'] for p in pts))*2)/2
for i,g in enumerate(model['clusters']):
    x=44+i*224
    rect(x,155,200,233,WHITE,10,LINE)
    text(g['label'],x+13,169,13,INK,'Helvetica-Bold',174,17)
    px=x+29; py=228; pw=157; ph=111
    sx=lambda v:px+(v-xlo)/(xhi-xlo)*pw
    sy=lambda v:py+ph-(v-ylo)/(yhi-ylo)*ph
    for v in [ylo,0,yhi]:
        line(px,sy(v),px+pw,sy(v),LINE,.7)
        text(f'{v:g}',x+3,sy(v)-4,7,MUTED,width=22)
    line(sx(0),py,sx(0),py+ph,LINE,.7)
    def path(points,color,width,alpha):
        C.saveState();C.setStrokeColor(HexColor(color));C.setStrokeAlpha(alpha);C.setLineWidth(width)
        path=C.beginPath(); first=True
        for point in points:
            if point is None:first=True;continue
            xx=sx(point['gdpChange']); yy=H-sy(point['happinessChange'])
            if first:path.moveTo(xx,yy);first=False
            else:path.lineTo(xx,yy)
        C.drawPath(path,stroke=1);C.restoreState()
    for m in g['members']:path(m['points'],'#568D9D',.6,.23)
    path(g['centroid'],TEAL,2.2,1)
    C.setFillColor(HexColor(TEAL));ep=g['centroid'][-1];C.circle(sx(ep['gdpChange']),H-sy(ep['happinessChange']),2.6,stroke=0,fill=1)
    for v in [xlo,0,xhi]:text(f'{v:g}%',sx(v)-10,345,7,MUTED,width=32)
    text(f"{len(g['members'])} countries",x+13,365,12,TEAL,'Helvetica-Bold',174)
text('Horizontal: GDP change (%)   |   Vertical: happiness change (points)   |   Thin: countries   /   Bold: group path',45,401,10.5,MUTED,width=872)
text(f"<b>{model['groupedCount']} complete country series</b> across {len(model['years'])} survey windows; {model['excludedCount']} incomplete series remain unclassified. No values are imputed.",45,428,12.5,INK,width=872)
text('K-means uses the whole baseline-relative path, with GDP and happiness scaled by pooled variability. Groups support exploration; they do not establish causality. Group medians and middle-half ranges reveal within-group variation.',45,456,11.5,MUTED,width=872,leading=15)
end()

# 6
base(6,'Try the demo','Start with India. Follow the same marble.','Use a desktop browser. Nothing needs to be installed to explore the website.')
steps2=[('01','Choose India','Search for India or pick its marble.'),('02','Follow its story','Watch the marble enter the scatterplot.'),('03','Now rewind the story','Watch it enter the time chart and play.')]
for i,(n,h,b) in enumerate(steps2):
    x=44+i*298
    rect(x,157,276,115,PALE,10)
    text(n,x+17,173,11,TEAL,'Helvetica-Bold')
    text(h,x+17,195,20,INK,'Times-Roman',242)
    text(b,x+17,230,12,MUTED,width=242)
text('Then compare another country, explore a pattern, or open the full Explorer.',45,291,16,INK,width=872)
text('The original maps, factor glyphs, multi-country comparisons, and Draw the Ending remain available.',45,321,12.5,MUTED,width=870)
link(a.site,a.site,45,359,13,870)
link(a.repo,a.repo,45,384,13,870)
text('Built on the team\'s original CSCI5609_Direct_Labels project by Han Wu, Muhammad Shakil, Shuyu Gan, and William Walker. This repository is an independent review version.',45,427,11,MUTED,width=870,leading=15)
link('Original project: github.com/shuyugan/CSCI5609_Direct_Labels','https://github.com/shuyugan/CSCI5609_Direct_Labels',45,468,10.5,870)
end()
C.save()
print(a.output)
