// Walkable house: real-time viewer. Libraries (three.js, MIT; meshoptimizer decoder, MIT) are in vendor.js
{
const {THREE,GLTFLoader,RGBELoader,EffectComposer,RenderPass,UnrealBloomPass,OutputPass,ShaderPass,MeshoptDecoder}=window.WALK_LIB;
MeshoptDecoder.ready=Promise.resolve(); MeshoptDecoder.supported=true;
const $=q=>document.querySelector(q), A='a/', V3=THREE.Vector3;
const touch=matchMedia('(pointer:coarse)').matches, small=touch||innerWidth<800;
const CFG=Object.assign({start:'front'},window.TOUR||{});const Q=new URLSearchParams(location.search), TEST=!!window.__TEST;
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let R; try{R=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'})}catch(e){fail('This browser could not start 3D graphics. Try Chrome, Edge or Safari on a recent device.');throw e}
function fail(t){$('#msg').textContent=t;$('#bar').hidden=true}
const maxPR=1.5; let PR=Math.min(devicePixelRatio||1,maxPR);
R.setPixelRatio(PR);R.setSize(innerWidth,innerHeight);R.toneMapping=THREE.AgXToneMapping;$('#view').appendChild(R.domElement);
const S=new THREE.Scene(), cam=new THREE.PerspectiveCamera(66,innerWidth/innerHeight,.06,260);
// ---------------------------------------------------------------- loading
const mgr=new THREE.LoadingManager(); let done=0,total=1; mgr.onProgress=(u,a,b)=>{done=a;total=b;$('#fill').style.transform=`scaleX(${Math.min(1,a/Math.max(b,70))})`}; mgr.onError=u=>console.error('missing',u);
const TL=new THREE.TextureLoader(mgr), aniso=Math.min(8,R.capabilities.getMaxAnisotropy()), tc={};
function T(n,srgb,rep=true){const k=n+srgb;if(tc[k])return tc[k];const t=tc[k]=TL.load(A+n);t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;if(rep)t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=aniso;return t}
const GT=(n)=>{const t=T(n+'',n.match(/_(diff|d)/)||/baseColor/i.test(n),true);t.flipY=false;return t};
const gl=new GLTFLoader(mgr).setMeshoptDecoder(MeshoptDecoder), pm=new THREE.PMREMGenerator(R);
// ---------------------------------------------------------------- shader: baked light + room reflections
const box={}, uTime={value:0};
// uClip lowers a cutting height for the model view; uPlot trims the garden to the plot there
const U={uClip:{value:99},uPlot:{value:0},uPlotBox:{value:new THREE.Vector4()},sunMap:{value:null},sunM:{value:new THREE.Matrix4()},uSun:{value:1},refl:{value:null},reflM:{value:new THREE.Matrix4()},uRefl:{value:0},uBoost:{value:1},uMirY:{value:0},uGl:{value:.03}};
const SUN=new THREE.Vector3(-.66,.56,-.60).normalize(), SUNC='vec3(5.,4.7,4.25)';
const SUNFN=`uniform sampler2D sunMap;uniform mat4 sunM;
float sunLit(vec3 p){vec4 c=sunM*vec4(p,1.);vec3 q=c.xyz/c.w*.5+.5;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)return 1.;float s=0.;vec2 e=vec2(.6)/4096.;for(int i=0;i<4;i++){vec2 o=vec2(i==0||i==3?1.:-1.,i<2?1.:-1.)*e;s+=step(q.z-.0011,texture2D(sunMap,q.xy+o).x);}return s*.25;}`;
function lit(m,zone,o={}){
  m.envMap=ENV[zone]; m.envMapIntensity=o.env??1; const b=box[zone], c=PB[zone];
  m.onBeforeCompile=s=>{
    s.uniforms.uTime=uTime;Object.assign(s.uniforms,U);
    if(o.sway)s.vertexShader='uniform float uTime;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n{float a_=uTime*1.1+position.x*3.+position.z*4.;float h_=clamp(position.y,0.,1.5);transformed.xz+=vec2(sin(a_),cos(a_*.8))*.012*h_*h_;}');
    if(o.topi)s.vertexShader='varying vec3 vTo;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTo=mat3(instanceMatrix)*normalize(vec3(position.x,(position.y/max(.3,'+o.topi+')-.42)*.8*length(vec2(.3)),position.z)+vec3(0.,1e-4,0.));');if(b){s.uniforms.bMin={value:b.min};s.uniforms.bMax={value:b.max};s.uniforms.bPos={value:c}}
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>',`#include <project_vertex>
      {vec4 wp_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp_=instanceMatrix*wp_;\n#endif\nvWP=(modelMatrix*wp_).xyz;}`);
    let f=(o.topi?'varying vec3 vTo;\n':'')+s.fragmentShader;
    f=f.replace('#include <common>',`#include <common>\nvarying vec3 vWP;uniform float uTime,uClip,uPlot,uSun,uRefl,uBoost,uMirY;uniform vec4 uPlotBox;uniform sampler2D refl;uniform mat4 reflM;${SUNFN}${b?'uniform vec3 bMin,bMax,bPos;':''}`);
    f=f.replace('#include <clipping_planes_fragment>',`if(vWP.y>uClip)discard;${o.cut?'if(vWP.x>9.&&vWP.x<9.18&&vWP.y>3.85&&vWP.z<-.088&&vWP.z>-1.)discard;':''}if(uPlot>.5&&(vWP.x<uPlotBox.x||vWP.z<uPlotBox.y||vWP.x>uPlotBox.z||vWP.z>uPlotBox.w))discard;
      ${o.shell?'if(!gl_FrontFacing){gl_FragColor=vec4(.035,.032,.03,1.);return;}':''}`);
    if(o.shell)s.vertexShader=s.vertexShader;
    f=f.replace('#include <color_fragment>',o.vlit?'':'#include <color_fragment>');
    let e=THREE.ShaderChunk.envmap_physical_pars_fragment;
    if(b) e=e.replace('reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',`reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
      {vec3 p_=clamp(vWP,bMin+.02,bMax-.02);vec3 a_=(bMax-p_)/reflectVec,b_=(bMin-p_)/reflectVec;vec3 q_=max(a_,b_);float d_=min(min(q_.x,q_.y),q_.z);reflectVec=normalize(p_+reflectVec*d_-bPos);}`);
    f=f.replace('#include <envmap_physical_pars_fragment>',e);
    f=f.replace('#include <lights_fragment_maps>',`
      #ifdef USE_LIGHTMAP
        irradiance+=texture2D(lightMap,vLightMapUv).rgb*lightMapIntensity;
      #endif
      ${o.vlit?'irradiance+=pow(vColor.rgb,vec3(2.2))*8.*PI;':''}
      ${o.fixed?`irradiance+=vec3(${o.fixed});`:''}
      ${o.topi?`{float h_=fract(sin(dot(floor(vWP*38.),vec3(12.98,78.23,37.7)))*43758.5);float s_=max(0.,dot(normalize(vTo),normalize(vec3(.36,.60,.70))));irradiance+=PI*(vec3(.20,.23,.26)*(.5+.5*clamp(vTo.y+.6,0.,1.))+vec3(1.5,1.4,1.2)*s_*smoothstep(.12,.6,h_)*.95)*(.55+.6*h_);}`:''}
      {float oc_=${o.noocc?'1.':`clamp(dot(irradiance,vec3(.3,.6,.1))*${(o.occ??2.2).toFixed(2)},.12,1.)`};
      vec3 rd_=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness);
      ${o.planar?`if(uRefl>.01&&abs(vWP.y-uMirY)<.2){vec4 rp_=reflM*vec4(vWP,1.);vec2 ru_=rp_.xy/rp_.w;vec3 wn_=inverseTransformDirection(geometryNormal,viewMatrix);ru_+=wn_.xz*${o.water?'.055':'.02'};float ld_=${o.water?'.6':'1.4+material.roughness*2.6'};
        vec3 pr_=textureLod(refl,ru_,ld_).rgb;${o.water?'':'pr_=pr_*.5+.125*(textureLod(refl,ru_+vec2(.004,.002),ld_).rgb+textureLod(refl,ru_+vec2(-.004,.003),ld_).rgb+textureLod(refl,ru_+vec2(.002,-.004),ld_).rgb+textureLod(refl,ru_+vec2(-.003,-.003),ld_).rgb);'}
        float in_=step(0.,ru_.x)*step(ru_.x,1.)*step(0.,ru_.y)*step(ru_.y,1.);rd_=mix(rd_,min(pr_,vec3(12.)),uRefl*in_*${o.water?'.92':'.85'});oc_=mix(oc_,1.,.6);}`:''}
      radiance+=rd_*oc_;
      if(uSun>.01){vec3 sl_=normalize((viewMatrix*vec4(${SUN.toArray().map(v=>v.toFixed(4)).join()},0.)).xyz);float nl_=dot(geometryNormal,sl_);if(nl_>0.)reflectedLight.directSpecular+=uSun*.7*nl_*SUNC_*min(BRDF_GGX(sl_,geometryViewDir,geometryNormal,material),vec3(6.))*sunLit(vWP+vec3(0.,.01,0.))*step(vWP.z,.8)${o.grass?'*.12':''};}}`.replace('SUNC_',SUNC));
    if(o.plank) f=f.replace('#include <map_fragment>',`#include <map_fragment>
      {vec2 g=vWP.xz/vec2(.19,1.9);g.y+=fract(sin(floor(g.x)*91.7)*437.5);float h=fract(sin(dot(floor(g),vec2(12.98,78.23)))*43758.54);diffuseColor.rgb*=.93+.13*h;diffuseColor.rgb*=mix(vec3(1.),vec3(1.02,.995,.965),fract(h*7.3));}`);
    if(o.caustic) f=f.replace('#include <map_fragment>',`#include <map_fragment>
      {vec2 q=vWP.xz*3.4;float t=uTime*.8,k=0.;for(int i=0;i<3;i++){float n=float(i)+1.;q+=vec2(sin(q.y*1.7+t*n*.6),cos(q.x*1.6-t*n*.5))*.55;k+=abs(sin(q.x+t)*cos(q.y-t*.7));}
      k=pow(clamp(1.1-k*.6,0.,1.),3.);diffuseColor.rgb*=.97+k*.26;}`);
    if(o.grass) f=f.replace('#include <map_fragment>',`#include <map_fragment>
      {float n=sin(vWP.x*.55+sin(vWP.z*.4)*1.7)*sin(vWP.z*.63+1.3);diffuseColor.rgb*=1.+.10*n;vec3 far=texture2D(map,vMapUv*.31).rgb;diffuseColor.rgb*=.62+far*1.9;}`);
    f=f.replace('#include <opaque_fragment>','if(!(outgoingLight.r+outgoingLight.g+outgoingLight.b<1e5))outgoingLight=vec3(0.);outgoingLight=clamp(outgoingLight,0.,40.);'+(/^(out|lanai|front|balc)$/.test(zone)?'':'outgoingLight*=uBoost;')+'\n#include <opaque_fragment>');
    s.fragmentShader=f;
  };
  m.customProgramCacheKey=()=>[!!b,/^(out|lanai|front|balc)$/.test(zone),JSON.stringify(o)].join();
  return m;
}
const ENV={},PB={};
const tint=(r,g,b)=>new THREE.Color(r,g,b);
// surfaces of the house: name -> settings (tile sizes were set in the model)
const SH={
 wall:{c:[.79,.755,.70],r:.85,n:'plaster_n.webp',ns:.10,nr:1.2,e:.6}, ceil:{c:[.86,.85,.82],r:.95,e:.4}, stucco:{o:{cut:1},c:[.50,.468,.42],r:.95,n:'plaster_n.webp',ns:.35,nr:2.2,e:.5},
 floor:{t:'laminate_floor_03',c:[.95,.98,.93],rm:.5,ns:.3,e:1.15,o:{planar:1,plank:1}}, oak:{t:'white_oak_veneer',c:[1,.92,.82],ns:.35}, walnut:{t:'white_oak_veneer',c:[.5,.36,.25],ns:.45},
 clad:{t:'white_oak_veneer',c:[.62,.47,.34],ns:.6}, stone:{t:'marble_01',c:[1,.98,.95],r:.2,ns:.1}, tile:{t:'marble_01',c:[.93,.89,.82],r:.5,ns:.4,o:{planar:1}},
 grass:{t:'leafy_grass',c:[.30,.58,.22],ns:.9,e:.25,o:{grass:1}}, rugm:{t:'linen',c:[.60,.545,.47],r:.98,ns:1.1,e:.15}, soil:{c:[.055,.036,.024],r:1,n:'plaster_n.webp',ns:1.5,nr:5,e:.2},
 bronze:{c:[.035,.031,.028],r:.38,m:.6}, black:{c:[.012,.012,.013],r:.12}, white:{c:[.86,.85,.82],r:.4}, steel:{c:[.55,.55,.55],r:.25,m:1}, poolt:{c:[.30,.66,.70],r:.35,e:.2,o:{caustic:1}},
 conc:{c:[.205,.197,.19],r:.9,n:'plaster_n.webp',ns:.5,nr:1.6,e:.3}, cast:{t:'marble_01',c:[.70,.66,.60],r:.85,ns:.9,e:.4}, cast2:{t:'marble_01',c:[.78,.785,.83],r:.92,ns:1,e:.3,o:{cut:1}}, cast3:{t:'marble_01',c:[.60,.60,.62],r:.92,ns:1,e:.3,o:{cut:1}}, cast4:{t:'marble_01',c:[.95,.965,1.0],r:.92,ns:1,e:.3,o:{cut:1}}, mirror:{c:[.92,.92,.92],r:.03,m:1,e:1.1,o:{noocc:1}}, timber:{t:'white_oak_veneer',c:[.56,.525,.485],ns:.6,e:.4},
 roofm:{c:[.030,.035,.045],r:.42,m:.3,e:.8}, fasc:{c:[.014,.0135,.014],r:.6,e:.5}, soff:{c:[.20,.165,.135],r:.85,e:.4}, mulch:{c:[.115,.060,.036],r:1,n:'plaster_n.webp',ns:1.6,nr:5,e:.15},
 art_b2:{map:'art_b.webp',r:.8,e:.4}, art_a:{map:'art_a.webp',r:.8,e:.4}, art_b:{map:'art_b.webp',r:.8,e:.4}
};
const cache={};
function shellMat(name,zone,lm,mx){
  const k=[name,zone,lm.uuid].join();if(cache[k])return cache[k];const d=SH[name]||(console.warn('no material',name),{c:[.6,.6,.6],r:.8});
  const m=new THREE.MeshStandardMaterial({color:d.c?tint(...d.c):0xffffff,roughness:d.r??(d.rm??1),metalness:d.m??0,lightMap:lm,lightMapIntensity:mx*Math.PI});
  const g=n=>{const t=T(n,/_d\.webp|art_/.test(n));t.flipY=false;return t};
  if(d.t){m.map=g(d.t+'_d.webp');m.normalMap=g(d.t+'_n.webp');if(d.r==null)m.roughnessMap=g(d.t+'_r.webp')}
  if(d.map)m.map=g(d.map);
  if(d.n){const t=g(d.n).clone();t.repeat.set(d.nr,d.nr);m.normalMap=t}
  if(m.normalMap)m.normalScale.set(d.ns,d.ns);
  m.side=THREE.DoubleSide;return cache[k]=lit(m,zone,{env:d.e??1,shell:1,...(d.o||{})});
}
function furnMat(name,zone,info){
  const k=['f',name,zone].join();if(cache[k])return cache[k];
  const f=info[name]||{col:[.7,.7,.7],rough:.6,metal:0};const g=n=>{const t=T(n,/diff|baseColor/i.test(n));t.flipY=false;return t};
  const m=new THREE.MeshStandardMaterial({color:f.diff?0xffffff:tint(...f.col),roughness:f.arm?1:f.rough,metalness:f.arm?1:f.metal,vertexColors:true});
  if(f.diff)m.map=g(f.diff); if(f.nor)m.normalMap=g(f.nor); if(f.arm){m.roughnessMap=m.metalnessMap=g(f.arm)}
  if(/_rough_/.test(f.arm||''))m.metalness=0,m.metalnessMap=null;
  if(f.alpha!=='OPAQUE'){m.alphaTest=.45;m.side=THREE.DoubleSide;m.alphaToCoverage=true}
  if(/_topi/.test(name)){m.color.set(/lime/.test(name)?tint(1.35,1.55,.75):tint(.98,1.26,.72));m.side=THREE.DoubleSide}
  if(/^blade/.test(name))m.side=THREE.DoubleSide;
  if(/sheer/.test(name)){m.side=THREE.DoubleSide;m.color.set(tint(.93,.91,.87))}
  if(/Boucle|Linen/.test(name)){const k='linen',r=/Boucle/.test(name)?1.25:1.6,w=n=>{const t=T(n,/_d/.test(n)).clone();t.repeat.set(r,r);t.flipY=false;return t};m.map=w(k+'_d.webp');m.normalMap=w(k+'_n.webp');m.normalScale.set(1.1,1.1)}
  if(/globe|lamp_01_glass/.test(name)){m.emissive.set(tint(1,.86,.68));m.emissiveIntensity=1.5}
  const leaf=/leaves|fern|calathea|anthurium|^blade/.test(name);
  if(/_topi|topcore/.test(name)){m.side=THREE.DoubleSide;if(/topcore/.test(name))m.color.set(tint(.012,.028,.007));m.vertexColors=false;return cache[k]=lit(m,'out',{topi:'1.2',env:.25,noocc:1})}
  return cache[k]=lit(m,zone,{vlit:1,sway:leaf&&zone==='out'?1:0,env:leaf?.45:/Boucle|Linen|sheer/.test(name)?.3:1,occ:1.6});
}
// ---------------------------------------------------------------- build
const GLOW=[],LAWN=[];let D, water, grid, sprites=[], glassM, ready=false; const P=(x,y,z)=>new V3(x,z,-y);   // model metres -> page
const Z={},UP=new Set(['balc']);let F1=3.8;const FURN={};
async function init(){
  D=await (await fetch(A+'scene.json')).json(); const sc=D.scene;
  F1=sc.Z1;for(const k in sc.uz)if(sc.uz[k][4]>1)UP.add(k);Object.assign(sc.zones,sc.uz);for(const k in sc.zones){const q=sc.zones[k];Z[k]=q;if(k!=='lanai')box[k]=new THREE.Box3(P(q[0],q[3],q[4]).min(P(q[2],q[1],q[5])),P(q[0],q[3],q[4]).max(P(q[2],q[1],q[5])))}
  box.lanai=new THREE.Box3(new V3(Z.lanai[0]-4,-.02,-Z.lanai[3]-9),new V3(Z.lanai[2]+4,Z.lanai[5],-Z.lanai[1]));
  // geometry and reflection pictures travel as text in one JSON file, so every visitor can load them
  const pack=await (await fetch(A+'geometry.json')).json(),bin=k=>Uint8Array.from(atob(pack[k]),c=>c.charCodeAt(0)).buffer;
  const hl=new RGBELoader(),parse=k=>new Promise((r,j)=>gl.parse(bin(k),'',r,j));
  await Promise.all(Object.keys(D.probes).map(async k=>{const q=hl.parse(bin('p_'+k)),t=new THREE.DataTexture(q.data,q.width,q.height,THREE.RGBAFormat,q.type);t.colorSpace=THREE.LinearSRGBColorSpace;t.flipY=true;t.needsUpdate=true;t.mapping=THREE.EquirectangularReflectionMapping;t.minFilter=t.magFilter=THREE.LinearFilter;ENV[k]=pm.fromEquirectangular(up384(t)).texture;t.dispose();const p=D.probes[k];PB[k]=P(...p)}));
  const LM={};for(const k in D.lm){const t=TL.load(A+`lm_${k}${small?'_s':''}.webp`);t.colorSpace=THREE.SRGBColorSpace;t.flipY=false;t.channel=1;t.anisotropy=4;LM[k]=t}
  const [sh,fu]=await Promise.all([parse('shell'),parse('furn')]);
  const root=o=>{while(o.parent&&o.parent.parent)o=o.parent;return o};
  sh.scene.updateMatrixWorld(true);
  sh.scene.traverse(o=>{if(!o.isMesh)return;const nm=root(o).name,mn=o.material.name.replace(/^w_/,'').replace(/\.\d+$/,'');o.matrixAutoUpdate=false;
    if(mn==='glow'){o.material=new THREE.MeshBasicMaterial({color:tint(1,.89,.75).multiplyScalar(7)});GLOW.push(o);return}
    if(mn==='glass'){o.material=glassM=glass();o.renderOrder=20;return}
    const [g,z]=nm.split('__'),lk=g.startsWith('GROUND')?'GROUND':g;const zone=z==='out'?(g==='INT'?'foyer':'out'):z;
    let zz=g==='EXTR'&&z!=='lanai'?'out':zone;if(g==='EXTR'&&mn==='black')zz='front';if(g==='INTU'&&z==='out')zz='corr';o.material=shellMat(mn,zz,LM[lk],D.lm[lk]);
  });
  S.add(sh.scene);
  // furniture
  fu.scene.updateMatrixWorld(true); const beds=[],c=new V3(),b3=new THREE.Box3();
  const names=Object.keys(D.beds), san=n=>THREE.PropertyBinding.sanitizeNodeName(n), bedOf=Object.fromEntries(names.map(n=>[san(n),D.beds[n]]));
  fu.scene.traverse(o=>{if(!o.isMesh)return;let r=o,b=null;while(r){if(bedOf[r.name]){b=bedOf[r.name];break}r=r.parent}
    if(b){beds.push([o,b]);return} o.matrixAutoUpdate=false;const z=(root(o).name.match(/^F__(\w+?)(_\d+)?$/)||[0,'out'])[1];o.material=furnMat(o.material.name,ENV[z]?z:'out',D.mats);(FURN[z]=FURN[z]||[]).push(o);if(/sheer/.test(o.material.name))o.renderOrder=5});
  const W=(q)=>new THREE.Matrix4().compose(P(q[0],q[1],q[2]),new THREE.Quaternion().setFromAxisAngle(new V3(0,1,0),q[3]),new V3(q[4],q[4],q[4]));
  for(const [o,l] of beds){const G=W(l[0]).invert().multiply(o.matrixWorld),m=new THREE.InstancedMesh(o.geometry,furnMat(o.material.name,'out',D.mats),l.length);l.forEach((q,i)=>m.setMatrixAt(i,W(q).multiply(G)));m.computeBoundingSphere();S.add(m);o.removeFromParent()}
  S.add(fu.scene);
  // sky
  const sky=new THREE.Mesh(new THREE.SphereGeometry(200,48,24,0,Math.PI*2,0,Math.PI*1200/2048),new THREE.MeshBasicMaterial({map:T('sky.webp',true,false),side:THREE.BackSide,depthWrite:false,color:tint(4,4,4)}));sky.scale.x=-1;sky.rotation.y=0;sky.renderOrder=-10;S.add(sky);S.userData.sky=sky;
  S.background=tint(.75,.9,1.15);
  doors();U.uPlotBox.value.set(-1.9,-(sc.py1+3.2),sc.xE+3.2,9.5);plants(); lawn(); pool(); telly(); base_(); walkmap(); points(); sunMap();
}
function glass(){
  const m=new THREE.MeshStandardMaterial({color:0,roughness:.03,metalness:0,transparent:true,depthWrite:false});lit(m,'out',{noocc:1});
  const prev=m.onBeforeCompile;m.onBeforeCompile=s=>{prev(s);s.fragmentShader='uniform float uGl;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`outgoingLight*=1.+uGl*26.;float F_=.04+.96*pow(1.-clamp(abs(dot(normalize(vViewPosition),normal)),0.,1.),5.);gl_FragColor=vec4(outgoingLight,clamp(F_+uGl,0.,1.));`)};
  m.customProgramCacheKey=()=>'glass';m.blending=THREE.CustomBlending;m.blendSrc=THREE.OneFactor;m.blendDst=THREE.OneMinusSrcAlphaFactor;m.premultipliedAlpha=true;return m;
}
// small room reflections are stored at half size; bring them to one size so every room shares the same shaders
let upR;function up384(t){if(t.image.width>=384)return t;if(!upR){upR={rt:[],s:new THREE.Scene(),c:new THREE.OrthographicCamera(-1,1,1,-1,0,1),m:new THREE.ShaderMaterial({uniforms:{t:{value:null}},depthTest:false,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'varying vec2 v;uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,v).rgb,1.);}'})};upR.s.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),upR.m))}
  const rt=upR.r||(upR.r=new THREE.WebGLRenderTarget(384,192,{type:THREE.HalfFloatType,depthBuffer:false}));t.mapping=THREE.UVMapping;t.needsUpdate=true;upR.m.uniforms.t.value=t;const tm=R.toneMapping;R.toneMapping=THREE.NoToneMapping;R.setRenderTarget(rt);R.render(upR.s,upR.c);R.setRenderTarget(null);R.toneMapping=tm;rt.texture.mapping=THREE.EquirectangularReflectionMapping;rt.texture.colorSpace=THREE.LinearSRGBColorSpace;return rt.texture}
