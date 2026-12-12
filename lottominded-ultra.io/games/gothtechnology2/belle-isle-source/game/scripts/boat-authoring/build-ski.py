"""Belle Isle 325. Run with Blender --background --factory-startup --python build-ski.py."""
import bpy, math, bmesh, sys, os
from pathlib import Path
from math import sin,cos,pi
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.unit_settings.system='METRIC'
sc.name='Belle Isle 325'
def paint(label,hexcolor,metal,rough,coat=0):
    m=bpy.data.materials.new(label)
    m.use_nodes=True
    rgb=tuple((int(hexcolor[i:i+2],16)/255.)**2.2 for i in (0,2,4))+(1.,)
    m.diffuse_color=rgb
    bs=m.node_tree.nodes.get('Principled BSDF')
    for k,v in [('Base Color',rgb),('Metallic',metal),('Roughness',rough),('Coat Weight',coat),('Coat Roughness',.13)]:
        bs.inputs[k].default_value=v
    return m
red=paint('Candy garnet','c70d24',.52,.23,.58)
trim=paint('Signal vermilion','ff2632',.25,.24,.35)
gun=paint('Graphite flake','353a43',.47,.31,.29)
dark=paint('Piano black','111622',.31,.21,.48)
rubber=paint('Traction rubber','1b2027',.02,.68)
silver=paint('Satin aluminium','d1d9df',.71,.23)
smoke=paint('Smoked glass','162532',.61,.13,.4)
leather=paint('Ash upholstery','a9adb3',.02,.54)
coal=paint('Saddle bolsters','393d46',.03,.54)
ice=paint('Ice white','effaff',.17,.21)
ice.node_tree.nodes.get('Principled BSDF').inputs['Emission Color'].default_value=(.32,.55,.72,1)
ice.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=1.3
def xyz(p):return Vector((p[0],-p[1],p[2]))
def empty(label,p):
    obj=bpy.data.objects.new(label,None)
    sc.collection.objects.link(obj)
    obj.location=xyz(p)
    obj.empty_display_size=.052
    return obj
helm=empty('Helm_Wheel',(0,.239,.867))
nozzle=empty('Jet_Nozzle',(0,-1.566,-.012))
rotor=empty('Impeller',(0,-1.673,-.012))
rotor.parent=nozzle
rotor.location-=nozzle.location
empty('Driver_Hip',(0,-.207,.635))
empty('Driver_Eye',(0,-.26,1.245))
def finish(o,m,b=0,parent=None):
    o.data.materials.append(m)
    if b:
        mod=o.modifiers.new('Highlight bevel','BEVEL')
        mod.width=b
        mod.segments=3 if b>.008 else 2
        mod.angle_limit=.28
        o.modifiers.new('Face normals','WEIGHTED_NORMAL')
    if parent:
        o.parent=parent
        while parent:
            o.location-=parent.location
            parent=parent.parent
    return o
def shape(label,verts,faces,m,b=.006,parent=None,smooth=False):
    mesh=bpy.data.meshes.new(label)
    mesh.from_pydata([xyz(v) for v in verts],[],faces)
    mesh.update()
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(mesh);bm.free()
    if smooth:
        for p in mesh.polygons:p.use_smooth=True
    obj=bpy.data.objects.new(label,mesh)
    sc.collection.objects.link(obj)
    return finish(obj,m,b,parent)
def loft(label,rows,m,b=.006,profile=None,smooth=False,parent=None):
    # Rows in metres from stern to bow, signed half breadth and deck height.
    if profile is None:profile=[(-.83,0),(.83,0),(1,.29),(.96,.71),(.68,.94),(0,1),(-.68,.94),(-.96,.71),(-1,.29)]
    n=len(profile)
    verts=[]
    for f,w,z,h,*offset in rows:
        for x,y in profile:verts.append(((offset or [0])[0]+w*x,f,z+y*(h-z)))
    faces=[list(reversed(range(n))),list(range(len(verts)-n,len(verts)))]
    for i in range(len(rows)-1):
        for k in range(n):
            a=i*n+k;c=i*n+(k+1)%n
            faces.append((a,c,c+n,a+n))
    return shape(label,verts,faces,m,b,parent,smooth)
