"""Refinish the packed CC0 300C after refine-vehicle-panels.py. Requires NumPy.
Pass the previous chrysler.json as input and a separate path for the output.
Only the static exterior is edited. Door and glass indices follow their original labels.
"""
from pathlib import Path
import base64, gzip, json, math, sys
import numpy as np

def unpack(s,kind):
    return np.frombuffer(gzip.decompress(base64.b64decode(s)),dtype=kind).copy()

def pack(a):
    return base64.b64encode(gzip.compress(a.tobytes(),mtime=0)).decode()

def smooth(a,b,q):
    t=np.clip((q-a)/(b-a),0.,1.)
    return t*t*(3-2*t)

def unit(v):
    return v/np.maximum(1.e-10,np.linalg.norm(v,axis=-1,keepdims=True))

def resample(a,f,labels):
    # Add support rows where sparse triangles span several changes in panel
    # curvature. Shared intersections are computed only once per edge.
    rows=list(a)
    tris=[]
    parts=[]
    edges={}
    cuts=[.325,.43,.52,.63,.733,.80,.843,.876,.906,.93,.953,.975,.997,1.02,1.045]
    for face,part in zip(f,labels):
        if a[face[0],6]!=1 or max(abs(a[face,0]))<.70:
            tris.append(face)
            parts.append(part)
            continue
        poly=list(face)
        def emit(shape):
            for i in range(2,len(shape)):
                tris.append((shape[0],shape[i-1],shape[i]))
                parts.append(part)
        lo,hi=a[face,1].min(),a[face,1].max()
        for cut in cuts:
            if not lo+1e-6<cut<hi-1e-6:continue
            lower,upper=[],[]
            for j,q in enumerate(poly):
                p=poly[j-1]
                dp,dq=rows[p][1]-cut,rows[q][1]-cut
                if dp*dq<0:
                    key=(min(p,q),max(p,q),cut)
                    if key not in edges:
                        row=rows[p]+(rows[q]-rows[p])*(dp/(dp-dq))
                        row[1]=cut
                        edges[key]=len(rows)
                        rows.append(row)
                    lower.append(edges[key])
                    upper.append(edges[key])
                if dq<=0:lower.append(q)
                if dq>=0:upper.append(q)
            emit(lower)
            poly=upper
        emit(poly)
    return np.asarray(rows,dtype='<f4'),np.asarray(tris,dtype='<u4'),np.asarray(parts)

def glass_normals(a,f):
    # Assign one continuous reflection field per pane, including its edges.
    neighbours={}
    for tri in f[(a[f[:,0],6]==2)&(a[f[:,0],1]>1.)]:
        for i in tri:neighbours.setdefault(i,set()).update(tri)
    seen=set()
    for start in neighbours:
        if start in seen:continue
        pending={start}
        group=set()
        while pending:
            i=pending.pop()
            if i in group:continue
            group.add(i)
            pending.update(neighbours.get(i,set())-group)
        seen.update(group)
        ids=list(group)
        x,y,z=a[ids,:3].T
        if np.min(x)<0<np.max(x):
            nx=.245*x
            ny=np.where(z>0,.99,1.39)+.26*(y-1.23)
            nz=np.sign(z)
        else:
            nx=np.sign(x)
            ny=.42+.23*(y-1.)
            nz=.086*(z+.30)
        a[ids,3:6]=unit(np.stack([nx,ny,nz],1))