// planting on the boundary: pictures rendered from full trees, turned to face the visitor
function plants(){
  const {yh,xE}=D.scene; const mats={},geo=new THREE.PlaneGeometry(1,1);geo.translate(0,.5,0);
  const mat=(k,flip)=>{const key=k+flip;if(mats[key])return mats[key];const m=new THREE.MeshBasicMaterial({map:T(k+'.webp',true,false),transparent:true,depthWrite:false,alphaTest:.02,side:THREE.DoubleSide,color:tint(4,4,4).multiplyScalar(/_E|_S/.test(k)?1:1.15)});
    m.onBeforeCompile=s=>{s.uniforms.uTime=uTime;s.vertexShader='uniform float uTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>\n{vec4 w=modelMatrix*vec4(0.,0.,0.,1.);transformed.x+=sin(uTime*.7+w.x*.8+position.y*2.)*.0035*position.y*position.y;}`)};
    return mats[key]=m};
  const tree=(k,x,y,s,dir,f)=>{const [w,h]=k==='jac'?[24.6*s,24.6*s*1115/1400]:[5.4*s,5.4*s*1059/1100];const o=new THREE.Mesh(geo,mat(`${k}_${dir}`));o.position.copy(P(x,y,-.12));o.scale.set(f?-w:w,h,1);o.userData.face=1;S.add(o);sprites.push(o)};
  const J='jac',I='isl';[[J,-7.5,-2.5,.50,'S'],[J,27.5,-2.5,.52,'E'],[I,-7.5,4,1.7,'E'],[I,27,4.5,1.7,'S']].forEach((t,i)=>tree(...t,i%2));
  [[J,-6,yh+7,.56,'E'],[I,.5,yh+4,1.75,'E'],[J,7.5,yh+8,.60,'S'],[I,14,yh+4.2,1.8,'S'],[J,21,yh+7,.58,'E'],[I,27,yh+4,1.8,'E'],[J,0,yh+15,.7,'S'],[J,14,yh+16,.72,'E'],[J,29,yh+15,.7,'S'],[I,-9,yh+5,1.7,'S'],[I,8,yh+4.6,1.5,'E'],[I,21,yh+4.8,1.6,'S'],[J,-14,yh+10,.6,'S'],[J,36,yh+9,.62,'E'],
   [J,-16,14,.58,'W'],[I,-14,22,1.8,'S'],[I,-14,5,1.7,'S'],[J,-16,-4,.55,'S'],[I,-14.5,28,1.8,'E'],[J,-19,27,.6,'S'],[J,xE+16,15,.58,'E'],[I,xE+14,23,1.7,'E'],[I,xE+14,6,1.8,'E'],[J,xE+16,-3,.55,'E'],[I,xE+14.5,29,1.8,'S'],[J,xE+18,24,.6,'E'],
   [I,3,-20.5,1.8,'S'],[J,10.5,-23,.6,'S'],[I,18,-20.5,1.8,'S'],[J,-5,-23,.6,'S'],[J,xE+6,-23,.6,'S'],[I,10,-21,1.7,'S']].forEach((t,i)=>tree(...t,i%2));
  const hedge=(x0,y0,x1,y1,dir,off)=>{const L=Math.hypot(x1-x0,y1-y0),n=Math.ceil(L/9),ux=(x1-x0)/L,uy=(y1-y0)/L;for(let i=0;i<n;i++){const o=new THREE.Mesh(geo,mat('hedge_'+dir));o.position.copy(P(x0+ux*(i*9+4.5),y0+uy*(i*9+4.5),-.08));o.rotation.y=Math.atan2(uy,ux);o.scale.set((i+off)%2?-9.01:9.01,3.4,1);o.userData.hedge=1;S.add(o);sprites.push(o)}};
  hedge(-14,yh+1.4,xE+14,yh+1.4,'S',1);hedge(-12,yh+.1,xE+12,yh+.1,'E',0);
  hedge(-10.4,-18,-10.4,yh+2,'S',0);hedge(-11.6,-18,-11.6,yh+2,'E',1);hedge(xE+10.4,-18,xE+10.4,yh+2,'E',0);hedge(xE+11.6,-18,xE+11.6,yh+2,'S',1);hedge(-12,-17,xE+12,-17,'S',0);
}
function lawn(){
  const {deck,yh,xE}=D.scene,sc_=D.scene,n=small?11000:38000,g=new THREE.BufferGeometry(),v=[],u=[];
  for(let k=0;k<4;k++){const a=k*1.7+.3,c=Math.cos(a),s=Math.sin(a),w=.006,h=.05+.022*k,l=.02+.008*k,ox=(k%2-.5)*.035,oz=((k>>1)-.5)*.035;v.push(ox-w*c,0,oz-w*s,ox+w*c,0,oz+w*s,ox+l*s,h,oz-l*c);u.push(0,0,1)}
  g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('tip',new THREE.Float32BufferAttribute(u,1));
  const m=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  m.onBeforeCompile=q=>{q.uniforms.uTime=uTime;q.vertexShader='attribute float tip;varying float vT;varying vec3 vP;uniform float uTime;\n'+q.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvT=tip;{vec4 w=instanceMatrix*vec4(transformed,1.);vP=w.xyz;transformed.x+=tip*sin(uTime*1.3+w.x*2.+w.z)*.008;}');
    q.fragmentShader='varying float vT;varying vec3 vP;\n'+q.fragmentShader.replace('#include <color_fragment>','float n_=fract(sin(dot(floor(vP.xz*14.),vec2(12.9,78.2)))*43758.5);diffuseColor.rgb=mix(vec3(.030,.058,.014),vec3(.150,.225,.060),vT)*(.75+.5*n_)*1.25;')};
  const o=new THREE.InstancedMesh(g,m,n),M=new THREE.Matrix4(),Qn=new THREE.Quaternion(),up=new V3(0,1,0);let i=0;
  const R0=(a,b)=>a+Math.random()*(b-a);
  while(i<n){let x,y;const r=Math.random();if(r<.24){y=R0(-15.4,-1.75);x=R0(12.42+(-.08-y)*.42,xE+8)}else if(r<.30){y=R0(-15.4,-1.05);x=R0(-6,.62+(-.08-y)*.42)}else if(r<.72){x=R0(deck[0]-2,deck[2]+3);y=deck[3]+Math.pow(Math.random(),1.5)*(yh-2.4-deck[3])}else if(r<.86){x=deck[0]-1.95-Math.pow(Math.random(),1.5)*4.5;y=R0(15,deck[3]+3)}else{x=deck[2]+1.55+Math.pow(Math.random(),1.5)*4.5;y=R0(14,deck[3]+3)}
    const s=R0(.7,1.35);M.compose(P(x,y,-.065),Qn.setFromAxisAngle(up,R0(0,6.28)),new V3(s,s*R0(.8,1.2),s));o.setMatrixAt(i++,M)}
  o.computeBoundingSphere();S.add(o);LAWN.push(o);
}
function pool(){
  const [x0,y0,x1,y1]=D.scene.pool; const g=new THREE.PlaneGeometry(x1-x0,y1-y0);g.rotateX(-Math.PI/2);
  const m=new THREE.MeshStandardMaterial({color:0,roughness:.04,transparent:true,depthWrite:false});lit(m,'out',{noocc:1,planar:1,water:1});const n=T('water_n.webp',false);
  const prev=m.onBeforeCompile;m.onBeforeCompile=s=>{prev(s);s.uniforms.wn={value:n};s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D wn;')
    .replace('#include <normal_fragment_maps>',`{vec2 p=vWP.xz;vec3 a=texture2D(wn,p*.17+vec2(uTime*.012,uTime*.009)).xyz*2.-1.;vec3 b=texture2D(wn,p*.31-vec2(uTime*.014,-uTime*.008)).xyz*2.-1.;vec2 q=(a.xy+b.xy)*.085;normal=normalize((viewMatrix*vec4(q.x,1.,q.y,0.)).xyz);}`)
    .replace('#include <opaque_fragment>',`float F_=.02+.98*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),5.);vec3 deep=vec3(.05,.42,.50)*.55;gl_FragColor=vec4(outgoingLight+deep*.22*(1.-F_),clamp(F_+.22,0.,1.));`)};
  m.customProgramCacheKey=()=>'water';m.blending=THREE.CustomBlending;m.blendSrc=THREE.OneFactor;m.blendDst=THREE.OneMinusSrcAlphaFactor;
  water=new THREE.Mesh(g,m);water.position.copy(P((x0+x1)/2,(y0+y1)/2,-.13));water.renderOrder=10;S.add(water);
}
// ---------------------------------------------------------------- walking: where a person fits
const CS=.06, RAD=.24; let GX0,GY0,GW,GH,ST;
function walkmap(){
  const s=D.scene,z=Z; ST=s.stair; ST.m=(ST.bx[0]+ST.ax[1])/2; GX0=-.6;GY0=-15.5;GW=Math.ceil(21.4/CS);GH=Math.ceil(43/CS);
  const mk=f=>{const g=new Uint8Array(GW*GH),h=f?s.Z1:0;
    const fill=(x0,y0,x1,y1,v)=>{const a=Math.max(0,Math.ceil((x0-GX0)/CS-.5)),b=Math.min(GW-1,Math.floor((x1-GX0)/CS-.5)),c=Math.max(0,Math.ceil((y0-GY0)/CS-.5)),d=Math.min(GH-1,Math.floor((y1-GY0)/CS-.5));for(let j=c;j<=d;j++)for(let i=a;i<=b;i++)g[j*GW+i]=v};
    const open=(q,m=0)=>fill(q[0]-m,q[1]-m,q[2]+m,q[3]+m,1);
    for(const k in z)if((z[k][4]>1)===!!f)open(z[k],.05);
    if(!f){for(const k of['kitchen','dining','great','club','foyer','lanai'])open(z[k],.13);
      open([z.kitchen[2]-.2,z.kitchen[1]-.1,z.foyer[0]+1,z.great[1]+.3]); open([z.foyer[2]-.2,z.foyer[3]-.2,z.club[2],z.club[1]]);
      const d=s.deck; open([d[0]+.3,d[1]-.1,d[2]-.3,d[3]-.3]); open([d[0]+.3,z.dining[3]+.3,z.lanai[0]+.2,d[1]+.1]);
      const p=s.pool; fill(p[0]-.35,p[1]-.35,p[2]+.35,p[3]+.35,0);
      open(s.walk); fill(1.4,-15.2,20,s.front[3]-2.4,1); open([s.front[0],s.front[3]-2.5,s.walk[2]+.4,s.front[3]-.35]);
    } else open(s.balc,.05);
    for(const [n,x0,y0,x1,y1] of (f?s.rects2:s.rects)){if(/^(lamp|modern_ceiling|tread|landing|cord)/.test(n))continue;if(!f&&/^(ral)/.test(n)&&y1<ST.y1+.2&&x0<ST.ax[1]&&y0>ST.yl-.2)continue;const e=/^(LV|KS|dining|modern|side|potted|ceramic|mid|drape|BED|TUB|WC|BASIN|bench)/.test(n)?RAD-.05:f?RAD-.02:RAD;fill(x0-e,y0-e,x1+e,y1+e,0)}
    if(!f)fill(ST.bx[0]-.1,ST.yl-.3,ST.bx[1]+.2,ST.y1+.1,0);
    const lane=f?ST.bx:ST.ax,l0=lane[0]+(f?.27:.27),l1=lane[1]-(f?.27:.36);
    fill(l0,ST.yl+.2,l1,ST.y1+.45,1); fill(ST.bx[0]+.27,ST.yl+.20,ST.ax[1]-.36,ST.y0-.13,1);
    return g};
  grid=[mk(0),mk(1)];
  // keep only what can be reached from the foyer
  const seen=[new Uint8Array(GW*GH),new Uint8Array(GW*GH)],flood=(f,c0)=>{const g=grid[f],q=[c0];seen[f][c0]=1;while(q.length){const c=q.pop();for(const o of[1,-1,GW,-GW]){const n=c+o;if(g[n]&&!seen[f][n]){seen[f][n]=1;q.push(n)}}}};
  flood(0,near(cell(s.marks.foyer),0));flood(1,near(cell([(ST.bx[0]+ST.bx[1])/2,ST.y1+.3]),1));grid=seen;
}
const onStair=(x,y)=>x>ST.bx[0]&&x<ST.ax[1]&&y<ST.y1&&y>ST.yl-.3;
const zAt=(x,y,f)=>{if(!ST||!onStair(x,y))return f?F1:y<-7?4.1*THREE.MathUtils.smoothstep(-y,7,14):0;if(y<=ST.y0)return F1/2;const t=(y-ST.y0)/(ST.y1-ST.y0);return x>ST.bx[1]?(f?F1:(1-t)*F1/2):(f?F1/2+t*F1/2:0)};
const cell=([x,y])=>Math.max(0,Math.min(GH-1,Math.floor((y-GY0)/CS)))*GW+Math.max(0,Math.min(GW-1,Math.floor((x-GX0)/CS))), pos=c=>[GX0+(c%GW+.5)*CS,GY0+(Math.floor(c/GW)+.5)*CS];
const free=(x,y,f=me.f)=>{const i=Math.floor((x-GX0)/CS),j=Math.floor((y-GY0)/CS);return i>=0&&j>=0&&i<GW&&j<GH&&grid[f][j*GW+i]===1};
function near(c,f=me.f){const g=grid[f];if(g[c])return c;const i0=c%GW,j0=Math.floor(c/GW);for(let r=1;r<200;r++){let b=-1,bd=1e9;for(let a=-r;a<=r;a++)for(const [i,j] of[[i0+a,j0-r],[i0+a,j0+r],[i0-r,j0+a],[i0+r,j0+a]])if(i>=0&&j>=0&&i<GW&&j<GH&&g[j*GW+i]){const d=(i-i0)**2+(j-j0)**2;if(d<bd)bd=d,b=j*GW+i}if(b>=0)return b}return c}
const sight=(a,b,f)=>{const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(CS*.5));for(let i=0;i<=n;i++)if(!free(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n,f))return false;return true};
let CL=[];
function clear(fz){const grid_=grid[fz];let clearD=CL[fz];if(!clearD){clearD=CL[fz]=new Uint8Array(GW*GH).fill(12);let f=[];for(let i=0;i<grid_.length;i++)if(!grid_[i])clearD[i]=0,f.push(i);for(let d=1;d<12;d++){const n=[];for(const c of f)for(const o of[1,-1,GW,-GW]){const k=c+o;if(k>=0&&k<clearD.length&&clearD[k]>d&&grid_[k])clearD[k]=d,n.push(k)}f=n}}return clearD}
function route1(a,b,fl){ // A*, prefers the middle of the room
  const clearD=clear(fl),grid_=grid[fl];
  const s=near(cell(a),fl),t=near(cell(b),fl),g=new Float64Array(GW*GH).fill(1e9),shut=new Uint8Array(GW*GH),from=new Int32Array(GW*GH).fill(-1),tx=t%GW,ty=Math.floor(t/GW),h=c=>Math.hypot(c%GW-tx,Math.floor(c/GW)-ty),H=[[h(s),s]];g[s]=0;
  const push=x=>{H.push(x);let i=H.length-1;while(i){const p=(i-1)>>1;if(H[p][0]<=H[i][0])break;[H[p],H[i]]=[H[i],H[p]];i=p}},pop=()=>{const r=H[0],l=H.pop();if(H.length){H[0]=l;let i=0;for(;;){let k=i*2+1;if(k>=H.length)break;if(k+1<H.length&&H[k+1][0]<H[k][0])k++;if(H[i][0]<=H[k][0])break;[H[i],H[k]]=[H[k],H[i]];i=k}}return r};
  while(H.length){const c=pop()[1];if(c===t)break;if(shut[c])continue;shut[c]=1;for(const [o,w] of[[1,1],[-1,1],[GW,1],[-GW,1],[GW+1,1.414],[GW-1,1.414],[-GW+1,1.414],[-GW-1,1.414]]){const n=c+o;if(!grid_[n])continue;const v=g[c]+w*(1+Math.max(0,8-clearD[n])*.16);if(v<g[n]){g[n]=v;from[n]=c;push([v+h(n),n])}}}
  if(from[t]<0&&t!==s)return null;const r=[];for(let c=t;c>=0;c=from[c]){r.push(pos(c));if(c===s)break}r.reverse();
  // string-pull, then round the corners
  if(r.length<2)r.push([r[0][0]+.001,r[0][1]]);const o=[r[0]];let i=0;while(i<r.length-1){let k=Math.min(r.length-1,i+90);while(k>i+1&&!sight(r[i],r[k],fl))k--;o.push(r[k]);i=k}
  let c=o;for(let n=0;n<3;n++){const e=[c[0]];for(let i=0;i<c.length-1;i++){const p=c[i],q=c[i+1];if(i)e.push([p[0]*.75+q[0]*.25,p[1]*.75+q[1]*.25]);if(i<c.length-2)e.push([p[0]*.25+q[0]*.75,p[1]*.25+q[1]*.75])}e.push(c[c.length-1]);c=e}
  return c.map(p=>[p[0],p[1],fl]);
}
function route(a,b,fa=me.f,fb=fa){let c;if(fa===fb)c=route1(a,b,fa);else{const m=[ST.m,(ST.yl+.2+ST.y0-.13)/2],p=route1(a,m,fa),q=route1(m,b,fb);c=p&&q?p.concat(q):null}if(!c)return null;
  const L=[0];for(let i=1;i<c.length;i++)L.push(L[i-1]+Math.max(1e-5,Math.hypot(c[i][0]-c[i-1][0],c[i][1]-c[i-1][1])));return{p:c,L,len:L[L.length-1]};
}
const along=(r,s)=>{s=Math.max(0,Math.min(r.len,s));let i=1;while(i<r.L.length-1&&r.L[i]<s)i++;const k=(s-r.L[i-1])/Math.max(1e-6,r.L[i]-r.L[i-1]),a=r.p[i-1],b=r.p[i];return[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,k<.5?a[2]:b[2]]};
// ---------------------------------------------------------------- visitor
const EYE=1.62, me={x:0,y:0,z:0,f:0,vx:0,vy:0,yaw:0,pitch:0,ty:0,tp:0,bob:0}, keys={}; let go=null,tour=null,stick=[0,0];
const U1=3.803,VIEWS={ // where to stand, what to look at (model metres), f = floor
  front:{n:'Front',f:0,a:[9.35,-13.6],l:[9.4,0,1.55]}, foyer:{n:'Foyer',f:0,a:[10.2,2.9],l:[11.1,12.5,1.45]}, great:{n:'Great room',f:0,a:[8.2,7.6],l:[12.3,12.6,1.2]}, kitchen:{n:'Kitchen',f:0,a:[8.0,11.9],l:[4.6,7.9,1.05]}, dining:{n:'Dining room',f:0,a:[7.7,12.9],l:[4.2,16.6,1.2]}, club:{n:'Club room',f:0,a:[15.3,13.3],l:[17.4,9.6,.95]}, study:{n:'Study / bed 5',f:0,a:[14.6,4.75],l:[16.9,1.0,1.0]}, lanai:{n:'Terrace',f:0,a:[8.9,17.4],l:[16.5,15.6,1.1]}, pool:{n:'Pool',f:0,a:[3.2,25.9],l:[12.4,16.4,2.2]},
  loft:{n:'Loft',f:1,a:[8.35,7.35],l:[11.9,13.2,U1+1.15]}, bed1:{n:'Bedroom 1',f:1,a:[13.9,12.9],l:[17.6,15.9,U1+.95]}, wic:{n:'Wardrobe',f:1,a:[14.95,10.6],l:[12.9,10.55,U1+1.55]}, bath1:{n:'Bath 1',f:1,a:[15.0,6.2],l:[16.6,1.4,U1+1.0]}, bed2:{n:'Bedroom 2',f:1,a:[4.0,13.3],l:[1.2,15.2,U1+.95]}, bed3:{n:'Bedroom 3',f:1,a:[4.1,4.1],l:[.9,1.9,U1+.95]}, bed4:{n:'Bedroom 4',f:1,a:[5.3,4.1],l:[8.6,2.0,U1+.95]}, balc:{n:'Balcony',f:1,a:[8.6,15.7],l:[13.4,26,.6]}
};
const yawTo=(x,y,l)=>Math.atan2(-(l[0]-x),(l[1]-y)), pitchTo=(x,y,l,h=me.f*F1)=>Math.atan2(l[2]-EYE-h,Math.hypot(l[0]-x,l[1]-y)), wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
function walkTo(b,look,speed=1.55,cb,fb=me.f){const r=route([me.x,me.y],b,me.f,fb);if(!r)return;go={r,s:0,v:0,look,speed,cb,yaw0:me.ty}}
function goView(k,speed,cb){const v=VIEWS[k];if(speed==null){const r=route([me.x,me.y],v.a,me.f,v.f);speed=r?Math.max(2.3,Math.min(4.6,r.len*.26)):2.3}walkTo(v.a,v.l,speed,cb,v.f);mark(k);tabs(v.f)}
function mark(k){document.querySelectorAll('[data-v]').forEach(b=>{const on=b.dataset.v===k;b.setAttribute('aria-current',on?'true':'false');if(on&&b.scrollIntoViewIfNeeded)b.scrollIntoViewIfNeeded();});cur=k;if(k&&ready&&!Q.has('embed')){try{history.replaceState(null,'',location.pathname+location.search+'#'+k)}catch(e){}}}let cur='';
function startTour(){const seq=['foyer','great','kitchen','dining','lanai','pool','loft','bed1','bath1','bed3','foyer'];let i=0;tour=true;$('#tour').textContent='Stop the tour';$('#tour').setAttribute('aria-pressed','true');const nx=()=>{if(!tour)return;if(i>=seq.length)return stopTour();goView(seq[i++],1.5,()=>{tour=setTimeout(nx,2100)})};nx()}
function stopTour(){if(tour&&tour!==true)clearTimeout(tour);tour=null;$('#tour').textContent='Guided tour';$('#tour').setAttribute('aria-pressed','false')}
const damp=(a,b,l,dt)=>a+(b-a)*(1-Math.exp(-l*dt));
function step(dt){
  let fx=0,fy=0; const run=keys.ShiftLeft||keys.ShiftRight;
  const f=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)+stick[1], s=(keys.KeyD?1:0)-(keys.KeyA?1:0)+stick[0], t=(keys.ArrowLeft?1:0)-(keys.ArrowRight?1:0);
  if(t){me.ty+=t*1.5*dt} if((f||s)&&!model.on){if(go){go=null;stopTour();mark('')}const n=Math.max(1,Math.hypot(f,s)),sp=(run?3.2:1.75);fx=(-Math.sin(me.yaw)*f+Math.cos(me.yaw)*s)/n*sp;fy=(Math.cos(me.yaw)*f+Math.sin(me.yaw)*s)/n*sp}
  if(go){const g=go,left=g.r.len-g.s;g.v=damp(g.v,Math.min(g.speed,Math.max(.12,left*1.15)),2.6,dt);g.s+=g.v*dt;const p=along(g.r,g.s);me.vx=(p[0]-me.x)/Math.max(dt,1e-3);me.vy=(p[1]-me.y)/Math.max(dt,1e-3);me.x=p[0];me.y=p[1];me.f=p[2];
    const ah=along(g.r,g.s+1.7),d=Math.hypot(ah[0]-me.x,ah[1]-me.y);
    if(g.look||left>.8){let ya=d>.25?Math.atan2(-(ah[0]-me.x),ah[1]-me.y):me.ty,pi=-.03+Math.atan2(zAt(ah[0],ah[1],ah[2])-zAt(me.x,me.y,me.f),Math.max(.6,d))*.55;if(g.look){const k=THREE.MathUtils.smoothstep(2.6-left,0,2.6);const yl=yawTo(me.x,me.y,g.look),pl=pitchTo(me.x,me.y,g.look,me.z);ya=ya+wrap(yl-ya)*k;pi=pi+(pl-pi)*k}
      if(!drag){const e=wrap(ya-me.ty);me.ty+=THREE.MathUtils.clamp(e*1.8,-.95,.95)*dt*Math.min(1,.3+g.s);me.tp=damp(me.tp,pi,1.6,dt)}}
    if(left<.015){if(!g.look||Math.abs(wrap(yawTo(me.x,me.y,g.look)-me.ty))<.02||g.end>2.5){go=null;me.vx=me.vy=0;g.cb&&g.cb()}else g.end=(g.end||0)+dt}
  }else{me.vx=damp(me.vx,fx,7,dt);me.vy=damp(me.vy,fy,7,dt);const nx=me.x+me.vx*dt,ny=me.y+me.vy*dt;if(free(nx,ny))me.x=nx,me.y=ny;else if(free(nx,me.y))me.x=nx,me.vy=0;else if(free(me.x,ny))me.y=ny,me.vx=0;else me.vx=me.vy=0}
  if(!go&&onStair(me.x,me.y)&&me.y<ST.y0)me.f=me.x<ST.m?1:0;const zt=zAt(me.x,me.y,me.f);me.z=Math.abs(zt-me.z)>1.5?zt:damp(me.z,zt,14,dt);if(me.f!==tabF&&!onStair(me.x,me.y))tabs(me.f);
  me.tp=THREE.MathUtils.clamp(me.tp,-1.15,1.1);me.yaw+=wrap(me.ty-me.yaw)*(1-Math.exp(-11*dt));me.pitch=damp(me.pitch,me.tp,11,dt);
  place();
}
let expo=0;
const EX=Object.assign({great:1.4,kitchen:1.5,dining:1.32,club:1.42,foyer:1.45,lanai:.36,out:-.06,front:-.38,balc:.35,study:1.05,hall0:1.6,powder:1.6,bath5:1.6,loft:.75,corr:1.45,bed1:.75,bath1:1.05,bed2:.78,bed3:.78,bed4:.8,wic1:1.6,wic2:1.6,hall1:1.6,hall2:1.6,bath2:1.6,bath3:1.5,bath4:1.75,laundry:1.7,ent3:1.6,ent4:1.6},CFG.exposure||{});
const outside=()=>me.f?(me.y>Z.loft[3]&&me.x>Z.bath2[2]&&me.x<Z.bed1[0]?'balc':''):me.y<Z.foyer[1]-.1||me.x<1.8&&me.y<3?'front':me.y>(me.x<Z.lanai[0]?Z.dining[3]:Z.lanai[1])?'rear':'';
function wantExpo(){let w=0,s=0;const up=me.z>F1*.5,add=(e,k)=>{w+=k;s+=e*k};for(const k in Z){const q=Z[k];if((q[4]>1)!==up&&k!=='foyer')continue;const dx=Math.max(q[0]-me.x,0,me.x-q[2]),dy=Math.max(q[1]-me.y,0,me.y-q[3]),d=Math.hypot(dx,dy);add(EX[k]??1.4,Math.exp(-d*2.4))}
  if(up){const yo=me.y-Z.loft[3];if(me.x>Z.bath2[2]-.1&&me.x<Z.bed1[0]+.1&&yo>0)add(EX.balc,7*(1-Math.exp(-yo*1.6)));let e=s/w;if(yo<0&&yo>-6&&me.x>Z.loft[0])e-=.35*Math.max(0,Math.cos(me.yaw))*Math.max(0,1+yo/6);return e}
  const yf=Z.foyer[1]-me.y;if(yf>0)add(EX.front,8*(1-Math.exp(-yf*1.1)));
  const yo=me.y-(me.x<Z.lanai[0]?Z.dining[3]:Z.lanai[3]);add(EX.out,yo>0?6*(1-Math.exp(-yo*.9)):0);let e=s/w;
  if(me.y<Z.lanai[1]&&me.y>Z.foyer[3]){const c=Math.cos(me.yaw),q=Math.max(0,1-(Z.lanai[1]-me.y)/5)*Math.max(0,c);e-=q*.45}return e}