def pipe(label,a,b,r,m,n=12,parent=None):
    d=xyz(b)-xyz(a)
    bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=d.length,location=(xyz(a)+xyz(b))/2)
    o=bpy.context.object;o.name=label;o.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    for f in o.data.polygons:f.use_smooth=len(f.vertices)==4
    return finish(o,m,0,parent)
def rail(label,path,r,m,parent=None):
    for a,b in zip(path,path[1:]):pipe(label,a,b,r,m,10,parent)
def sidepanel(name,points,m,t=.01,b=.003):
    vs=points+[(x*(1-t),f,h) for x,f,h in points];n=len(points)
    return shape(name,vs,[tuple(range(n)),tuple(reversed(range(n,n*2)))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],m,b)
hull=[(-1.638,.422,-.138,.17),(-1.54,.511,-.183,.177),(-1.19,.551,-.218,.189),(-.55,.584,-.22,.191),(.15,.61,-.212,.207),(.58,.60,-.176,.236),(.97,.547,-.119,.268),(1.255,.433,-.027,.302),(1.486,.265,.116,.324),(1.605,.132,.224,.34),(1.652,.035,.29,.343)]
keel=[(0,0),(.39,.138),(.79,.38),(.89,.41),(.965,.62),(.993,.89),(1,1),(-1,1),(-.993,.89),(-.965,.62),(-.89,.41),(-.79,.38),(-.39,.138)]
loft('Deep V • stepped keel',hull,gun,.014,keel)
loft('Perimeter rub rail',[(f,w+.008,h-.046,h+.009) for f,w,z,h in hull],rubber,.006)
loft('Deck shoulder',[(f,w-.004,h+.001,h+.067) for f,w,z,h in hull],dark,.007)
loft('Bow • rising garnet fairing',[(.10,.275,.222,.356),(.30,.53,.233,.514),(.56,.575,.252,.637),(.85,.548,.274,.667),(1.01,.50,.282,.612),(1.24,.412,.31,.527),(1.47,.27,.338,.441),(1.61,.117,.35,.394)],red,.014)
loft('Engine tunnel',[(-1.27,.248,.18,.388),(-1.11,.323,.202,.466),(-.826,.327,.211,.539),(-.49,.262,.204,.506),(-.19,.21,.197,.487),(.08,.223,.21,.555),(.35,.315,.239,.742),(.55,.335,.282,.746),(.775,.27,.355,.716)],gun,.019)
loft('Front cowl • spine',[(.399,.206,.543,.796),(.602,.294,.563,.847),(.772,.267,.559,.804),(.977,.23,.528,.731),(1.25,.183,.456,.588),(1.526,.064,.387,.442)],dark,.015)
loft('Cowl • raised center',[(.59,.209,.773,.858),(.735,.23,.73,.834),(.957,.199,.665,.763),(1.242,.148,.54,.622),(1.499,.044,.42,.46)],red,.009)
loft('Recessed intake',[(.68,.117,.83,.855),(.87,.132,.775,.802),(1.085,.042,.672,.707)],gun,.004)
for i in range(6):
    f=.728+i*.047
    h=.849-.297*(f-.73)-.36*(f-.73)**2
    w=.092-i*.009
    pipe('Hood louvre',(-w,f,h),(w,f,h),.008,dark,8)