def paint_normals(a):
    # Fair the specular lines along the pressings, while preserving door returns,
    # window ledges and the sharp lip at the wheel openings.
    v=a[a[:,6]==1].copy()
    x,y,z=v[:,:3].astype(float).T
    s=np.sign(x)
    r=np.abs(x)
    n=unit(v[:,3:6].astype(float))
    def fit(w,i,j,k):
        target=unit(np.stack(np.broadcast_arrays(i,j,k),axis=1))
        n[:]=unit(n+(target-n)*np.clip(w[:,None],0,1))
    # Continuous tangent across the two doors, with a changing upper shoulder.
    az=np.abs(z)
    front=z>0
    dz=z-np.where(front,1.655,-1.528)
    dy=np.maximum(0,y-.389)
    dist=np.hypot(dy,dz)
    flare=smooth(.41,.495,dist)*(1-smooth(.485,.636,dist))
    edge=np.where(front,.944-.096*(z-1.0),1.003+.037*(-z-.9))
    belt=np.where(az<=.97,.954-.027*z,edge)
    height=y-(belt-.954)*smooth(.65,.935,y)
    slope=np.interp(height,[.18,.26,.32,.43,.52,.63,.73,.876,.93,.95,.974,.999,1.04,1.13],
                            [-.68,-.41,-.27,-.163,-.10,-.032,.015,.051,.072,.091,.24,.60,1.03,1.32])
    turn=np.where(front,1,-1)*np.maximum(0,az-np.where(front,1.91,2.02))**2*2.95
    hit=smooth(.12,.56,s*n[:,0])*smooth(.75,.854,r)*(1-smooth(2.20,2.38,az))*(1-smooth(.044,.114,y-belt))
    hit*=smooth(.153,.233,y)
    lift=np.where(front,.177,.325)*flare/np.maximum(.34,dist)
    # Smooth from the wheel crown to the shoulder along the entire fender.
    front_edge=.891+.059*(2.27-z)
    roll=smooth(.77,1.32,z)*smooth(.69,.81,r)*smooth(.685,.853,y)
    slope=slope*(1-roll)+roll*np.interp(y-front_edge,[-.28,-.16,-.097,-.056,-.016,.025,.077],
                                                [.012,.046,.08,.17,.39,.82,2.2])
    hit=np.maximum(hit,smooth(.055,.28,n[:,0]*s)*smooth(.79,.847,r)*(1-smooth(2.19,2.37,az))*
                   (1-smooth(1.035,1.095,y))*smooth(.19,.295,y))
    hit=np.maximum(hit,smooth(.839,.863,r)*smooth(.311,.358,y)*(1-smooth(.985,1.023,y))*
                   (1-smooth(.94,1.08,az))*smooth(-.16,.085,s*n[:,0]))
    hit=np.maximum(hit,roll*smooth(.018,.28,s*n[:,0])*(1-smooth(2.19,2.3,z)))
    fit(hit,s,slope+dy*lift*(1-.85*roll*smooth(.697,.855,y)),turn+dz*lift+.032*smooth(.845,.995,height))
    hood_top=smooth(.764,.88,y)*smooth(1.14,1.36,z)*(1-smooth(.82,.927,r))*smooth(.06,.35,n[:,1])
    # Broad hood, boot lid and roof fields. Retain the crease at the hood edges.
    up=smooth(.17,.48,n[:,1])
    fit(np.maximum(hood_top,up*smooth(1.,1.28,z)*smooth(.73,.87,y)*(1-smooth(.68,.858,r))),
        .12*x+s*.16*smooth(.36,.49,r)-s*.11*smooth(.51,.62,r),1.,
        .071+.054*(z-1.18)+.21*smooth(2.225,2.413,z))
    # Ease the shoulder into the hood with a single tangent field. The guide
    # falls toward the headlamps independently of the wheel-arch flare.
    shoulder=.939-.063*(z-1.)-.036*np.maximum(z-1.72,0.)**2
    theta=.05+1.31*smooth(-.069,.139,y-shoulder)
    theta=np.maximum(theta,1.41*(1-smooth(.712,.887,r)))
    front_panel=smooth(.98,1.165,z)*(1-smooth(2.16,2.325,z))*smooth(.637,.749,r)
    front_panel*=smooth(.705,.821,y)*(1-smooth(1.012,1.08,y))
    fit(front_panel,s*np.cos(theta),np.sin(theta),.114*np.sin(theta)+turn)
    fit(up*smooth(1.38,1.48,y),.405*x,1.,.226*(z+.18))
    fit(up*smooth(1.63,1.95,-z)*smooth(.94,1.06,y)*(1-smooth(.654,.83,r)),
        .151*x,1.,-.075-.084*smooth(2.17,2.39,-z))
    # Rear valance and front bumper. Leave actual openings and the lamp bezels.
    nose=smooth(.36,.73,n[:,2])*smooth(2.19,2.34,z)*(1-smooth(.67,.73,y))
    nose=np.maximum(nose,smooth(.27,.51,n[:,2])*smooth(2.20,2.31,z)*(1-smooth(.67,.74,y)))
    fit(nose,.239*x+s*.71*smooth(.66,.87,r),
        np.interp(y,[.20,.27,.34,.48,.59,.65],[-.64,-.37,-.08,.035,.12,.21]),1.)
    tail=smooth(.36,.7,-n[:,2])*smooth(2.19,2.35,-z)*(1-smooth(1.04,1.10,y))
    fit(tail,.16*x+s*.89*smooth(.69,.89,r),
        np.interp(y,[.19,.29,.39,.61,.76,.96,1.08],[-.8,-.39,-.095,.025,.135,.197,.34]),-1.)
    # Avoid a zigzag in the long specular reflection along the hood fold.
    broad=smooth(1.03,1.24,z)*smooth(.838,.91,y)*(1-smooth(.682,.833,r))
    fit(broad,.084*x+.21*s*smooth(.44,.77,r),1.,
        .069+.056*(z-1.15)+.16*smooth(2.18,2.417,z))
    fit(smooth(2.21,2.292,z)*smooth(.855,.89,y)*(1-smooth(.405,.62,r)),
        .103*x,1.,.24)
    a[a[:,6]==1,3:6]=n