function place(dt=0){cam.position.copy(P(me.x,me.y,me.z+EYE));cam.rotation.set(me.pitch,me.yaw,0,'YXZ')}
function face(){for(const o of sprites)if(o.userData.face)o.rotation.y=Math.atan2(cam.position.x-o.position.x,cam.position.z-o.position.z);
  sprites.forEach(o=>{o.userData.d=o.position.distanceToSquared(cam.position)+(o.userData.hedge?-4000:0)});[...sprites].sort((a,b)=>b.userData.d-a.userData.d).forEach((o,i)=>o.renderOrder=-5+i*.01);
  const o_=outside();if(glassM){const e=o_==='front'?ENV.front:o_?ENV.out:me.f?ENV.loft:ENV.great;if(glassM.envMap!==e){glassM.envMap=e;glassM.envMapIntensity=o_?1:.8}U.uGl.value+=((o_&&o_!=='balc'?.20:.03)-U.uGl.value)*.12}
  // draw only the furniture that can be seen from here
  const up=me.z>F1*.45;for(const k in FURN){const u=UP.has(k);let v=true;if(!(model.k>.02)){if(o_==='front')v=/^(study|foyer|great|bed3|bed4|corr|loft|out)$/.test(k);else if(o_==='rear')v=/^(great|dining|kitchen|club|lanai|out|loft|bed1|bed2|balc)$/.test(k);else if(up)v=u||/^(foyer|great|out|lanai)$/.test(k);else v=!u||(/^(corr|loft)$/.test(k)&&me.y<8.2)}else v=model.f===1||!u;for(const m of FURN[k])m.visible=v}
}
// ---------------------------------------------------------------- points to stand on
let walls=null;const seen2=(a,b,f)=>{const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(CS*1.4));for(let i=1;i<n;i++){const x=a[0]+(b[0]-a[0])*i/n,y=a[1]+(b[1]-a[1])*i/n,c=Math.floor((y-GY0)/CS)*GW+Math.floor((x-GX0)/CS);if(walls[f][c])return false}return true};
const PTS=[],ptGeo=new THREE.RingGeometry(.13,.17,40).rotateX(-Math.PI/2),dotGeo=new THREE.CircleGeometry(.075,28).rotateX(-Math.PI/2),upGeo=new THREE.CircleGeometry(.10,3,Math.PI/2).rotateX(-Math.PI/2);
function points(){
  const s=D.scene;walls=[s.rects,s.rects2].map(l=>{const w=new Uint8Array(GW*GH);for(const [n,x0,y0,x1,y1] of l)if(/^(W_|col|spine|media|U_|gdoor|stc)/.test(n))for(let j=Math.max(0,Math.floor((y0-GY0)/CS));j<Math.min(GH,(y1-GY0)/CS);j++)for(let i=Math.max(0,Math.floor((x0-GX0)/CS));i<Math.min(GW,(x1-GX0)/CS);i++)w[j*GW+i]=1;return w});
  const mk=(g,x,y,z)=>{const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:tint(3,2.9,2.7),transparent:true,opacity:0,depthWrite:false}));m.position.copy(P(x,y,z+.024));m.renderOrder=25;S.add(m);return m};
  const xb=(ST.bx[0]+ST.bx[1])/2,xa=(ST.ax[0]+ST.ax[1])/2,sp=[[xa-.05,ST.y1+.42,0,[xb,ST.y1+.75,1]],[xb,ST.y1+.42,1,[xa,ST.y1+.75,0]]];
  for(const [x,y,f,to] of sp){const n=pos(near(cell([x,y]),f)),d=mk(upGeo,n[0],n[1],f*F1);d.rotation.y=Math.PI;PTS.push({x:n[0],y:n[1],f,to,r:mk(ptGeo,n[0],n[1],f*F1),d,o:0})}
  for(const f of[0,1]){const cl=clear(f),g=grid[f],c=[];for(const k in VIEWS)if(VIEWS[k].f===f)c.push([...VIEWS[k].a,9]);
    for(let j=3;j<GH;j+=4)for(let i=3;i<GW;i+=4){const q=j*GW+i;if(g[q]&&cl[q]>=(f?4:6)){const p=pos(q);if(!onStair(p[0],p[1]))c.push([...p,cl[q]])}}
    c.sort((a,b)=>b[2]-a[2]);
    for(const p of c){const n=pos(near(cell(p),f)),far=f?1.55:n[1]>18.5?2.7:n[1]<1?3:1.75;if(PTS.some(q=>q.f===f&&Math.hypot(q.x-n[0],q.y-n[1])<(q.to?1.0:far)))continue;PTS.push({x:n[0],y:n[1],f,r:mk(ptGeo,n[0],n[1],f*F1),d:mk(dotGeo,n[0],n[1],f*F1),o:0})}}
}
let hover=null,mouse=null,ptT=0;
function drawPoints(dt){
  ptT-=dt;const look=ptT<=0;if(look)ptT=.12;const e=1/2**expo;
  for(const p of PTS){const dx=p.x-me.x,dy=p.y-me.y,d=Math.hypot(dx,dy);
    if(look)p.see=model.on?(p.f===model.f&&(p.y>1||p.f)?1:0):(p.f===me.f&&d>.75&&d<10.5&&seen2([me.x,me.y],[p.x,p.y],me.f))?1:0;
    const want=(go&&!model.on?.12:1)*p.see*(model.on?1:THREE.MathUtils.clamp(1.25-d/11,.25,1));p.o=damp(p.o,want,6,dt);const h=hover===p,s=(model.on?2.1:1+Math.min(1.1,d*.07))*(h?1.28:1);
    p.r.scale.setScalar(damp(p.r.scale.x,p.to?s*1.35:s,10,dt));p.d.scale.copy(p.r.scale);p.r.visible=p.d.visible=p.o>.02;p.r.material.opacity=p.o*.9;p.d.material.opacity=p.o*(h?.95:.42);const l=(model.on?2.2:1.15)*e;p.r.material.color.setRGB(l,l*.98,l*.94);p.d.material.color.copy(p.r.material.color)}
  const fz=(model.on?model.f:me.f);if(mouse&&!drag&&!locked&&!soft){const f=floorAt(mouse.x,mouse.y);hover=null;if(f){let b=.55;for(const p of PTS){if(p.o<.1)continue;const d=Math.hypot(p.x-f[0],p.y-f[1])/(model.on?1.8:1);if(d<b)b=d,hover=p}}
    const near_=f&&!hover&&!model.on&&true;cursor.visible=!!(near_&&free(f[0],f[1]));if(cursor.visible){cursor.position.copy(P(f[0],f[1],(f[1]<-7&&!me.f?0:zAt(f[0],f[1],me.f))+.02));const l=1.1*e;cursor.material.color.setRGB(l,l,l)}el.style.cursor=hover||cursor.visible?'pointer':'grab'}else{cursor.visible=false}
}
const cursor=new THREE.Mesh(new THREE.RingGeometry(.10,.118,36).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({transparent:true,opacity:.55,depthWrite:false}));cursor.renderOrder=26;cursor.visible=false;S.add(cursor);
function floorAt(px,py){ray.setFromCamera(new THREE.Vector2(px/innerWidth*2-1,-py/innerHeight*2+1),cam);const r=ray.ray;if(r.direction.y>-.03)return null;const k=((model.on?model.f:me.f)*F1-r.origin.y)/r.direction.y;if(k<0)return null;if(k>(model.on?90:16))return null;return[r.origin.x+r.direction.x*k,-(r.origin.z+r.direction.z*k)]}
// ---------------------------------------------------------------- cutaway model, seen from above
const model={f:0,on:false,k:0,yaw:-.62,pitch:.98,dist:29,ty:-.62,tp:.98,td:29};
const qa=new THREE.Quaternion(),qb=new THREE.Quaternion(),va=new V3(),vb=new V3(),mid=new V3();
function setModel(v){model.on=v;if(v){model.f=me.f;tabs(me.f);stopTour();go=null;unlock();softOff();hint(false);mark('')}document.body.classList.toggle('model',v);$('#model').setAttribute('aria-pressed',v);$('#model span').textContent=v?'Back inside':'3D model'}
function modelCam(dt){
  model.k=damp(model.k,model.on?1:0,model.on?2.6:3.2,dt);if(!model.on&&model.k<.004)model.k=0;if(model.on&&model.k>.998)model.k=1;
  const k=model.k;U.uClip.value=k===0?99:THREE.MathUtils.lerp(9.6,(model.cl=damp(model.cl??2.38,model.f?F1+2.38:2.38,4,dt)),Math.min(1,k*2.4));U.uPlot.value=k>.35?1:0;U.uBoost.value=1+k*1.15;slab.visible=k>.02;
  const show=k<.35;for(const o of sprites)o.visible=show;S.userData.sky.visible=show;for(const o of LAWN)o.visible=show;for(const o of GLOW)o.visible=k<.12;
  for(const o of ROOF)o.visible=k<.3; TV&&(TV.visible=true);
  if(!k)return;model.yaw+=wrap(model.ty-model.yaw)*(1-Math.exp(-9*dt));model.pitch=damp(model.pitch,model.tp,9,dt);model.dist=damp(model.dist,model.td,7,dt);
  mid.copy(P(9.6,12.2,(model.cl??2.38)-2.38));mid.x+=Math.sin(model.yaw)*1.9;mid.z+=Math.cos(model.yaw)*1.9;const d=model.dist*(cam.aspect<1?1.75:cam.aspect<1.4?1.2:1);vb.set(Math.sin(model.yaw)*Math.cos(model.pitch),Math.sin(model.pitch),Math.cos(model.yaw)*Math.cos(model.pitch)).multiplyScalar(d).add(mid);
  va.copy(cam.position);qa.copy(cam.quaternion);cam.position.copy(vb);cam.up.set(0,1,0);cam.lookAt(mid);qb.copy(cam.quaternion);const e=k*k*(3-2*k);cam.position.lerpVectors(va,vb,e);cam.quaternion.slerpQuaternions(qa,qb,e);
}
const ROOF=[];
let slab={};function base_(){const X=x=>(x-108)*D.scene.px.S,Y=y=>(870-y)*D.scene.px.S,g=new THREE.PlaneGeometry(X(728)-X(108),Y(303)-Y(868)+1.1).rotateX(-Math.PI/2);slab=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:tint(.30,.285,.26)}));slab.position.copy(P((X(728)+X(108))/2,(Y(303)+Y(868)-1.1)/2,-.135));slab.visible=false;S.add(slab)}
// ---------------------------------------------------------------- front doors: closed in the picture, they open as you walk up
const DOOR=[];let dk=0;
function doors(){const s=D.scene.px.S,X=x=>(x-108)*s,y=(870-806)*s,x0=X(434)+.05,x1=X(486)-.05,w=(x1-x0)/2-.004,H=2.93,fr=lit(new THREE.MeshStandardMaterial({color:tint(.035,.031,.028),roughness:.38,metalness:.6}),'foyer',{fixed:'.35,.34,.33'}),st=lit(new THREE.MeshStandardMaterial({color:tint(.55,.55,.55),roughness:.25,metalness:1}),'foyer',{fixed:'.3,.3,.3'});
  for(const q of[0,1]){const g=new THREE.Group(),sg=q?-1:1,b=(x,z,a,c,d,m)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(a,c,d),m);o.position.set(sg*x,z,0);g.add(o);return o};
    b(.045,H/2,.09,H-.02,.055,fr);b(w-.045,H/2,.09,H-.02,.055,fr);b(w/2,.08,w,.13,.055,fr);b(w/2,H-.075,w,.13,.055,fr);const gl=b(w/2,H/2,w-.18,H-.26,.012,glassM);gl.renderOrder=21;for(const k of[-1,1]){b(w-.10,1.32,.022,.95,.022,st).position.z=k*.06;b(w-.10,1.72,.018,.018,.06,st).position.z=k*.035;b(w-.10,.92,.018,.018,.06,st).position.z=k*.035}
    g.position.copy(P(q?x1:x0,y,0));g.userData.sg=sg;S.add(g);DOOR.push(g)}}