seat=[(-1.177,.116,.411,.551),(-1.126,.234,.426,.61),(-.94,.262,.475,.66),(-.73,.245,.486,.661),(-.603,.226,.462,.625),(-.499,.219,.45,.562),(-.304,.218,.437,.544),(-.125,.195,.451,.557),(.016,.157,.472,.599),(.132,.141,.5,.695),(.199,.127,.55,.715)]
pad=[(math.copysign(abs(cos(i*pi/10))**.57,cos(i*pi/10)),.5+.5*math.copysign(abs(sin(i*pi/10))**.57,sin(i*pi/10))) for i in range(20)]
loft('Saddle • sculpted bolsters',seat,coal,0,pad,True)
loft('Saddle • split pearl inlay',[(f,w*.84,z+.036,h+.01) for f,w,z,h in seat],leather,0,pad,True)
loft('Rear grip',[(-1.316,.181,.342,.414),(-1.19,.293,.396,.514),(-1.02,.277,.417,.56)],red,.017)
for s in [-1,1]:
    def P(x,f,z):return(s*x,f,z)
    rail('Saddle welt',[P(w*.962,f,z+.775*(h-z)) for f,w,z,h in seat],.006,trim)
    rail('Passenger grab bar',[P(.217,-1.225,.428),P(.307,-1.251,.51),P(.326,-1.058,.584),P(.258,-.871,.579)],.023,rubber)
    rail('Aft grip spine',[P(.112,-1.305,.396),P(.197,-1.283,.418),P(.212,-1.234,.436)],.012,silver)
    loft('Sponson',[(-1.47,.043,-.038,.072,s*.492),(-1.23,.046,-.02,.09,s*.534),(-.75,.021,.024,.101,s*.551)],dark,.005)
    rail('Chine spear',[P(w+.006,f,h-.005) for f,w,z,h in hull[1:-1]],.008,silver)
    rail('Waterline racing stripe',[P(w-.004,f,h-.058) for f,w,z,h in hull[1:9]],.012,red)
    loft('Side kick rail',[(f,.044,h+.013,h+.095,s*(w-.054)) for f,w,z,h in hull[1:7]],gun,.007)
    loft('Deck runner',[(f,.016,h+.083,h+.097,s*(w-.05)) for f,w,z,h in hull[1:6]],red,.003)
    for i in range(18):
        f=-1.418+i*.086
        h=.254+.014*(f+1.4)
        pipe('Traction mat rib',P(.269,f,h),P(.438+.022*f,f+.023,h-.004),.008,rubber,8)
    sidepanel('Quarter fairing',[P(.281,-1.15,.431),P(.345,-1.012,.366),P(.343,-.773,.328),P(.261,-.43,.307),P(.288,-.53,.39),P(.333,-.877,.523)],red,.095)
    sidepanel('Quarter flash',[P(.352,-1.006,.392),P(.339,-.85,.466),P(.299,-.569,.385),P(.344,-.82,.427)],silver,.04)
    loft('Prow blade',[(.23,.041,.356,.498,s*.371),(.43,.091,.42,.66,s*.379),(.635,.11,.468,.731,s*.361),(.824,.115,.494,.727,s*.327),(1.09,.085,.472,.619,s*.283),(1.418,.019,.408,.472,s*.173)],red,.008)
    kinds=[(.48,.582,.371),(.874,.551,.401),(1.078,.485,.416),(1.324,.364,.392),(1.554,.146,.375)]
    sidepanel('Satin nose ribbon',[P(w,f,h) for f,w,h in kinds]+[P(w-.005,f,h-(.028 if f<1.3 else .047)) for f,w,h in reversed(kinds)],silver,.116)
    rail('Nose LED bezel',[P(.495,1.03,.453),P(.409,1.242,.427),P(.323,1.348,.413)],.029,dark)
    rail('White running light',[P(.522,1.047,.451),P(.447,1.233,.428),P(.392,1.298,.419)],.010,ice)
    for i in range(3):
        f=.48+.082*i
        sidepanel("Recessed side intake",[P(.576,f,.437),P(.588,f+.033,.435),P(.574,f+.101,.531),P(.558,f+.075,.539)],dark,.076)
    rail('Mirror arm',[P(.197,.473,.673),P(.312,.523,.783)],.027,gun)
    loft('Mirror fairing',[(.478,.088,.762,.835,s*.352),(.54,.115,.766,.849,s*.355),(.662,.038,.751,.803,s*.317)],red,.011)
    sidepanel('Mirror glass',[P(.271,.474,.784),P(.421,.474,.778),P(.439,.475,.811),P(.301,.474,.836)],silver,.014)
    empty('Nav_Port' if s==1 else 'Nav_Starboard',P(.42,.56,.712))