class Detail:
    """Write into the car's nine-float interleaved format and existing draw call."""
    def __init__(self,level):
        self.level=level
        self.rows=[]
        self.faces=[]
        self.parts=[]
        self.part=0

    def vertex(self,p,n,role,u=0,v=0):
        ll=math.sqrt(sum(t*t for t in n))
        self.rows.append((*p,*(t/ll for t in n),role,u,v))
        return len(self.rows)-1

    def bridge(self,a,b,closed=True):
        for j in range(len(a) if closed else len(a)-1):
            k=(j+1)%len(a)
            self.faces.extend(((a[j],b[j],b[k]),(a[j],b[k],a[k])))
            self.parts.extend((self.part,self.part))

    def finish(self):
        a=np.asarray(self.rows,dtype='<f4')
        f=np.asarray(self.faces,dtype='<u4')
        p=a[f,:3]
        cross=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0])
        reverse=(cross*a[f,3:6].sum(axis=1)).sum(axis=1)<0
        f[reverse]=f[reverse,::-1]
        keep=np.linalg.norm(cross,axis=1)>1.e-10
        return a,f[keep],np.asarray(self.parts)[keep]

    def wheel(self,side,axle):
        level=self.level
        steps=(64,32,20)[level]
        def turn(role,profile,kind=0,segments=steps,dy=0,dz=0):
            # Radius, outer distance, axial and radial normal weights.
            prev=None
            for radius,x,nx,nr in profile:
                ring=[]
                for i in range(segments):
                    t=i*math.tau/segments
                    c,b=math.cos(t),math.sin(t)
                    ring.append(self.vertex((side*x,.389+dy+radius*c,axle+dz+radius*b),
                                            (side*nx,nr*c,nr*b),role,kind))
                if prev is not None:self.bridge(prev,ring)
                prev=ring

        # The rubber rolls from a recessed bead into a rounded shoulder.
        tyre=[(.274,.912,1,-.6),(.296,.919,1,-.21),(.333,.922,1,.08),
              (.36,.918,.91,.30),(.378,.907,.67,.74),(.387,.888,.18,.96),
              (.389,.855,0,1),(.389,.704,0,1),(.381,.675,-.64,.74),
              (.354,.66,-1,.25),(.0,.66,-1,0)]
        turn(7,tyre if level==0 else [tyre[i] for i in (0,2,4,6,7,9,10)],1)
        # Role zero marks the outer brake backing before the loader tags it
        # for wheel motion. The rotor and bolt seats turn with the rim.
        turn(0,[(0,.919,1,0),(.264,.919,1,0)])
        if level==0:
            turn(16,[(.078,.920,1,0),(.199,.920,1,0)],1)
        turn(16,[(.245,.919,0,-1),(.274,.935,.42,-.8),(.292,.918,1,.55)])
        lip=[(.265,.934,.55,-1),(.269,.94,.94,-.33),(.276,.941,1,0),
             (.282,.94,.68,.9),(.284,.926,.2,1)]
        turn(8,lip if level==0 else [lip[i] for i in (0,2,4)],2)
        if level==0:turn(8,[(.253,.926,.62,-.7),(.256,.928,1,0)],2)
        # Ten slotted spokes. Width flares into the hub, then eases
        # toward the barrel. A separately recessed strip runs down each
        # machined face, narrowing to the ends at the hub and bead.
        profile=[(.074,.945,.023,.0005),(.101,.951,.024,.006),
                 (.146,.954,.025,.009),(.224,.950,.033,.011),(.261,.944,.041,.009),
                 (.275,.941,.042,.0005)]
        for i in range(10):
            angle=i*math.tau/10+math.pi/10
            c,b=math.cos(angle),math.sin(angle)
            previous=None
            for r,x,w,g in (profile if not level else (profile[0],profile[2],profile[4]) if level==1 else (profile[0],profile[-1])):
                row=[]
                if level==0:
                    offsets=[(-w-.004,-.027,-3.4),(-w,-.0027,-.75),(-w+.003,0,-.12),
                             (-g-.002,0,.09),(-g,-.0022,.82),(-g*.91,-.007,2.4),
                             (g*.91,-.007,-2.4),(g,-.0022,-.82),(g+.002,0,-.09),
                             (w-.003,0,.12),(w,-.0027,.75),(w+.004,-.027,3.4)]
                else:offsets=[(-w,0,-.20),(w,0,.20)]
                for offset,depth,slope in offsets:
                    radial=(r-.15)*1.35
                    row.append(self.vertex((side*(x+depth),.389+r*c-offset*b,axle+r*b+offset*c),
                          (side,c*radial-b*slope,b*radial+c*slope),8,1,offset/w))
                if previous is not None:self.bridge(previous,row,False)
                previous=row
        hub=[(0,.942,1,0),(.071,.942,1,0),(.082,.945,.88,.4),(.086,.924,0,1)]
        turn(8,hub if not level else hub[:2],2,segments=(40,20,12)[level])
        if level<2:
            turn(16,[(0,.943,1,0),(.032,.943,1,0)],2,segments=24)
            turn(8,[(.029,.945,1,-.25),(.033,.945,1,.2)],2,segments=24)
        if level==0:
            turn(16,[(0,.946,1,0),(.028,.946,1,.08)],2,segments=24)
            for j in range(5):
                t=math.tau*j/5
                y,z=.053*math.cos(t),.053*math.sin(t)
                turn(16,[(0,.944,1,0),(.014,.944,1,0)],0,16,y,z)
                turn(8,[(.012,.945,1,-.64),(.015,.945,1,.55)],2,16,y,z)
                turn(8,[(0,.948,1,0),(.006,.948,1,0),(.008,.945,.45,.75)],3,6,y,z)

    def grille(self):
        # The wide shoulder under the hood curls into a narrower lower
        # opening. Only the rounded leading edge is polished.
        n=(24,12,6)[self.level]
        def ring(w,h,z,role,lean):
            row=[]
            for j in range(4*n):
                quadrant,u=divmod(j,n)
                u=(n-u if quadrant%2 else u)/n
                b=min(1,max(0,(u-.25)/.41667))*math.pi/2
                rx=w*(.158 if quadrant<2 else .286)
                ry=h*(.282 if quadrant<2 else .411)
                x=(w-rx+rx*math.cos(b))*min(1,(1-u)*3)
                y=(h-ry)*min(1,u*4)+ry*math.sin(b)
                if quadrant in (1,2):x=-x
                if quadrant>1:y=-y
                x*=1+.336*y
                y*=.951
                t=math.atan2(math.sin(b)/ry,math.cos(b)/rx)
                nx=math.cos(t)*np.sign(x)
                ny=math.sin(t)*np.sign(y)-.336*x*nx
                nz=math.cos(lean)
                row.append(self.vertex((x,.675+y,z-.093*x*x-.04*y*y),
                                       (nx*math.sin(lean)+.186*x*nz,ny*math.sin(lean)+.08*y*nz,nz),role))
            return row
        base=ring(.386,.202,2.478,14,0)
        center=self.vertex((0,.675,2.478),(0,0,1),14)
        for i,k in enumerate(base):
            self.faces.append((center,k,base[i-1]))
            self.parts.append(0)
        profiles=[
            (0,[(.386,.202,2.478,-1.3),(.39,.206,2.495,-1.3)]),
            (15,[(.39,.206,2.495,-1.14),(.393,.209,2.5,-.31),(.4,.216,2.5,.2),
                 (.404,.22,2.496,1.07),(.405,.221,2.489,1.44)]),
            (15,[(.405,.221,2.489,1.33),(.419,.227,2.461,1.24),(.468,.236,2.356,1.34)])]
        for role,rows in profiles:
            prev=None
            if self.level and len(rows)==5:rows=[rows[0],rows[2],rows[-1]]
            for w,h,z,t in rows:
                row=ring(w,h,z,role,t)
                if prev is not None:self.bridge(prev,row)
                prev=row

    def optic(self,side,x,y,z,angle,r,kind):
        n=(32,16,12)[self.level]
        ca,sa=math.cos(angle),math.sin(angle)
        def band(role,profile,uv=0):
            previous=None
            for radius,depth,slope in profile:
                row=[]
                for i in range(n):
                    a=math.tau*i/n
                    c,b=math.cos(a),math.sin(a)
                    if kind=='reflector':
                        c=math.copysign(abs(c)**.414,c)*1.16
                        b=math.copysign(abs(b)**.414,b)*.935
                    point=(side*(x+r*(c*radius*ca+sa*depth)),y+r*b*radius,z+r*(ca*depth-c*radius*sa))
                    normal=(side*(sa+c*slope*ca),b*slope,ca-c*slope*sa)
                    row.append(self.vertex(point,normal,role,radius*c if uv else 0,radius*b if uv else 0))
                if previous is not None:self.bridge(previous,row)
                previous=row
        if kind=='seal':
            band(12,[(.74,.15,-.45),(.88,.175,.16),(1,.018,1.4)])
            band(18,[(0,.18,0),(.85,.14,.14)],1)
            return
        band(0,[(.90,0,-.2),(1.035,-.045,.5),(1.115,-.68,1.8)])
        band(17,[(.795,0,-.73),(.841,.061,-.32),(.909,.06,.32),(.96,-.01,1.42)])
        band(22 if kind=='reflector' else 5 if kind=='head' else 19,[(0,.046,0),(.55,.03,.19),(.81,0,.37)],1)

    def window_trim(self,side):
        # Follow each pane separately so the driver-side polished channel
        # leaves the A-pillar with the glass when the door is opened.
        for front,path in [
          (True,[(.620,1.432,-.273),(.622,1.428,-.08),(.629,1.42,.09),
                 (.635,1.40,.239),(.651,1.377,.34),(.675,1.34,.425),
                 (.712,1.273,.539),(.757,1.193,.657),(.80,1.092,.794)]),
          (False,[(.620,1.432,-.368),(.62,1.435,-.49),(.627,1.43,-.697),
                  (.643,1.413,-.859),(.656,1.39,-.951),(.677,1.357,-1.031),
                  (.708,1.303,-1.112),(.754,1.216,-1.203),(.813,1.127,-1.268)])]:
            self.part=int(front and side>0)
            prev=None
            for j,(x,y,z) in enumerate(path):
                a=path[max(0,j-1)]
                b=path[min(len(path)-1,j+1)]
                theta=math.atan2(b[1]-a[1],b[2]-a[2])
                row=[]
                for d,bend in ((-.009,-.82),(0,.14),(.009,1.35)):
                    offset=d*(1 if front else -1)
                    row.append(self.vertex((side*(x-.40*offset*math.cos(theta)),y+offset*math.cos(theta),z-offset*math.sin(theta)),
                       (side,.48+bend*math.cos(theta),-bend*math.sin(theta)),3))
                if prev is not None:self.bridge(prev,row,False)
                prev=row
        self.part=0

    def headlamp_shell(self,side):
        # Wrap each twin-projector pod toward the front quarter panel.
        outline=[(-1.,-.84),(-.94,-1.),(.71,-1.),(.87,-.92),(.955,-.63),
                 (1.,-.15),(.996,.47),(.94,.8),(.79,.96),(.58,1.),
                 (-.82,1.),(-.94,.89),(-1.,.6)]
        def outline_row(scale,depth,bend,kind):
            row=[]
            for i,(u,v) in enumerate(outline):
                x=.66+(.174*u+.012*v)*scale
                y=.785+.106*v*scale
                dx=x-.66
                z=2.367-.401*dx-.62*dx*dx+.008*v+depth
                a,b=outline[i-1],outline[(i+1)%len(outline)]
                normx=b[1]-a[1]
                normy=a[0]-b[0]
                row.append(self.vertex((side*x,y,z),
                                       (side*(.401+1.24*dx+bend*normx),-.064+bend*normy,1),
                                       kind,u,v))
            return row
        face=outline_row(.93,0,0,21)
        center=self.vertex((side*.66,.785,2.368),(side*.401,-.064,1),21)
        for i,k in enumerate(face):
            self.faces.append((center,k,face[i-1]))
            self.parts.append(0)
        prev=face
        for scale,depth,bend in [(.978,.004,.19),(1.,-.001,.72),(1.025,-.026,2.4),
                                  (1.04,-.151,8.)]:
            row=outline_row(scale,depth,bend,21)
            self.bridge(prev,row)
            prev=row

    def valance(self,side):
        # Shadowed horizontal slats in the lower corner intakes.
        for j in range(3):
            y=.304+j*.04
            a,b=.416-j*.016,.629
            top=[];bottom=[]
            for x in (a,b):
                z=2.422-.195*(x-.51)
                top.append(self.vertex((side*x,y+.005,z),(side*.195,.58,1),20))
                bottom.append(self.vertex((side*x,y-.005,z),(side*.195,-.24,1),20))
            self.bridge(top,bottom,False)

    def assemble(self):
        self.grille()
        self.optic(1,0,.862,2.508,0,.026,'seal')
        for side in (-1,1):
            for axle in (1.655,-1.528):self.wheel(side,axle)
            self.headlamp_shell(side)
            if self.level==0:self.valance(side)
            self.optic(side,.577,.786,2.404,.302,.067,'reflector')
            self.optic(side,.732,.785,2.350,.456,.078,'head')
            self.optic(side,.712,.355,2.402,.322,.053,'fog')
            if self.level==0:self.window_trim(side)
        return self.finish()