function swing(dt){const d=Math.hypot(me.x-(D.scene.walk[0]+D.scene.walk[2])/2+.1,me.y-1.9),want=model.on||(me.f===0&&d<3.9)?1:0;dk=damp(dk,want,3.2,dt);const e=dk*dk*(3-2*dk);for(const g of DOOR)g.rotation.y=g.userData.sg*e*1.5}
// ---------------------------------------------------------------- television, switched on
let TV=null;function telly(){const t=T('tv.webp',true,false);const X=x=>(x-108)*D.scene.px.S,Y=y=>(870-y)*D.scene.px.S;
  const m=lit(new THREE.MeshStandardMaterial({color:0x050505,roughness:.12,emissiveMap:t,emissive:0xffffff,emissiveIntensity:.42}),'great');TV=new THREE.Mesh(new THREE.PlaneGeometry(1.84,1.01),m);TV.position.copy(P(X(577)-.464,Y(508),1.585));TV.rotation.y=-Math.PI/2;S.add(TV);
  const q=D.scene.rects2.find(r=>r[0].startsWith('tv')&&r[1]>Z.loft[0]-.1&&r[3]<Z.loft[2]&&r[2]>Z.loft[1]);if(q){const n=new THREE.Mesh(new THREE.PlaneGeometry(1.84,1.02),lit(m.clone(),'loft'));n.position.copy(P(q[3]+.004,(q[2]+q[4])/2,F1+1.45));n.rotation.y=Math.PI/2;S.add(n)}}