# Instrument binnacle and articulated handle assembly.
loft('Dash surround',[(.36,.169,.702,.867),(.447,.19,.738,.966),(.582,.16,.786,.928),(.682,.107,.78,.869)],dark,.011)
loft('Wind deflector',[(.498,.204,.815,.96),(.549,.211,.86,.953),(.648,.163,.791,.894)],smoke,.009)
rail('Dash surround upper rim',[(-.168,.421,.953),(.168,.421,.953)],.007,rubber)
rail('Dash surround lower rim',[(-.168,.35,.859),(.168,.35,.859)],.009,rubber)
for s in [-1,1]:rail('Dash surround jamb',[(s*.165,.35,.859),(s*.165,.421,.953)],.009,rubber)
screen=shape('Cockpit_Display',[(-.157,.348,.865),(.157,.348,.865),(.157,.417,.951),(-.157,.417,.951)],[(0,1,2,3)],smoke,0)
uv=screen.data.uv_layers.new()
for l in screen.data.loops:uv.data[l.index].uv=[(1,0),(0,0),(0,1),(1,1)][l.vertex_index]
pipe('Steering column',(0,.32,.605),(0,.239,.867),.058,gun,16,helm)
loft('Center pad',[(.165,.089,.802,.893),(.22,.119,.79,.931),(.314,.106,.797,.912)],rubber,.008,parent=helm)
pipe('Pad inset',(-.078,.169,.864),(.078,.169,.864),.012,red,8,helm)
for s in [-1,1]:
    rail('Steering yoke',[P(.081,.237,.864),P(.159,.257,.895),P(.258,.22,.9),P(.38,.185,.901)],.019,silver,helm)
    pipe('Handgrip',P(.215,.234,.899),P(.384,.183,.9),.025,rubber,14,helm)
    pipe('Switchgear',P(.15,.256,.889),P(.224,.228,.891),.047,gun,12,helm)
    pipe('Kill switch',P(.19,.203,.912),P(.19,.2,.92),.015,trim,10,helm)
    pipe('Bar end',P(.373,.187,.901),P(.387,.182,.901),.027,red,14,helm)
    trigger=empty('Brake_Lever' if s>0 else 'Throttle_Lever',P(.188,.276,.89))
    trigger.parent=helm;trigger.location-=helm.location
    rail('Trigger',[P(.188,.276,.89),P(.239,.286,.858),P(.345,.259,.867)],.009,dark,trigger)
    for i in range(7):pipe('Grip groove',P(.238+i*.019,.228-i*.00572,.9),P(.242+i*.019,.226-i*.00572,.9),.026,coal,10,helm)
    pipe('Tail light',P(.298,-1.544,.187),P(.366,-1.546,.188),.013,trim)
    for i in range(4):pipe('Platform tread',P(.016,-1.57+i*.065,.244),P(.249,-1.57+i*.065,.244),.008,rubber,8)
for f,r,m in [(-1.652,.119,rubber),(-1.678,.096,gun),(-1.68,.08,silver),(-1.681,.071,dark)]:
    pipe('Jet pump',(0,-1.58,-.012),(0,f,-.012),r,m,24,nozzle)
pipe('Impeller cap',(0,-1.68,-.012),(0,-1.687,-.012),.029,gun,12,rotor)
for i in range(5):pipe('Impeller vane',(0,-1.682,-.012),(.07*cos(i*1.257),-1.684,.07*sin(i*1.257)-.012),.006,gun,6,rotor)
# The source keeps each component editable. Export only the craft, merging
# static pieces per parent so Three can share material batches.
bpy.context.view_layer.update()
def track(o,loc,target=(0,0,.29)):
    o.location=loc;o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam=bpy.context.object;sc.camera=cam
