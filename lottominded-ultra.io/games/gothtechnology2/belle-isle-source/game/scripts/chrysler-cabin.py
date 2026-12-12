"""Blender 5.2 --background --factory-startup --disable-autoexec
anonymous_chryslerfinalblend.blend --python-exit-code 1 --python scripts/chrysler-cabin.py
Reuses the CC0 300C upholstery and two-piece wheel rim. Units below are game metres.
"""
import bpy, bmesh, math
from pathlib import Path
from mathutils import Matrix, Vector
from collections import defaultdict
from math import sin,cos,pi

dest=Path(__file__).resolve().parents[1]/'src/belle/vehicles/chrysler-cabin.glb'
parts=defaultdict(lambda:[[],[],[],[]])
graph=bpy.context.evaluated_depsgraph_get()
leather='37383a'
piping='15171a'
slate='252529'
soft='191b1e'
black='111216'
wood='623225'
brushed='a4a6a5'
chrome='dbdad5'
hide='47494c'
door='DriverTrim'
body='CabinTrim'
wheel='WheelRim'
def color(hexcode):
    return tuple(((int(hexcode[k:k+2],16)/255+.055)/1.055)**2.4 for k in [0,2,4])+(1.,)
def append(group,points,faces,col,smooth=False):
    p,f,c,s=parts[group]
    start=len(p)
    p.extend(points)
    f.extend(tuple(start+j for j in t) for t in faces)
    c.extend([color(col)]*len(points))
    s.extend([smooth]*len(faces))
def upholstery(name,group,col,offset):
    o=bpy.data.objects[name]
    for m in o.modifiers:
        if m.type=='SUBSURF':m.levels=1
    bpy.context.view_layer.update()
    ev=o.evaluated_get(graph)
    me=ev.to_mesh()
    bm=bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001)
    bmesh.ops.dissolve_degenerate(bm,edges=list(bm.edges),dist=.00001)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.verts.index_update()
    pts=[]
    for v in bm.verts:
        x,y,z=ev.matrix_world@v.co
        p=Vector((-(y-.17)*.16,(z+4.18)*.156,-x*.157))
        if group==wheel:
            p-=Vector((.395,.975,.702))
            p=Matrix.Rotation(-.23,3,'X')@p
        pts.append(p+Vector(offset))
    faces=[tuple(v.index for v in face.verts) for face in bm.faces]
    append(group,pts,faces,col,True)
    bm.free()
    ev.to_mesh_clear()
upholstery('Plane.032',body,leather,(0,-.016,-.425))
upholstery('Circle.010',wheel,slate,(0,0,0))
upholstery('Circle.018',wheel,wood,(0,0,0))

def pad(group,col,x,y,z,w,h,d,r=.0,tilt=0,bank=0,steps=2):
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    bmesh.ops.scale(bm,vec=Vector((w,h,d)),verts=list(bm.verts))
    bm.normal_update()
    if r:bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(r,.48*min(w,h,d)),segments=steps,profile=.5,affect='EDGES')
    bm.verts.index_update()
    R=Matrix.Rotation(tilt,3,'X')@Matrix.Rotation(bank,3,'Z')
    pts=[R@v.co+Vector((x,y,z)) for v in bm.verts]
    append(group,pts,[tuple(v.index for v in t.verts) for t in bm.faces],col)
    bm.free()