// ---------------------------------------------------------------- one sharp shadow map for the sun, used by glints and light shafts
function sunMap(){
  const N=small?2048:4096,rt=new THREE.WebGLRenderTarget(N,N,{depthTexture:new THREE.DepthTexture(N,N,THREE.UnsignedIntType),minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}),c=new THREE.OrthographicCamera(-19,19,19,-19,1,100),t0=new V3(9.4,1.5,-13);
  c.position.copy(SUN).multiplyScalar(45).add(t0);c.lookAt(t0);c.updateMatrixWorld();c.updateProjectionMatrix();
  const off=[];S.traverse(o=>{if(o.isMesh&&(o.material===glassM||o.material.isMeshBasicMaterial||o===water||o.isInstancedMesh)&&o.visible){o.visible=false;off.push(o)}});
  const bg=S.background;S.background=null;S.overrideMaterial=new THREE.MeshDepthMaterial({side:THREE.DoubleSide});R.setRenderTarget(rt);R.clear();R.render(S,c);R.setRenderTarget(null);S.overrideMaterial=null;S.background=bg;off.forEach(o=>o.visible=true);
  U.sunMap.value=rt.depthTexture;U.sunM.value.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
}
// ---------------------------------------------------------------- mirror image of the house for polished floors and water
let mrt,mcam=new THREE.PerspectiveCamera(),MIR=[];const mpl=new THREE.Plane(),mv4=new THREE.Vector4(),mq=new THREE.Vector4();
function mirror(){
  if(!QL.refl||model.k>.02||me.pitch>.62||onStair(me.x,me.y)){U.uRefl.value=0;return}
  const mh=me.f&&outside()!=='balc'?F1:0;U.uMirY.value=mh;
  const w=Math.round(innerWidth*PR*.45),h=Math.round(innerHeight*PR*.45);if(!mrt)mrt=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});else if(mrt.width!==w||mrt.height!==h)mrt.setSize(w,h);
  cam.updateMatrixWorld();mcam.fov=cam.fov;mcam.aspect=cam.aspect;mcam.near=cam.near;mcam.far=cam.far;mcam.position.set(cam.position.x,2*mh-cam.position.y,cam.position.z);
  va.set(0,0,-1).applyQuaternion(cam.quaternion);va.y*=-1;vb.set(0,1,0).applyQuaternion(cam.quaternion);vb.y*=-1;mcam.up.copy(vb);mcam.lookAt(mid.copy(mcam.position).add(va));mcam.updateMatrixWorld();mcam.projectionMatrix.copy(cam.projectionMatrix);
  U.reflM.value.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(mcam.projectionMatrix).multiply(mcam.matrixWorldInverse);
  // clip everything under the floor
  mpl.setFromNormalAndCoplanarPoint(new V3(0,1,0),new V3(0,mh+.002,0)).applyMatrix4(mcam.matrixWorldInverse);mv4.set(mpl.normal.x,mpl.normal.y,mpl.normal.z,mpl.constant);const p=mcam.projectionMatrix,e=p.elements;mq.set((Math.sign(mv4.x)+e[8])/e[0],(Math.sign(mv4.y)+e[9])/e[5],-1,(1+e[10])/e[14]);mv4.multiplyScalar(2/mv4.dot(mq));e[2]=mv4.x;e[6]=mv4.y;e[10]=mv4.z+1;e[14]=mv4.w;mcam.projectionMatrixInverse.copy(p).invert();
  U.uRefl.value=0;const off=[];for(const o of MIR)if(o.visible){o.visible=false;off.push(o)}
  U.refl.value=null;R.setRenderTarget(mrt);R.render(S,mcam);R.setRenderTarget(null);off.forEach(o=>o.visible=true);U.refl.value=mrt.texture;U.uRefl.value=1;
}
// ---------------------------------------------------------------- sunlight in the air
const vol={};
class Shafts{constructor(){this.enabled=true;this.needsSwap=false;this.clear=false;this.renderToScreen=false;
    const v='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
    this.m=new THREE.ShaderMaterial({uniforms:{d:{value:null},ip:{value:new THREE.Matrix4()},iv:{value:new THREE.Matrix4()},cp:{value:new V3()},t:uTime,sunMap:U.sunMap,sunM:U.sunM},vertexShader:v,depthTest:false,depthWrite:false,fragmentShader:`varying vec2 v;uniform sampler2D d;uniform mat4 ip,iv;uniform vec3 cp;uniform float t;${SUNFN}
      float inb(vec3 p,vec3 a,vec3 b){vec3 q=smoothstep(a-.35,a+.1,p)*(1.-smoothstep(b-.1,b+.35,p));return q.x*q.y*q.z;}
      void main(){float z=texture2D(d,v).x;vec4 q=iv*(ip*vec4(vec3(v,z)*2.-1.,1.));vec3 e=q.xyz/q.w;vec3 r=e-cp;float L=min(length(r),19.);r=normalize(r);
        float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));float s=0.,st=L/30.;
        for(int i=0;i<30;i++){vec3 p=cp+r*st*(float(i)+j);float a=max(max(inb(p,vec3(1.8,0.,-17.),vec3(18.5,3.3,-1.9)),.8*inb(p,vec3(.2,3.8,-18.5),vec3(18.5,8.,-.5))),.35*inb(p,vec3(7.6,0.,-18.5),vec3(18.6,3.1,-14.1)));if(a>.01)s+=a*sunLit(p);}
        float c=dot(r,${"vec3("+SUN.toArray().map(x=>x.toFixed(4)).join()+")"});float g=.55,ph=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5);
        gl_FragColor=vec4(vec3(1.,.90,.74)*s*st*(.03+ph)*.015,1.);}`});
    this.b=new THREE.ShaderMaterial({uniforms:{x:{value:null},s:{value:new THREE.Vector2()}},vertexShader:v,depthTest:false,depthWrite:false,transparent:true,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,fragmentShader:`varying vec2 v;uniform sampler2D x;uniform vec2 s;void main(){vec3 c=vec3(0.);for(int i=-2;i<3;i++)for(int j=-2;j<3;j++)c+=texture2D(x,v+vec2(i,j)*s*1.5).rgb;gl_FragColor=vec4(c/25.,0.);}`});
    this.q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.m);this.q.frustumCulled=false;this.c=new THREE.OrthographicCamera(-1,1,1,-1,0,1);this.rt=new THREE.WebGLRenderTarget(2,2,{type:THREE.HalfFloatType,depthBuffer:false})}
  setSize(w,h){this.w=Math.max(2,w>>1);this.h=Math.max(2,h>>1);this.rt.setSize(this.w,this.h);this.b.uniforms.s.value.set(1/this.w,1/this.h)}
  dispose(){}
  render(r,wb,rb){if(!QL.vol||model.k>.02||outside()==='front')return;const u=this.m.uniforms;u.d.value=rb.depthTexture;u.ip.value.copy(cam.projectionMatrixInverse);u.iv.value.copy(cam.matrixWorld);u.cp.value.copy(cam.position);const a=r.autoClear;r.autoClear=false;
    this.q.material=this.m;r.setRenderTarget(this.rt);r.render(this.q,this.c);this.b.uniforms.x.value=this.rt.texture;this.q.material=this.b;r.setRenderTarget(rb);r.render(this.q,this.c);r.autoClear=a}}