def sport_parts(a,f,labels):
    # Identify whole connected pressings, never cut a painted door by a box.
    # 0 body, 1 driver, 2 fixed glass, 3 driver glass, then passenger,
    # rear L and rear R with their glass, trunk lid and sliding roof.
    groups={}
    for face in f[np.isin(a[f[:,0],6],[0,1,2,3,20])]:
        island=set(face)
        for j in face:
            if j in groups:island.update(groups[j])
        for j in island:groups[j]=island
    part=np.zeros(len(a),int)
    roof=np.zeros(len(a),bool)
    seen=set()
    for i,group in groups.items():
        if i in seen:continue
        seen.update(group)
        ids=list(group)
        pts=a[ids,:3]
        x,y,z=pts.min(axis=0)
        u,b,t=pts.max(axis=0)
        k=a[i,6]
        if k==1 and y>1.37 and z< -1.24 and t>.35:
            roof[ids]=True
        elif ((k==1 and y>.78 and t< -1.88 and u<.70 and x>-.70) or
              (k==3 and t< -2.32 and y>.94 and max(abs(x),abs(u))<.32)):
            part[ids]=10
        elif (x>.50 or u<-.50) and y>.27 and z>-1.43 and t<1.04:
            # Narrow trim around the B posts remains with the fixed pillar.
            if -.37<z and t>-.21 and (k!=0 or t>.45) and z<.85:
                part[ids]=(1 if x>0 else 4)+((2 if x>0 else 1) if k==2 else 0)
            elif z<-.50 and t<-.204 and y>.285:
                part[ids]=(6 if x>0 else 8)+int(k==2)
    assigned=part[f[:,0]]
    assigned[(labels==1)|(labels==3)]=labels[(labels==1)|(labels==3)]
    assigned[(labels==2)&(assigned==0)]=2
    assert roof.sum()>170
    cut=roof[f[:,0]]
    rows=list(a)
    faces=list(f[~cut])
    owners=list(assigned[~cut])
    def emit(poly,panel):
        if len(poly)<3:return
        first=len(rows)
        for v in poly:
            v=v.copy()
            if panel:v[6]=23
            v[3:6]=unit(v[3:6])
            rows.append(v)
        for i in range(2,len(poly)):
            faces.append([first,first+i-1,first+i])
            owners.append(panel)
    # Clip through the roof in model space. The glass keeps the factory crown.
    for tri in f[cut]:
        poly=list(a[tri])
        for axis,sign,limit in [(0,1,.412),(0,-1,.412),(2,1,.122),(2,-1,.477)]:
            inside,outside=[],[]
            for j,end in enumerate(poly):
                start=poly[j-1]
                da,db=sign*start[axis]-limit,sign*end[axis]-limit
                if da*db<0:
                    edge=start+(end-start)*(da/(da-db))
                    inside.append(edge)
                    outside.append(edge)
                if db<=0:inside.append(end)
                if db>=0:outside.append(end)
            emit(outside,0)
            poly=inside
        emit(poly,11)
    owners=np.asarray(owners)
    # The original four-part partition stays useful for traffic and older viewers.
    legacy=np.zeros(len(faces),int)
    legacy[owners==1]=1
    legacy[owners==3]=3
    legacy[np.isin(owners,[2,5,7,9])]=2
    return np.asarray(rows,dtype='<f4'),np.asarray(faces,dtype='<u4'),legacy,owners