def dial(group,col,x,y,z,r,d,n=24):
    pts=[(x+cos(i*2*pi/n)*r,y+sin(i*2*pi/n)*r,z+l*d/2) for l in (-1,1) for i in range(n)]
    faces=[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    faces.extend([tuple(reversed(range(n))),tuple(range(n,2*n))])
    append(group,pts,faces,col)

# Sculpted cockpit, cowl, glove box, wood belt and split centre console.
pad(body,black,0,.356,-.14,1.60,.106,2.33,.04)
for x,width in [(.293,.062),(.448,.113)]:
    pad(body,slate,x,.535,.698,.022,.18,.028,.009,-.24)
    pad(body,brushed,x,.482,.651,width,.094,.018,.008,-.29)
    for j in range(4):pad(body,black,x,.451+j*.02,.628-j*.006,width*.84,.009,.011,.003,-.29)
pad(body,slate,0,.665,.945,1.53,.635,.33,.053)
pad(body,leather,0,.676,.824,1.52,.378,.23,.048)
pad(body,soft,0,.927,.885,1.56,.185,.49,.061,steps=4)
pad(body,wood,0,.850,.656,1.52,.059,.044,.011)
pad(body,brushed,0,.816,.655,1.525,.006,.041,.002)
pad(body,piping,-.469,.699,.704,.429,.193,.044,.017)
pad(body,leather,-.469,.700,.696,.422,.183,.047,.015)
pad(body,slate,-.47,.759,.667,.113,.018,.019,.006)
pad(body,brushed,-.47,.76,.654,.095,.011,.011,.004)
pad(body,black,.39,.936,.659,.417,.16,.103,.031,steps=5)
# Arched instrument binnacle and raised brow taper back to the windshield.
def brow():
    pts=[]
    for z,h in [(.569,.0),(.577,.009),(.636,.016),(.85,.0),(.98,-.046)]:
        for i in range(33):
            a=pi*i/32
            pts.append((.39+.223*cos(a),.906+(.16+h)*sin(a),z))
    quads=[(j,j+33,j+34,j+1) for j in range(132) if j%33!=32]
    append(body,pts,quads,soft,True)
    append(body,pts[66:99],[tuple(range(33))],black)
brow()
pad(body,slate,.39,.856,.545,.094,.088,.256,.032,-.19)
pad(body,black,.39,.901,.438,.264,.023,.026,.011)
for x in (.255,.525):pad(body,slate,x,.901,.434,.056,.029,.035,.012)
pad(body,soft,0,.744,.69,.349,.549,.195,.041)
pad(body,brushed,0,.748,.605,.336,.523,.056,.023)
pad(body,slate,0,.742,.582,.288,.208,.037,.012)
pad(body,black,0,.742,.563,.215,.150,.015,.006)
for s in (-1,1):
    for x in (.104*s,.68*s):
        pad(body,brushed,x,.931,.618 if abs(x)>.2 else .574,.11,.136,.034,.014)
        zz=.593 if abs(x)>.2 else .551
        pad(body,black,x,.931,zz,.10,.122,.024,.009)
        for i in range(8):pad(body,slate,x,.881+.014*i,zz-.014,.092,.005,.010)
        pad(body,chrome,x,.93,zz-.021,.026,.009,.009,.002,steps=1)
    for j in range(4):pad(body,slate,s*.123,.713+.031*j,.558,.022,.022,.014,.005,steps=1)
    dial(body,chrome,s*.12,.669,.552,.017,.017)
    dial(body,black,s*.12,.669,.541,.014,.012)
for x in (-.092,0,.092):
    dial(body,black,x,.59,.56,.035,.026)
    dial(body,chrome,x,.59,.54,.030,.018)
    dial(body,slate,x,.59,.529,.026,.014)
    pad(body,chrome,x,.604,.520,.003,.014,.005)
dial(body,chrome,0,.93,.549,.044,.039,36)
dial(body,black,0,.93,.526,.038,.015,36)
pad(body,slate,0,.409,.01,.298,.249,1.18,.048)
pad(body,wood,0,.518,.172,.279,.049,.725,.021)
pad(body,brushed,0,.537,.265,.212,.033,.282,.014)
pad(body,black,0,.549,.265,.191,.021,.247,.010)
pad('Selector',chrome,.018,.621,0,.023,.145,.023,.009)
pad('Selector',wood,.018,.701,0,.066,.063,.084,.025,steps=4)
pad(body,leather,0,.595,-.23,.284,.143,.444,.055,steps=3)
# Rear bench, back bolsters, head restraints and rear shelf.
pad(body,slate,0,.909,-1.354,1.51,.239,.47,.07)
pad(body,leather,0,.503,-.93,1.45,.218,.52,.072)
pad(body,leather,0,.83,-1.171,1.45,.61,.186,.071,-.22,steps=4)
for s in (-1,1):
    pad(body,hide,s*.425,.843,-1.093,.363,.455,.086,.037,-.22,steps=3)
    for j in range(4):pad(body,leather,s*.425,.691+.095*j,-1.026-.021*j,.334,.089,.057,.024,-.22)
    pad(body,leather,s*.427,1.173,-1.236,.25,.177,.129,.049,-.15,steps=4)
    pad(body,slate,s*.687,.85,-1.08,.048,.712,.037,.009,-.11)
    pad(body,soft,s*.67,.827,-.44,.039,.762,.034,.012,-.14)
    pad(body,slate,s*.146,.58,-.341,.028,.14,.052,.007)
    pad(body,'9b2923',s*.146,.644,-.34,.024,.018,.041,.006)
    # Pillar lining, sill and independently hinged driver's inner door.
    pad(body,slate,s*.727,1.24,-.314,.063,.409,.138,.025,0,s*.29)
    pad(body,slate,s*.775,.345,.326,.114,.099,1.232,.022)
    pad(body,brushed,s*.788,.397,.291,.059,.008,.78,.003)
    for front,z,depth in [(True,.358,1.149),(False,-.704,.846)]:
        g=door if front and s>0 else body
        pad(g,leather,.766*s,.696,z,.098,.572,depth,.039)
        pad(g,soft,.767*s,.982,z,.097,.106,depth,.035)
        pad(g,wood,.716*s,.88,z,.023,.065,depth-.042,.009)
        pad(g,brushed,.708*s,.843,z,.013,.007,depth-.047,.003,steps=1)
        pad(g,slate,.699*s,.705,z,.105,.081,depth*.71,.033)
        pad(g,hide,.694*s,.726,z,.104,.059,depth*.53,.026)
        pad(g,black,.699*s,.854,z+.183,.033,.074,.192,.016)
        pad(g,chrome,.681*s,.857,z+.172,.026,.023,.14,.010)
        pad(g,piping,.709*s,.501,z,.047,.122,depth*.62,.019)
        if g==door:
            for i in range(4):pad(g,black,.667,.755,z+.088+i*.043,.034,.018,.032,.004)
pad(body,'5c5a56',0,1.441,-.386,1.079,.032,1.352,.014)
pad(body,soft,0,1.355,.435,.026,.145,.031,.009)
pad(body,slate,0,1.306,.408,.255,.081,.037,.017)
pad(body,'61737c',0,1.306,.389,.237,.065,.009,.004)
# Hand controls. The upper wood arc and lower leather rim are the source mesh.
for s in [-1,1]:
    pad(wheel,slate,.117*s,.005,.002,.131,.058,.047,.018,0,.075*s)
    pad(wheel,brushed,.112*s,.002,-.021,.081,.053,.016,.007)
    pad(wheel,black,.112*s,.001,-.031,.047,.039,.01,.004)
    for j in range(2):pad(wheel,'818589',.112*s,.009-j*.017,-.037,.028,.004,.003)
    pad(wheel,slate,.078*s,-.111,.003,.050,.129,.043,.017,0,.61*s)
    pad(wheel,brushed,.076*s,-.107,-.018,.037,.097,.009,.004,0,.61*s)
dial(wheel,soft,0,-.010,-.011,.085,.073,56)
dial(wheel,slate,0,-.010,-.047,.071,.006,48)
pad(wheel,chrome,0,.001,-.053,.106,.010,.006,.002)
dial(wheel,'b59e69',0,.001,-.057,.014,.008)
dial(wheel,'59341a',0,.001,-.062,.008,.004)
for s in [-1,1]:
    pad(wheel,chrome,s*.031,.005,-.054,.051,.005,.005,.002,0,s*.125)
    pad(body,'53504e',s*.35,1.406,.218,.357,.039,.163,.018,.11)
    pad(body,'474441',s*.35,1.386,.215,.15,.015,.091,.007,.11)
pad(body,slate,0,1.405,.268,.219,.053,.175,.018)
for s in [-1,1]:pad(body,'e8cfad',s*.06,1.375,.266,.055,.013,.065,.005)
# Single vertex-colour batch per rigid assembly, proper game +Z forward.
bpy.ops.object.select_all(action='DESELECT')
for group,(pts,faces,colors,smooth) in parts.items():
    me=bpy.data.meshes.new(group)
    me.from_pydata([(x,-z,y) for x,y,z in pts],[],faces)
    me.update()
    for poly,flag in zip(me.polygons,smooth):poly.use_smooth=flag
    layer=me.color_attributes.new(name='Tint',type='BYTE_COLOR',domain='POINT')
    for c,value in zip(layer.data,colors):c.color=value
    me.color_attributes.active_color=layer
    obj=bpy.data.objects.new(group,me)
    bpy.context.collection.objects.link(obj)
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    print(group,'triangles',sum(len(p)-2 for p in faces))
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',use_selection=True,export_materials='NONE',
    export_all_vertex_colors=True,export_active_vertex_color_when_no_material=True,export_animations=False,export_texcoords=False)
print('wrote',dest,dest.stat().st_size)