track(cam,(3.85,-4.4,2.58))
cam.data.lens=56
sc.world=bpy.data.worlds.new('Studio grey')
sc.world.color=(.23,.265,.316)
for pos,energy,size,col in [((2,-2,5),460,4,(1,.95,.93)),((-4,0,2.4),610,3,(.8,.88,1)),((1,4,3.1),580,3,(1,.96,.90))]:
    bpy.ops.object.light_add(type='AREA')
    light=bpy.context.object;light.data.energy=energy;light.data.shape='RECTANGLE';light.data.size=size;light.data.size_y=1.25;light.data.color=col;track(light,pos)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.226))
floor=bpy.context.object;floor.name='Studio sweep'
finish(floor,paint('Cool grey','97a4b5',0,.6))
floor.hide_set(True)
sc.render.engine='CYCLES'
sc.cycles.samples=18;sc.cycles.use_denoising=True;sc.cycles.max_bounces=4
sc.render.resolution_x=1200;sc.render.resolution_y=825;sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG';sc.render.filepath=str(out/'Belle-Isle-325.png')
sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast'
for a in bpy.context.screen.areas:
    if a.type=='VIEW_3D':
        a.spaces.active.region_3d.view_distance=4.4
        a.spaces.active.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
        a.spaces.active.shading.color_type='MATERIAL'
        a.spaces.active.overlay.show_extras=False
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version=0
bpy.context.preferences.filepaths.file_preview_type='NONE'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Belle-Isle-325.blend'),compress=True)
for parent,label in [(None,'Hull'),(helm,'Handlebars'),(nozzle,'Jet sleeve'),(rotor,'Impeller blades'),(bpy.data.objects['Brake_Lever'],'Brake'),(bpy.data.objects['Throttle_Lever'],'Throttle')]:
    selected=[o for o in sc.objects if o.type=='MESH' and o!=floor and o!=screen and o.parent==parent]
    bpy.ops.object.select_all(action='DESELECT')
    for o in selected:o.select_set(True)
    bpy.context.view_layer.objects.active=selected[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    bpy.context.object.name=label
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
bpy.ops.object.select_all(action='DESELECT')
for o in sc.objects:
    if o!=floor and o.type in ('MESH','EMPTY'):o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/'jet-ski.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
if '--render' in sys.argv:
    bpy.ops.render.render(write_still=True)
# The editable scene also contains a six-second loop. In-game animation
# uses live steering, simulated wave contact and engine state instead.
bpy.ops.wm.open_mainfile(filepath=str(out/'Belle-Isle-325.blend'))
sc=bpy.context.scene
sc.render.fps=30
sc.frame_start=1;sc.frame_end=180
rig=empty('Ski_Motion',(0,0,0))
for o in list(sc.objects):
    if o!=rig and o.name!='Studio sweep' and o.type in ('MESH','EMPTY') and not o.parent:o.parent=rig
for n in ('Helm_Wheel','Jet_Nozzle','Throttle_Lever','Brake_Lever','Impeller'):
    assert bpy.data.objects[n].parent
def key(obj,f,angles):
    obj.rotation_euler=angles
    obj.keyframe_insert(data_path='rotation_euler',frame=f)
for f in range(1,182,3):
    a=(f-1)/180*2*pi
    power=(1-cos(a))*.5
    helm=.42*sin(2*a)*power
    rig.location=(.16*sin(2*a)*power,-.13*sin(a),.108*power+.023*sin(4*a))
    rig.keyframe_insert(data_path='location',frame=f)
    key(rig,f,(-.12*power+.031*sin(4*a),-.85*helm,.65*helm))
    key(bpy.data.objects['Helm_Wheel'],f,(0,0,helm))
    key(bpy.data.objects['Jet_Nozzle'],f,(-.09*power,0,-.82*helm))
    key(bpy.data.objects['Impeller'],f,(0,12*(a-sin(a)),0))
    key(bpy.data.objects['Throttle_Lever'],f,(.36*power,0,0))
    key(bpy.data.objects['Brake_Lever'],f,(.34*max(0,-sin(a))**5,0,0))
for f,name in [(1,'Moored'),(46,'Acceleration'),(72,'Bank to port'),(111,'Bank to starboard'),(147,'Brake'),(180,'Idle')]:
    sc.timeline_markers.new(name,frame=f)
sc.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Belle-Isle-325.blend'),compress=True)