const QL={refl:!small,vol:!small};
// ---------------------------------------------------------------- picture
let comp,bloom,rt;
function pipeline(){rt=new THREE.WebGLRenderTarget(innerWidth*PR,innerHeight*PR,{type:THREE.HalfFloatType,samples:small?2:4,depthTexture:new THREE.DepthTexture(innerWidth*PR,innerHeight*PR,THREE.UnsignedIntType)});comp=new EffectComposer(R,rt);comp.setPixelRatio(PR);comp.setSize(innerWidth,innerHeight);comp.addPass(new RenderPass(S,cam));comp.addPass(new Shafts());S.traverse(o=>{if(!o.isMesh)return;if(o===water||o.isInstancedMesh||o===cursor||o===ring||PTS.some(p=>p.r===o||p.d===o))MIR.push(o);else for(const k in cache)if(cache[k]===o.material&&/^(floor|tile),/.test(k))MIR.push(o)});bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth/2,innerHeight/2),.16,.75,1);comp.addPass(bloom);comp.addPass(new OutputPass());
  comp.addPass(new ShaderPass({uniforms:{tDiffuse:{value:null}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v;uniform sampler2D tDiffuse;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){vec3 c=texture2D(tDiffuse,v).rgb;c=clamp(c,0.,1.);vec3 s=c*c*(3.-2.*c);c=mix(c,s,.40);float l=dot(c,vec3(.2126,.7152,.0722));vec3 sh=vec3(.985,1.,1.022),hi=vec3(1.018,1.002,.975);c*=mix(sh,hi,smoothstep(.12,.75,l));c=mix(vec3(l),c,1.10+.10*(1.-smoothstep(.55,.95,l)));vec2 e=v-.5;c*=1.-.16*smoothstep(.28,.78,length(e*vec2(1.,.86)));c+=(h(gl_FragCoord.xy)-.5)/255.;gl_FragColor=vec4(c,1.);}`}))}
function size(){cam.aspect=innerWidth/innerHeight;cam.fov=cam.aspect<1?78:cam.aspect<1.5?68:62;cam.updateProjectionMatrix();R.setPixelRatio(PR);R.setSize(innerWidth,innerHeight);if(comp){comp.setPixelRatio(PR);comp.setSize(innerWidth,innerHeight)}}
function draw(){const e=2**expo;R.info.reset();mirror();R.toneMappingExposure=e;if(bloom){bloom.threshold=2.1/e}face();comp.render()}
let last=0,slow=0,fast=0;
function loop(t){requestAnimationFrame(loop);const raw=(t-last)/1000,dt=Math.min(.05,raw);last=t;if(document.hidden)return;uTime.value+=reduce?0:dt;pad2(dt);step(dt);modelCam(dt);swing(dt);expo=damp(expo,model.on?.55:wantExpo(),model.on||model.k?3:Math.abs(wantExpo()-expo)>.5?3.4:1.7,dt);drawPoints(dt);mini();draw();
  if(raw>.0215&&raw<.5)slow++;else slow=Math.max(0,slow-1);if(slow>70){slow=0;if(QL.vol)QL.vol=false;else if(PR>1.3){PR=Math.max(1.25,PR*.8);size()}else if(QL.refl)QL.refl=false;else if(PR>.8){PR=Math.max(.75,PR*.82);size()}}}
// ---------------------------------------------------------------- input
let drag=null;const el=R.domElement,ray=new THREE.Raycaster();
el.addEventListener('pointerdown',e=>{if(!ready||locked)return;el.setPointerCapture(e.pointerId);if(drag)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,m:0,t:performance.now()};hint(false)});
el.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y,k=.0032*(touch?1.35:1);drag.m+=Math.abs(dx)+Math.abs(dy);drag.x=e.clientX;drag.y=e.clientY;if(model.on){model.ty-=dx*.006;model.tp=THREE.MathUtils.clamp(model.tp+dy*.005,.32,1.5);return}if(drag.m>5){me.ty+=dx*k;me.tp+=dy*k*.85;if(go&&go.look&&!tour)go.look=null}});
const up=e=>{if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;if(d.m<7&&performance.now()-d.t<450&&e.type==='pointerup'){tap(e.clientX,e.clientY)}};
el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
function tap(px,py){const f=floorAt(px,py);if(!f)return;let b=.6,h=null;for(const p of PTS)if(p.o>.1){const d=Math.hypot(p.x-f[0],p.y-f[1])/(model.on?2:1);if(d<b)b=d,h=p}
  const fl=model.on?model.f:me.f,c=h?[h.x,h.y]:pos(near(cell(f),fl));
  if(model.on){jump(c,fl);setModel(false);return}stopTour();mark('');if(h&&h.to){walkTo(h.to,null,1.9,null,h.to[2]);spot(c);return}walkTo(c,null,2.1);spot(c)}
function jump(c,f=me.f){go=null;me.vx=me.vy=0;me.f=f;let best=null,bd=1e9;for(const k in VIEWS){const v=VIEWS[k],d=Math.hypot(v.a[0]-c[0],v.a[1]-c[1]);if(v.f===f&&d<bd)bd=d,best=v}me.x=c[0];me.y=c[1];me.z=zAt(c[0],c[1],f);me.yaw=me.ty=yawTo(c[0],c[1],best.l);me.pitch=me.tp=-.04;expo=wantExpo();tabs(f)}
addEventListener('pointermove',e=>{if(e.pointerType==='mouse')mouse=e.target===el?{x:e.clientX,y:e.clientY}:null});
el.addEventListener('wheel',e=>{e.preventDefault();if(model.on)model.td=THREE.MathUtils.clamp(model.td*(1+e.deltaY*.0011),14,48);else if(ready&&!go){const s=-Math.sign(e.deltaY)*Math.min(1,Math.abs(e.deltaY)/60);me.vx+=-Math.sin(me.yaw)*s*.9;me.vy+=Math.cos(me.yaw)*s*.9}},{passive:false});
// game mode: the mouse is captured and turns your head
let locked=false;const unlock=()=>{if(document.pointerLockElement)document.exitPointerLock()};
let soft=false,sx=0;const inGame=v=>{document.body.classList.toggle('locked',v)};
function softOn(){if(locked||soft)return;soft=true;sx=0;inGame(true);el.style.cursor='none';say('Move the mouse to look, W A S D to walk, Shift to run. Press Esc to stop.')}
function softOff(){if(!soft)return;soft=false;sx=0;el.style.cursor='grab';inGame(false)}
async function lock(){if(model.on)setModel(false);stopTour();go=null;hint(false);document.activeElement&&document.activeElement.blur();try{const p=el.requestPointerLock();if(p&&p.then)await p;setTimeout(()=>{if(document.pointerLockElement!==el)softOn()},350)}catch(e){softOn()}}
document.addEventListener('pointerlockerror',()=>softOn());addEventListener('keydown',e=>{if(e.code==='Escape')softOff();if(e.code==='KeyG'&&ready&&!locked&&!soft)lock();if(e.code==='KeyM'&&ready)setModel(!model.on)});
document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===el;if(locked)softOff();inGame(locked);if(locked)say('W A S D to walk, Shift to run. Press Esc to get the mouse back.')});
document.addEventListener('mousemove',e=>{if(soft){const w=innerWidth,m=e.clientX/w;sx=m<.12?(.12-m)/.12:m>.88?-(m-.88)/.12:0}if(!locked&&!soft)return;me.ty-=THREE.MathUtils.clamp(e.movementX,-160,160)*.0021;me.tp-=THREE.MathUtils.clamp(e.movementY,-160,160)*.0019});
let sayT;function say(x){const h=$('#hint');h.textContent=x;hint(true);clearTimeout(sayT);sayT=setTimeout(()=>hint(false),4200)}
let gpA=0;function pad2(dt){if(soft&&sx)me.ty+=sx*1.7*dt;const g=navigator.getGamepads&&[...navigator.getGamepads()].find(q=>q&&q.connected&&q.axes.length>=4);if(!g){if(gpA)stick=[0,0],gpA=0;return}const z=v=>Math.abs(v)<.14?0:v,a=g.axes.map(z);if(a[0]||a[1]||gpA){stick=[a[0],-a[1]];gpA=a[0]||a[1]?1:0}me.ty-=a[2]*2.3*dt;me.tp-=a[3]*1.7*dt}
// ---------------------------------------------------------------- floor plan
const mapC=$('#map'),mx=mapC.getContext('2d');let base=null,mb=null,big=false;
const MBS=[{x0:-.2,y0:-6.2,x1:20,y1:27},{x0:-.4,y0:-.6,x1:19,y1:19.2}];let MB=MBS[0],mbF=0;
function plan(){mbF=model.on?model.f:me.f;MB=MBS[mbF];const dpr=Math.min(2,devicePixelRatio||1),w=mapC.clientWidth,h=mapC.clientHeight;mapC.width=w*dpr;mapC.height=h*dpr;const k=Math.min(w/(MB.x1-MB.x0),h/(MB.y1-MB.y0)),ox=(w-(MB.x1-MB.x0)*k)/2,oy=(h-(MB.y1-MB.y0)*k)/2,B=MB;mb={k,ox,oy,dpr,X:x=>ox+(x-B.x0)*k,Y:y=>oy+(B.y1-y)*k};
  base=document.createElement('canvas');base.width=mapC.width;base.height=mapC.height;const g=base.getContext('2d');g.scale(dpr,dpr);const R_=(x0,y0,x1,y1,c)=>{g.fillStyle=c;g.fillRect(mb.X(x0),mb.Y(y1),(x1-x0)*k,(y1-y0)*k)},s=D.scene;
  if(!mbF){R_(s.deck[0],s.deck[1],s.deck[2],s.deck[3],'rgba(246,242,234,.14)');R_(s.front[0],-6.2,s.front[2],s.front[3]-.1,'rgba(246,242,234,.14)');R_(...s.pool,'#5fb4c4')}else R_(...s.balc,'rgba(246,242,234,.14)');
  for(const q in Z){const z=Z[q];if((z[4]>1)===!!mbF)R_(z[0],z[1],z[2],z[3],'rgba(246,242,234,.26)')}
  for(const [n,a,b,c,d] of mbF?s.rects2:s.rects){if(!mbF&&/^U_/.test(n)&&b<-1)continue;if(/^(W_|col|sk$|spine|U_x|gdoor|stc)/.test(n))R_(a,b,c,d,'#f6f2ea');else if(/^(isltop|LV|dtable|ltable|modern_coffee|media|carc|BED|TUB|vtop|tubdk)/.test(n))R_(a,b,c,d,'rgba(29,26,22,.42)')}
  for(let i=0;i<10;i++){const y=ST.y0+(ST.y1-ST.y0)*i/10;R_(ST.bx[0]+.05,y,ST.ax[1]-.12,y+.07,'rgba(246,242,234,.6)')}
  if(big||w>240){g.fillStyle='#fff';g.font='600 11.5px "Avenir Next","Segoe UI",system-ui,sans-serif';g.textAlign='center';g.shadowColor='rgba(0,0,0,.7)';g.shadowBlur=5;const L=mbF?{bed1:'Bedroom 1',bed2:'Bedroom 2',bed3:'Bed 3',bed4:'Bed 4',loft:'Loft',bath1:'Bath 1',wic1:'Closet',wic2:'Closet'}:{foyer:'Foyer',great:'Great room',kitchen:'Kitchen',dining:'Dining',club:'Club room',lanai:'Terrace',study:'Study'};for(const q in L){const z=Z[q];g.fillText(L[q],mb.X((z[0]+z[2])/2),mb.Y((z[1]+z[3])/2)+4)}if(!mbF)g.fillText('Pool',mb.X((s.pool[0]+s.pool[2])/2),mb.Y((s.pool[1]+s.pool[3])/2)+4);else g.fillText('Balcony',mb.X((s.balc[0]+s.balc[2])/2),mb.Y((s.balc[1]+s.balc[3])/2)+4)}
}
function mini(){if(!mapC.clientWidth)return;if(!mb||mbF!==(model.on?model.f:me.f)||mapC.width!==Math.round(mapC.clientWidth*mb.dpr))plan();const {dpr,X,Y}=mb;mx.setTransform(1,0,0,1,0,0);mx.clearRect(0,0,mapC.width,mapC.height);mx.drawImage(base,0,0);mx.scale(dpr,dpr);
  if(big||mapC.clientWidth>240)for(const p of PTS){if(p.f!==mbF)continue;mx.beginPath();mx.arc(X(p.x),Y(p.y),big?3.4:1.7,0,7);mx.fillStyle='rgba(255,255,255,.8)';mx.fill()}
  const x=X(me.x),y=Y(me.y),a=-me.yaw-Math.PI/2,h=.55,r=big?42:26;const g=mx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'rgba(226,122,72,.75)');g.addColorStop(1,'rgba(226,122,72,0)');mx.fillStyle=g;mx.beginPath();mx.moveTo(x,y);mx.arc(x,y,r,a-h,a+h);mx.fill();mx.beginPath();mx.arc(x,y,big?6:4.4,0,7);mx.fillStyle='#e27a48';mx.fill();mx.lineWidth=1.6;mx.strokeStyle='#fff';mx.stroke()}
mapC.addEventListener('click',e=>{const r=mapC.getBoundingClientRect(),x=MB.x0+(e.clientX-r.left-mb.ox)/mb.k,y=MB.y1-(e.clientY-r.top-mb.oy)/mb.k,c=pos(near(cell([x,y]),mbF));if(model.on){jump(c,mbF);setModel(false);return}stopTour();mark('');hint(false);walkTo(c,null,Math.max(2.2,Math.hypot(c[0]-me.x,c[1]-me.y)*.42))});
$('#grow').onclick=()=>{big=!big;document.body.classList.toggle('bigmap',big);$('#grow').setAttribute('aria-label',big?'Make the floor plan smaller':'Make the floor plan bigger');mb=null};
$('#model').onclick=()=>{if(ready)setModel(!model.on)};$('#game').onclick=()=>{if(ready)lock()};if(touch)$('#game').hidden=true;
const ring=new THREE.Mesh(new THREE.RingGeometry(.15,.19,40).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false}));ring.renderOrder=30;S.add(ring);
function spot(c){ring.position.copy(P(c[0],c[1],(c[1]<-7&&!me.f?0:zAt(c[0],c[1],me.f))+.03));ring.material.opacity=.9;const t0=performance.now();(function f(){const k=(performance.now()-t0)/900;ring.material.opacity=Math.max(0,.9*(1-k));ring.scale.setScalar(1+k*.6);if(k<1)requestAnimationFrame(f)})()}
addEventListener('keydown',e=>{if(e.target.closest&&e.target.closest('button')&&/Enter|Space/.test(e.code))return;keys[e.code]=1;if(/Arrow|Space/.test(e.code))e.preventDefault();if(/Key[WASD]|Arrow/.test(e.code)&&ready)hint(false)});addEventListener('keyup',e=>keys[e.code]=0);addEventListener('blur',()=>{for(const k in keys)keys[k]=0});addEventListener('resize',size);
const pad=$('#pad'),nub=$('#nub');if(touch){pad.hidden=false;let id=null;const mv=e=>{const r=pad.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/(r.width/2),y=(e.clientY-r.top-r.height/2)/(r.height/2);const n=Math.max(1,Math.hypot(x,y));x/=n;y/=n;stick=[x,-y];nub.style.transform=`translate(${x*30}px,${y*30}px)`};pad.addEventListener('pointerdown',e=>{id=e.pointerId;pad.setPointerCapture(id);mv(e);hint(false)});pad.addEventListener('pointermove',e=>{if(e.pointerId===id)mv(e)});const off=()=>{id=null;stick=[0,0];nub.style.transform=''};pad.addEventListener('pointerup',off);pad.addEventListener('pointercancel',off)}
function hint(v){$('#hint').classList.toggle('off',!v)}
const nav=$('#rooms');for(const k in VIEWS){const b=document.createElement('button');b.type='button';b.dataset.v=k;b.dataset.f=VIEWS[k].f;b.innerHTML=`<img src="a/t_${k}.webp" alt="" width="112" height="70" loading="lazy"><span></span>`;b.lastChild.textContent=VIEWS[k].n;b.onclick=()=>{hint(false);if(model.on){setAt(k);setModel(false);return}stopTour();goView(k)};nav.appendChild(b)}
let tabF=-1;function tabs(f){tabF=f;document.querySelectorAll('[data-floor]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.floor===f));nav.querySelectorAll('button').forEach(b=>b.hidden=+b.dataset.f!==f)}
document.querySelectorAll('[data-floor]').forEach(b=>b.onclick=()=>{const f=+b.dataset.floor;if(!ready)return;hint(false);if(model.on){model.f=f;tabs(f);return}if(f===me.f){tabs(f);return}stopTour();goView(f?'loft':'foyer',2.6)});tabs(0);
// who it is for, and what the visitor can do next
{const who=(Q.get('for')||CFG.for||'').slice(0,60);if(who){$('#for').textContent='Prepared for '+who;$('#for').hidden=false}
 if(CFG.title){$('#load h1').textContent=CFG.title}
 const c=$('#cta');if(CFG.cta&&CFG.cta.href&&!Q.has('nocta')){c.href=CFG.cta.href;c.textContent=CFG.cta.label;c.hidden=false}
 if(Q.has('embed'))document.body.classList.add('embed');}
$('#share').onclick=async()=>{const u=location.href.split('#')[0]+(cur?'#'+cur:''),b=$('#share span');let ok=false;try{if(touch&&navigator.share){await navigator.share({title:document.title,url:u});return}await navigator.clipboard.writeText(u);ok=true}catch(e){}b.textContent=ok?'Link copied':'Copy the address bar';if(ok&&small)say('Link copied');$('#share').setAttribute('aria-label',b.textContent);setTimeout(()=>{b.textContent='Share';$('#share').setAttribute('aria-label','Share')},2400)};
addEventListener('hashchange',()=>{const k=location.hash.slice(1);if(ready&&VIEWS[k]&&k!==cur){stopTour();setAt(k)}});
$('#tour').onclick=()=>{hint(false);if(model.on)setModel(false);tour?(go=null,stopTour()):startTour()};
$('#hide').onclick=()=>{const h=document.body.classList.toggle('clean');$('#hide').setAttribute('aria-label',h?'Show the controls':'Hide the controls')};
$('#hint').textContent=touch?'Tap a circle to walk there. Drag to look, or use the pad.':'Click a circle or any part of the floor to walk there. Drag to look, or press Game mode to use W A S D.';
function setAt(k){const v=VIEWS[k],c=pos(near(cell(v.a),v.f));me.f=v.f;me.x=c[0];me.y=c[1];me.z=zAt(c[0],c[1],v.f);tabs(v.f);U.uGl.value=v.f||me.y>-1?.03:.23;me.yaw=me.ty=yawTo(me.x,me.y,v.l);me.pitch=me.tp=pitchTo(me.x,me.y,v.l);me.vx=me.vy=0;go=null;expo=wantExpo();place();mark(k)}
(async()=>{try{await init();await new Promise(r=>{if(done>=total)r();else mgr.onLoad=r;setTimeout(r,25000)});pipeline();size();{const k=location.hash.slice(1),q=Q.get('view');setAt(VIEWS[k]?k:VIEWS[q]?q:VIEWS[CFG.start]?CFG.start:'front')}R.compile(S,cam);draw();ready=true;
  window.__h={FURN,swing,DOOR,Z,zAt,near,cell,pos,tabs,EX,outside,get grid(){return grid},GI:()=>[GX0,GY0,GW,GH,CS],me,QL,model,setModel,modelCam,drawPoints,mini,PTS,U,tap,jump,setAt,draw,step,VIEWS,free,route,goView,startTour,cam,R,S,get go(){return go},set expo(v){expo=v},get expo(){return expo},wantExpo,uTime,size,setPR(v){PR=v;size()}};
  document.body.classList.add('ready');hint(true);if(!TEST)requestAnimationFrame(t=>{last=t;loop(t)})}catch(e){console.error(e);fail('The house could not load. Check your connection and refresh the page.')}})();

}
