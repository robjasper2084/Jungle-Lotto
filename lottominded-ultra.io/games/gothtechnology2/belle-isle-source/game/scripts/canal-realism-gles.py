#!/usr/bin/env python3
"""Compile/link Three's actual expanded sources with local EGL/GLES.

This supplemental check is software-driver shader evidence, not WebGL browser,
rendered-pixel, device, performance or release acceptance evidence.
"""
import ctypes as C
import json
from pathlib import Path
import sys

root=Path(sys.argv[1])
manifest=json.loads((root/'programs.json').read_text())
egl=C.CDLL('libEGL.so.1'); gl=C.CDLL('libGLESv2.so.2')
ptr=C.c_void_p; I=C.c_int; U=C.c_uint
def bind(lib,name,restype,args):
    f=getattr(lib,name);f.restype=restype;f.argtypes=args;return f
getproc=bind(egl,'eglGetProcAddress',ptr,[C.c_char_p])
address=getproc(b'eglGetPlatformDisplayEXT')
if not address: raise RuntimeError('Surfaceless EGL extension unavailable')
display=C.CFUNCTYPE(ptr,U,ptr,C.POINTER(I))(address)(0x31DD,None,None)
major=I();minor=I()
if not bind(egl,'eglInitialize',U,[ptr,C.POINTER(I),C.POINTER(I)])(display,C.byref(major),C.byref(minor)):
    raise RuntimeError('EGL initialization failed')
bind(egl,'eglBindAPI',U,[U])(0x30A0)
attrs=(I*15)(0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,0,0x3038)
config=ptr();count=I()
if not bind(egl,'eglChooseConfig',U,[ptr,C.POINTER(I),C.POINTER(ptr),I,C.POINTER(I)])(display,attrs,C.byref(config),1,C.byref(count)) or count.value<1:
    raise RuntimeError('ES3 EGL config unavailable')
context=bind(egl,'eglCreateContext',ptr,[ptr,ptr,ptr,C.POINTER(I)])(display,config,None,(I*3)(0x3098,3,0x3038))
surface=bind(egl,'eglCreatePbufferSurface',ptr,[ptr,ptr,C.POINTER(I)])(display,config,(I*5)(0x3057,4,0x3056,4,0x3038))
if not context or not surface or not bind(egl,'eglMakeCurrent',U,[ptr,ptr,ptr,ptr])(display,surface,surface,context):
    raise RuntimeError('ES3 context creation failed')
getstr=bind(gl,'glGetString',C.c_char_p,[U])
create=bind(gl,'glCreateShader',U,[U]);source=bind(gl,'glShaderSource',None,[U,I,C.POINTER(C.c_char_p),C.POINTER(I)])
compile_shader=bind(gl,'glCompileShader',None,[U]);shaderiv=bind(gl,'glGetShaderiv',None,[U,U,C.POINTER(I)])
shaderlog=bind(gl,'glGetShaderInfoLog',None,[U,I,C.POINTER(I),C.c_char_p])
create_program=bind(gl,'glCreateProgram',U,[]);attach=bind(gl,'glAttachShader',None,[U,U]);link=bind(gl,'glLinkProgram',None,[U])
programiv=bind(gl,'glGetProgramiv',None,[U,U,C.POINTER(I)]);programlog=bind(gl,'glGetProgramInfoLog',None,[U,I,C.POINTER(I),C.c_char_p])
delete_shader=bind(gl,'glDeleteShader',None,[U]);delete_program=bind(gl,'glDeleteProgram',None,[U])
def log(identifier,getiv,getlog):
    n=I();getiv(identifier,0x8B84,C.byref(n));buffer=C.create_string_buffer(max(1,n.value));getlog(identifier,len(buffer),None,buffer)
    return buffer.value.decode('utf-8',errors='replace')
results=[]
for item in manifest['programs']:
    shaders=[];errors=[]
    for kind,key in [(0x8B31,'vertex'),(0x8B30,'fragment')]:
        shader=create(kind);shaders.append(shader);data=(root/item[key]).read_bytes();strings=(C.c_char_p*1)(data)
        source(shader,1,strings,None);compile_shader(shader);ok=I();shaderiv(shader,0x8B81,C.byref(ok))
        if not ok.value:errors.append({'stage':key,'message':log(shader,shaderiv,shaderlog)})
    program=create_program()
    for shader in shaders:attach(program,shader)
    link(program);ok=I();programiv(program,0x8B82,C.byref(ok))
    if not ok.value:errors.append({'stage':'link','message':log(program,programiv,programlog)})
    results.append({'id':item['id'],'uses':item['uses'],'sha256':item['sha256'],'passed':not errors,'errors':errors})
    delete_program(program)
    for shader in shaders:delete_shader(shader)
report={'renderer':getstr(0x1F01).decode(),'vendor':getstr(0x1F00).decode(),'version':getstr(0x1F02).decode(),
        'three':manifest['three'],'supplementalShaderCheck':True,'nativePerformance':False,'renderedPixels':False,
        'passed':sum(x['passed'] for x in results),'failed':sum(not x['passed'] for x in results),'programs':results}
(root/'gles-report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items() if k!='programs'},indent=2))
for item in results:
    if not item['passed']:print(json.dumps(item,indent=2))
bind(egl,'eglMakeCurrent',U,[ptr,ptr,ptr,ptr])(display,None,None,None)
bind(egl,'eglDestroySurface',U,[ptr,ptr])(display,surface)
bind(egl,'eglDestroyContext',U,[ptr,ptr])(display,context)
bind(egl,'eglTerminate',U,[ptr])(display)
sys.exit(1 if report['failed'] else 0)