def refinish(source,out):
    data=json.loads(Path(source).read_bytes())
    for level,(packed,indices) in enumerate(data['levels']):
        a=unpack(packed,'<f4').reshape(-1,9)
        f=unpack(indices,'<u4').reshape(-1,3)
        labels=np.zeros(len(f),dtype=int)
        if level==0:
            for part,runs in enumerate(data['playerParts']):
                for offset,count in runs:labels[offset//3:(offset+count)//3]=part
            assert (a[:,6]==14).sum()==49,'Pass the previous CC0 shell, before grille replacement'
        x,y,z=a[:,:3].T
        role=a[:,6]
        # Remove complete islands, leaving the original doors and cabin intact.
        skip=np.isin(role,[5,7,8,14,15,16])|((z>2.486)&np.isin(role,[0,3]))
        skip|=(role==0)&(abs(x)>=.918)&(abs(x)<=.939)&(np.hypot(y-.389,z-np.where(z>0,1.655,-1.528))<=.265)
        skip|=(role==6)&(z>0)&(y>.71)
        skip|=(role==3)&(abs(x)>.894)&(y>.566)&(y<.669)&(abs(z)<1.18)
        skip|=(role==0)&(z>2.334)&(abs(x)>.48)&(y>.685)
        while True:
            prior=skip.sum()
            skip[f[skip[f].any(1)]]=True
            if prior==skip.sum():break
        assert not np.isin(role[skip],[1,2,4,12]).any()
        keep=~skip[f].any(1)
        f=(np.cumsum(~skip)-1)[f[keep]].astype('<u4')
        labels=labels[keep]
        a=a[~skip].copy()
        badge=np.isin(a[:,6],[2,12])&(a[:,2]>2.53)
        a[badge,2]-=.045
        a[badge,1]+=.061
        # Body-colour mirrors, handles and rub strips. Retain the bright
        # perimeter around the windows and the polished mirror glass.
        x,y,z=a[:,:3].T
        r=a[:,6]
        painted=(r==3)&(((y<1.013)&(abs(x)>.86)&(abs(z)<1.45))|
             ((z>2.19)&(y<.64))|((z< -2.32)&(y>.71)&(y<.80))|
             ((y>1.069)&(z>.58)&(z<.765)&(abs(x)>.785)&(a[:,5]>-.8)))
        while True:
            prior=painted.sum()
            painted[f[painted[f].any(1)]]=True
            if painted.sum()==prior:break
        assert (r[painted]==3).all()
        a[painted,6]=20
        if not level:a,f,labels=resample(a,f,labels)
        paint_normals(a)
        glass_normals(a,f)
        insert,faces,parts=Detail(level).assemble()
        f=np.vstack([f,faces+len(a)])
        a=np.vstack([a,insert])
        labels=np.r_[labels,parts]
        if not level:
            a,f,labels,panels=sport_parts(a,f,labels)
            def ranges(i,labels):
                edges=np.flatnonzero(np.diff(np.r_[False,labels==i,False])).reshape((-1,2))
                return [[int(3*j),int(3*(k-j))] for j,k in edges]
            data['playerParts']=[ranges(i,labels) for i in range(4)]
            data['sportParts']=[ranges(i,panels) for i in range(12)]
            for j in range(12):
                v=a[f[panels==j].flatten(),:3]
                print(j,len(v)//3,v.min(0).round(2),v.max(0).round(2))
        print(level,len(a),len(f))
        assert np.isfinite(a).all() and f.max()<len(a)
        data['levels'][level]=[pack(a),pack(f)]
    Path(out).write_bytes(json.dumps(data,separators=(',',':')).encode())

if __name__=='__main__':
    refinish(*sys.argv[1:])
