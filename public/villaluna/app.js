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
{const k='tonemapping_pars_fragment',q=THREE.ShaderChunk;q[k]=q[k].replace('color = agxDefaultContrastApprox( color );','color = agxDefaultContrastApprox( color );\n\t{color=pow(max(color,vec3(0.)),vec3(1.30));float l_=dot(color,vec3(.2126,.7152,.0722));color=max(vec3(0.),l_+1.07*(color-l_));}')}
// ---------------------------------------------------------------- shader: baked light + room reflections
// ---------------------------------------------------------------- day / night
const NT={on:false,busy:false,mats:[],lamps:[],day:{},uL:{value:[]},fx:null};
const box={}, uTime={value:0};
// uClip lowers a cutting height for the model view; uPlot trims the garden to the plot there
const U={uClip:{value:99},uPlot:{value:0},uPlotBox:{value:new THREE.Vector4()},sunMap:{value:null},sunM:{value:new THREE.Matrix4()},uSun:{value:1},refl:{value:null},reflM:{value:new THREE.Matrix4()},uRefl:{value:0},uBoost:{value:1},uMirY:{value:0},uGl:{value:.03},uN:{value:0},uIn:{value:1}};
const SUN=new THREE.Vector3(-.52,.50,-.66).normalize(), SUNF=new THREE.Vector3(-.62,.52,.56).normalize(), SUNC='vec3(9.,7.7,5.9)';
const SUNFN=`uniform sampler2D sunMap;uniform mat4 sunM;
float sunLit(vec3 p){vec4 c=sunM*vec4(p,1.);vec3 q=c.xyz/c.w*.5+.5;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)return 1.;float s=0.;vec2 e=vec2(.6)/4096.;for(int i=0;i<4;i++){vec2 o=vec2(i==0||i==3?1.:-1.,i<2?1.:-1.)*e;s+=step(q.z-.0011,texture2D(sunMap,q.xy+o).x);}return s*.25;}`;
function lit(m,zone,o={}){
  m.envMap=ENV[zone];NT.mats.push([m,zone]); m.envMapIntensity=o.env??1; const b=box[zone], c=PB[zone];
  m.onBeforeCompile=s=>{
    s.uniforms.uTime=uTime;Object.assign(s.uniforms,U);
    if(o.sway)s.vertexShader='uniform float uTime;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n{float a_=uTime*1.1+position.x*3.+position.z*4.;float h_=clamp(position.y,0.,1.5);transformed.xz+=vec2(sin(a_),cos(a_*.8))*.012*h_*h_;}');
    if(o.topi)s.vertexShader='varying vec3 vTo;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTo=mat3(instanceMatrix)*normalize(vec3(position.x,(position.y/max(.3,'+o.topi+')-.42)*.8*length(vec2(.3)),position.z)+vec3(0.,1e-4,0.));');if(b){s.uniforms.bMin={value:b.min};s.uniforms.bMax={value:b.max};s.uniforms.bPos={value:c}}
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>',`#include <project_vertex>
      {vec4 wp_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp_=instanceMatrix*wp_;\n#endif\nvWP=(modelMatrix*wp_).xyz;}`);
    let f=(o.topi?'varying vec3 vTo;\n':'')+s.fragmentShader;
    f=f.replace('#include <common>',`#include <common>\nvarying vec3 vWP;uniform float uN,uTime,uClip,uPlot,uSun,uRefl,uBoost,uMirY,uIn;uniform vec4 uPlotBox;uniform sampler2D refl;uniform mat4 reflM;${SUNFN}${b?'uniform vec3 bMin,bMax,bPos;':''}`);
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
        {vec3 l_=texture2D(lightMap,vLightMapUv).rgb;l_=min(l_*l_,vec3(.985));irradiance+=vec3(.6,.42,.26)*l_/(1.-l_)*lightMapIntensity;}
      #endif
      ${o.vlit?'irradiance+=pow(vColor.rgb,vec3(2.2))*8.*PI;':''}
      ${o.fixed?`irradiance+=vec3(${o.fixed})*mix(vec3(1.),vec3(.42,.34,.26),uN);`:''}
      ${o.leaf?'irradiance+=vec3(1.25,1.35,1.0)*mix(1.,.07,uN);':''}
      ${o.topi?`{float h_=fract(sin(dot(floor(vWP*38.),vec3(12.98,78.23,37.7)))*43758.5);float s_=max(0.,dot(normalize(vTo),normalize(vec3(.36,.60,.70))));irradiance+=PI*(vec3(.20,.23,.26)*(.5+.5*clamp(vTo.y+.6,0.,1.))+vec3(1.5,1.4,1.2)*s_*smoothstep(.12,.6,h_)*.95)*(.55+.6*h_)*mix(vec3(1.),vec3(.085,.095,.120),uN);}`:''}
      {float oc_=${o.noocc?'1.':`clamp(dot(irradiance,vec3(.3,.6,.1))*${(o.occ??2.2).toFixed(2)},.12,1.)`};
      vec3 rd_=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness);
      ${o.planar?`if(uRefl>.01&&abs(vWP.y-uMirY)<.2){vec4 rp_=reflM*vec4(vWP,1.);vec2 ru_=rp_.xy/rp_.w;vec3 wn_=inverseTransformDirection(geometryNormal,viewMatrix);ru_+=wn_.xz*${o.water?'.055':'.02'};float ld_=${o.water?'.6':'1.4+material.roughness*2.6'};
        vec3 pr_=textureLod(refl,ru_,ld_).rgb;${o.water?'':'pr_=pr_*.5+.125*(textureLod(refl,ru_+vec2(.004,.002),ld_).rgb+textureLod(refl,ru_+vec2(-.004,.003),ld_).rgb+textureLod(refl,ru_+vec2(.002,-.004),ld_).rgb+textureLod(refl,ru_+vec2(-.003,-.003),ld_).rgb);'}
        float in_=step(0.,ru_.x)*step(ru_.x,1.)*step(0.,ru_.y)*step(ru_.y,1.);rd_=mix(rd_,min(pr_,vec3(12.)),uRefl*in_*${o.water?'.92':'.85'});oc_=mix(oc_,1.,.6);}`:''}
      radiance+=rd_*oc_;
      if(uSun>.01){vec3 sl_=normalize((viewMatrix*vec4(${SUN.toArray().map(v=>v.toFixed(4)).join()},0.)).xyz);float nl_=dot(geometryNormal,sl_);if(nl_>0.)reflectedLight.directSpecular+=uSun*.7*nl_*SUNC_*min(BRDF_GGX(sl_,geometryViewDir,geometryNormal,material),vec3(6.))*sunLit(vWP+vec3(0.,.01,0.))*step(vWP.z,-8.)${o.grass?'*.12':''};if(vWP.z>-7.){vec3 sf_=normalize((viewMatrix*vec4(${SUNF.toArray().map(v=>v.toFixed(4)).join()},0.)).xyz);float nf_=dot(geometryNormal,sf_);if(nf_>0.)reflectedLight.directSpecular+=uSun*.7*nf_*vec3(10.,7.2,4.6)*min(BRDF_GGX(sf_,geometryViewDir,geometryNormal,material),vec3(6.))*smoothstep(.9,2.6,dot(irradiance,vec3(.33)))${o.grass?'*.1':''};}}}`.replace('SUNC_',SUNC));
    if(o.plank) f=f.replace('#include <map_fragment>',`#include <map_fragment>
      {vec2 g=vWP.xz/vec2(.19,1.9);g.y+=fract(sin(floor(g.x)*91.7)*437.5);float h=fract(sin(dot(floor(g),vec2(12.98,78.23)))*43758.54);diffuseColor.rgb*=.93+.13*h;diffuseColor.rgb*=mix(vec3(1.),vec3(1.02,.995,.965),fract(h*7.3));}`);
    if(o.caustic) f=f.replace('#include <map_fragment>',`#include <map_fragment>
      {vec2 q=vWP.xz*3.4;float t=uTime*.8,k=0.;for(int i=0;i<3;i++){float n=float(i)+1.;q+=vec2(sin(q.y*1.7+t*n*.6),cos(q.x*1.6-t*n*.5))*.55;k+=abs(sin(q.x+t)*cos(q.y-t*.7));}
      k=pow(clamp(1.1-k*.6,0.,1.),3.);diffuseColor.rgb*=.97+k*.26;}`);
    if(o.grass) f=f.replace('#include <map_fragment>',`#include <map_fragment>
      {float n=sin(vWP.x*.55+sin(vWP.z*.4)*1.7)*sin(vWP.z*.63+1.3);diffuseColor.rgb*=1.+.10*n;vec3 far=texture2D(map,vMapUv*.31).rgb;diffuseColor.rgb*=.62+far*1.9;}`);
    f=f.replace('#include <opaque_fragment>','if(!(outgoingLight.r+outgoingLight.g+outgoingLight.b<1e5))outgoingLight=vec3(0.);outgoingLight=clamp(outgoingLight,0.,40.);'+(OUTD.has(zone)?'':'outgoingLight*=uBoost'+(/^(terr|entry|okit)$/.test(zone)?';':'*mix(vec3(1.),vec3(1.05,.99,.90)*uIn,step(1.001,uIn));'))+'\n#include <opaque_fragment>');
    s.fragmentShader=f;
  };
  m.customProgramCacheKey=()=>[!!b,OUTD.has(zone),JSON.stringify(o),/^(terr|entry|okit)$/.test(zone)].join();
  return m;
}
const ENV={},PB={},OUTD=new Set(['out','front']);
const tint=(r,g,b)=>new THREE.Color(r,g,b);
// surfaces of the house: name -> settings (tile sizes were set in the model)
const SH={
 wall:{c:[.79,.755,.70],r:.85,n:'plaster_n.webp',ns:.10,nr:1.2,e:.6}, ceil:{c:[.86,.85,.82],r:.95,e:.4}, stucco:{c:[.70,.665,.60],r:.9,n:'plaster_n.webp',ns:.22,nr:2.2,e:.45}, white:{c:[.86,.85,.82],r:.4},
 lime:{t:'lime',c:[1.05,.94,.80],ns:.35,e:.5}, nero:{t:'nero',c:[.96,1.0,1.06],ns:.15,e:.42}, arabes:{t:'arabes',c:[1,1,1],ns:.1,e:.9}, rosso:{t:'rosso',c:[1,1,1],ns:.1,e:.9}, trav:{t:'trav',c:[1.0,.96,.90],ns:.6,e:.5},
 porce:{t:'porce',c:[1.12,1.06,.98],ns:.35,e:1.1,o:{planar:1}}, pave:{t:'pave',c:[1.15,1.045,.925],ns:.45,e:.8,o:{planar:1}}, mosaic:{t:'mosaic',c:[2.6,2.5,2.1],ns:.5,e:.3,o:{caustic:1}}, swirl:{t:'swirl',c:[1,1,1],ns:1.6,e:.15}, rugm:{t:'poly_wool_herringbone',c:[2.1,1.82,1.45],r:.98,ns:1.6,e:.15},
 oakc:{t:'white_oak_veneer',c:[1.06,1.10,1.16],r:.5,ns:.7,e:.7}, cedar:{t:'white_oak_veneer',c:[1.02,.43,.17],r:.42,ns:.9,e:.8}, cedarh:{t:'white_oak_veneer',c:[.92,.50,.25],r:.45,ns:.9,e:.7}, walnut:{t:'white_oak_veneer',c:[.80,.70,.62],r:.5,ns:.8}, teak:{t:'white_oak_veneer',c:[.80,.62,.45],r:.6,ns:.8}, pier:{t:'white_oak_veneer',c:[.27,.28,.31],r:.4,ns:.6}, firest:{t:'marble_01',c:[.30,.28,.26],r:.7,ns:1},
 stone:{c:[.72,.665,.585],r:.2,n:'plaster_n.webp',ns:.05,nr:1,e:.9}, cast:{t:'arabes',c:[1,1,1],ns:.1,e:.8},
 grass:{t:'leafy_grass',c:[.30,.58,.22],ns:.9,e:.25,o:{grass:1}}, soil:{c:[.055,.036,.024],r:1,n:'plaster_n.webp',ns:1.5,nr:5,e:.2}, asph:{t:'white_plaster_02',c:[.20,.20,.205],r:.9,ns:.8,e:.2},
 bronze:{c:[.020,.019,.018],r:.38,m:.6}, brz:{c:[.27,.175,.10],r:.34,m:.85,e:1.1,o:{noocc:1}}, brass:{c:[.62,.42,.20],r:.24,m:1,e:1.2,o:{noocc:1}}, black:{c:[.012,.012,.013],r:.12}, steel:{c:[.55,.55,.55],r:.25,m:1}, mirror:{c:[.92,.92,.92],r:.03,m:1,e:1.1,o:{noocc:1}},
 art_b2:{map:'art_b.webp',r:.8,e:.4}, art_a:{map:'art_a.webp',r:.8,e:.4}, art_b:{map:'art_b.webp',r:.8,e:.4}
};
const cache={};
function shellMat(name,zone,lm,mx){
  const k=[name,zone,lm.uuid].join();if(cache[k])return cache[k];const d=SH[name]||(console.warn('no material',name),{c:[.6,.6,.6],r:.8});
  const m=new THREE.MeshStandardMaterial({color:name==='oakc'&&zone==='suite'?tint(1.34,1.06,.80):name==='arabes'&&zone==='pbath'?tint(1.06,1.12,1.20):d.c?tint(...d.c):0xffffff,roughness:d.r??(d.rm??1),metalness:d.m??0,lightMap:lm,lightMapIntensity:Math.PI});m.userData.lk=Object.keys(NT.LM).find(q=>NT.LM[q]===lm);
  const g=n=>{const t=T(n,/_d\.webp|art_/.test(n));t.flipY=false;return t};
  if(d.t){m.map=g(d.t+'_d.webp');m.normalMap=g(d.t+'_n.webp');if(d.r==null)m.roughnessMap=g(d.t+'_r.webp')}
  if(d.map)m.map=g(d.map);
  if(d.n){const t=g(d.n).clone();t.repeat.set(d.nr,d.nr);m.normalMap=t}
  if(m.normalMap)m.normalScale.set(d.ns,d.ns);
  m.side=THREE.DoubleSide;{const o_={mosaic:-.3,mirror:-3,black:-2,bronze:-.51,brz:-.52,brass:-1,cast:-1,arabes:-1,rosso:-1.2,nero:-.6,oakc:-.55,trav:-.4,art_a:-2,art_b:-2,art_b2:-2,ceil:-.3,floor:-.3}[name];if(o_)m.polygonOffset=true,m.polygonOffsetFactor=o_,m.polygonOffsetUnits=o_<-.6?o_*2:-.3;if(o_<-.5)m.side=THREE.FrontSide}return cache[k]=lit(m,zone,{env:d.e??1,shell:1,...(d.o||{})});
}
function furnMat(name,zone,info){
  const k=['f',name,zone].join();if(cache[k])return cache[k];
  if(/^globe/.test(name)){const q=glass(zone);q.userData.globe=1;return cache[k]=q}
  const f=info[name]||{col:[.7,.7,.7],rough:.6,metal:0};const g=n=>{const t=T(n,/diff|baseColor/i.test(n));t.flipY=false;return t};
  const m=new THREE.MeshStandardMaterial({color:f.diff?0xffffff:tint(...f.col),roughness:f.arm?1:f.rough,metalness:f.arm?1:f.metal,vertexColors:true});
  if(f.diff)m.map=g(f.diff); if(f.nor)m.normalMap=g(f.nor); if(f.arm){m.roughnessMap=m.metalnessMap=g(f.arm)}
  if(/_rough_/.test(f.arm||''))m.metalness=0,m.metalnessMap=null;
  if(f.alpha!=='OPAQUE'){m.alphaTest=.45;m.side=THREE.DoubleSide;m.alphaToCoverage=true}
  if(/_topi/.test(name)){m.color.set(/lime/.test(name)?tint(1.75,1.75,.6):/red/.test(name)?tint(2.1,.62,.55):/wide/.test(name)?tint(.95,1.35,.85):tint(1.0,1.3,.72));m.side=THREE.DoubleSide}
  if(/^blade/.test(name))m.side=THREE.DoubleSide;
  if(/sheer/.test(name)){m.side=THREE.DoubleSide;m.color.set(tint(.93,.91,.87))}
  if(/Boucle|Linen/.test(name)){const k='linen',r=/Boucle/.test(name)?1.25:1.6,w=n=>{const t=T(n,/_d/.test(n)).clone();t.repeat.set(r,r);t.flipY=false;return t};m.map=w(k+'_d.webp');m.normalMap=w(k+'_n.webp');m.normalScale.set(1.1,1.1);if(/Linen/.test(name))m.color.multiply(tint(1.62,1.80,2.06))}
  if(/^pearl|lamp_01_glass/.test(name)){m.emissive.set(tint(1,.80,.56));m.emissiveIntensity=/^pearl/.test(name)?7:1.5}if(/^bead/.test(name)){m.emissive.set(tint(1,.84,.62));m.emissiveIntensity=.9}if(/^domeg/.test(name)){m.emissive.set(tint(1,.74,.46));m.emissiveIntensity=4}
  {const tc_={tobac:[.29,.19,.125],taupe:[.21,.185,.165],rosef:[.62,.25,.19],wovn:[1,.82,.64],bclw:[1.06,1.04,1],nero:[1,1,1],trav:[1,.96,.9],teak:[.80,.62,.45],side_table_01:[.34,.27,.21]}[name.replace(/\.\d+$/,'')];if(tc_)m.color.set(tint(...tc_));if(zone==='suite'&&/^tobac/.test(name))m.color.set(tint(.50,.42,.345))}
  if(/^tired/.test(name))m.color.multiply(tint(.95,.50,.48));
  if(/^rosegl/.test(name)){m.transparent=true;m.opacity=.60;m.color.set(tint(.40,.10,.115));m.side=THREE.DoubleSide}
  if(/^chrome/.test(name)){m.color.set(tint(.95,.95,.95));m.roughness=.02;m.metalness=1;m.vertexColors=false;return cache[k]=lit(m,'front',{fixed:'.0,.0,.0',env:1.15,noocc:1})}
  if(/Barstool_(leg|fit|Seat)|lightwood|DarkWood/.test(name))m.color.multiply(tint(.62,.52,.46));const leaf=/leaves|fern|calathea|anthurium|^blade|shrub_|periwinkle|gazania|^frond|^broad|^ti(red|dark)|^petal|^plume|palm/i.test(name);if(leaf&&zone==='out'&&!/^blade/.test(name)){m.color.multiplyScalar(/^petal/.test(name)?2.3:/peri|gaz|plume/.test(name)?1.1:/^broad/.test(name)?3:/^frond|^ti/.test(name)?1.75:1.5);m.side=THREE.DoubleSide}
  if(/_topi|topcore/.test(name)){m.side=THREE.DoubleSide;if(/topcore/.test(name))m.color.set(tint(.012,.028,.007));m.vertexColors=false;return cache[k]=lit(m,'out',{topi:'1.2',env:.25,noocc:1})}
  return cache[k]=lit(m,zone,{vlit:1,sway:leaf&&zone==='out'?1:0,...(leaf&&zone==='out'&&!/^frond/.test(name)?{leaf:1}:{}),env:leaf?.45:/Boucle|Linen|sheer|^bcl|tobac|taupe|^cush|wovn/.test(name)?.3:/smoke|^nero/.test(name)?1.4:1,occ:1.6});
}
// ---------------------------------------------------------------- build
const GLOW=[],LAWN=[];let D, water, grid, sprites=[], glassM, ready=false; const P=(x,y,z)=>new V3(x,z,-y);   // model metres -> page
const Z={},FF=[0,0,0],ft=1,fx=p=>p,fy=p=>p,N3=[0];let G0=-.6;const KP=0.02916936,IX=iy=>(1290-iy)*KP,IY=ix=>(1330-ix)*KP;   // plan picture -> metres
const FURN={};
async function init(){
  D=await (await fetch(A+'scene.json')).json(); const sc=D.scene;
  sc.FF.forEach((v,i)=>FF[i]=v);for(const k of sc.outd)OUTD.add(k);for(const k of sc.order){const q=sc.zones[k];Z[k]=q;if(!OUTD.has(k))box[k]=new THREE.Box3(P(q[0],q[3],q[4]),P(q[2],q[1],q[5]))}
  // geometry and reflection pictures travel as text in one JSON file, so every visitor can load them
  const pack=await (await fetch(A+'geometry.json')).json(),bin=k=>Uint8Array.from(atob(pack[k]),c=>c.charCodeAt(0)).buffer;
  const hl=new RGBELoader(),parse=k=>new Promise((r,j)=>gl.parse(bin(k),'',r,j));
  await Promise.all(Object.keys(D.probes).map(async k=>{const q=hl.parse(bin('p_'+k)),t=new THREE.DataTexture(q.data,q.width,q.height,THREE.RGBAFormat,q.type);t.colorSpace=THREE.LinearSRGBColorSpace;t.flipY=true;t.needsUpdate=true;t.mapping=THREE.EquirectangularReflectionMapping;t.minFilter=t.magFilter=THREE.LinearFilter;ENV[k]=pm.fromEquirectangular(up384(t)).texture;t.dispose();const p=D.probes[k];PB[k]=P(...p)}));
  const LM=NT.LM={};for(const k in D.lm){const t=TL.load(A+`lm_${k}${small?'_s':''}.webp`);t.colorSpace=THREE.NoColorSpace;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;t.flipY=false;t.channel=1;LM[k]=t}
  const [sh,fu]=await Promise.all([parse('shell'),parse('furn')]);
  const root=o=>{while(o.parent&&o.parent.parent)o=o.parent;return o};
  sh.scene.updateMatrixWorld(true);
  sh.scene.traverse(o=>{if(!o.isMesh)return;const nm=root(o).name,mn=o.material.name.replace(/^w_/,'').replace(/\.\d+$/,'');o.matrixAutoUpdate=false;
    if(mn==='glow'){o.material=new THREE.MeshBasicMaterial({color:tint(1,.74,.48).multiplyScalar(6)});GLOW.push(o);return}
    if(mn==='glass'){o.material=glassM=glass();o.renderOrder=20;return}
    const [g,z]=nm.split('__');let zz=z==='out'?({INT:'great',INTU:'vest'}[g]||'out'):z;if(!ENV[zz])zz={ahu1:'shall',wh:'shall',ahu3:'bhall',wine:'great'}[zz]||'out';o.material=shellMat(mn,zz,LM[g],D.lm[g]);
  });
  S.add(sh.scene);
  // furniture
  fu.scene.updateMatrixWorld(true); NT.geo=[];fu.scene.traverse(o=>{if(o.isMesh&&o.geometry.attributes.color&&!NT.geo.includes(o.geometry)){o.updateWorldMatrix(true,false);o.geometry.userData.nm=(o.parent?.name||'')+'|'+o.name+'|'+o.material.name;o.geometry.userData.nw=o.matrixWorld.toArray();NT.geo.push(o.geometry)}});for(const g of NT.geo)g.setAttribute('color',softLeaf(g,g.attributes.color));const beds=[],c=new V3(),b3=new THREE.Box3();
  const names=Object.keys(D.beds), san=n=>THREE.PropertyBinding.sanitizeNodeName(n), bedOf=Object.fromEntries(names.map(n=>[san(n),D.beds[n]]));
  fu.scene.traverse(o=>{if(!o.isMesh)return;let r=o,b=null;while(r){if(bedOf[r.name]){b=bedOf[r.name];break}r=r.parent}
    if(b){beds.push([o,b]);return} o.matrixAutoUpdate=false;const z=(root(o).name.match(/^F__(\w+?)(_\d+)?$/)||[0,'out'])[1];o.material=furnMat(o.material.name,ENV[z]?z:'out',D.mats);(FURN[z]=FURN[z]||[]).push(o);if(/sheer/.test(o.material.name))o.renderOrder=5});
  const W=(q)=>new THREE.Matrix4().compose(P(q[0],q[1],q[2]),new THREE.Quaternion().setFromAxisAngle(new V3(0,1,0),q[3]),new V3(q[4],q[4],q[4]));
  for(const [o,l] of beds){const G=W(l[0]).invert().multiply(o.matrixWorld),m=new THREE.InstancedMesh(o.geometry,furnMat(o.material.name,'out',D.mats),l.length);l.forEach((q,i)=>m.setMatrixAt(i,W(q).multiply(G)));m.computeBoundingSphere();S.add(m);o.removeFromParent()}
  S.add(fu.scene);
  // sky
  const sky=new THREE.Mesh(new THREE.SphereGeometry(200,48,24,0,Math.PI*2,0,Math.PI*1200/2048),new THREE.MeshBasicMaterial({map:T('sky.webp',true,false),side:THREE.BackSide,depthWrite:false,color:tint(4,4,4)}));sky.scale.x=-1;sky.position.y=-1;sky.rotation.y=0;sky.renderOrder=-10;S.add(sky);S.userData.sky=sky;
  S.background=tint(.42*1.2,.66*1.2,.95*1.2);
  G0=sc.G0;U.uPlotBox.value.set(-1.6,-IY(-150),41,IY(1420)*0+4);plants();await trees();lawn();for(const q of sc.pool)if(q[4]>-5)waterAt(q,q[4],0);fire();telly();base_();suiteSet();doors();walkmap();points();sunMap();
}
function glass(zone='out'){
  const m=new THREE.MeshStandardMaterial({color:0,roughness:.03,metalness:0,transparent:true,depthWrite:false});lit(m,zone,{noocc:1,env:zone==='out'?1:1.6});
  const prev=m.onBeforeCompile;m.onBeforeCompile=s=>{prev(s);s.fragmentShader='uniform float uGl;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`outgoingLight*=1.+uGl*26.;float F_=.04+.96*pow(1.-clamp(abs(dot(normalize(vViewPosition),normal)),0.,1.),5.);gl_FragColor=vec4(outgoingLight,clamp(F_+uGl,0.,1.));`)};
  m.customProgramCacheKey=()=>'glass'+(box[zone]?1:0);m.blending=THREE.CustomBlending;m.blendSrc=THREE.OneFactor;m.blendDst=THREE.OneMinusSrcAlphaFactor;m.premultipliedAlpha=true;return m;
}
// small room reflections are stored at half size; bring them to one size so every room shares the same shaders
let upR;function up384(t){if(t.image.width>=384)return t;if(!upR){upR={rt:[],s:new THREE.Scene(),c:new THREE.OrthographicCamera(-1,1,1,-1,0,1),m:new THREE.ShaderMaterial({uniforms:{t:{value:null}},depthTest:false,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'varying vec2 v;uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,v).rgb,1.);}'})};upR.s.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),upR.m))}
  const rt=upR.r||(upR.r=new THREE.WebGLRenderTarget(384,192,{type:THREE.HalfFloatType,depthBuffer:false}));t.mapping=THREE.UVMapping;t.needsUpdate=true;upR.m.uniforms.t.value=t;const tm=R.toneMapping;R.toneMapping=THREE.NoToneMapping;R.setRenderTarget(rt);R.render(upR.s,upR.c);R.setRenderTarget(null);R.toneMapping=tm;rt.texture.mapping=THREE.EquirectangularReflectionMapping;rt.texture.colorSpace=THREE.LinearSRGBColorSpace;return rt.texture}
// planting on the boundary: pictures rendered from full trees, turned to face the visitor
function plants(){}
const NL=(()=>{const l=[],W=(x,y,z,p)=>l.push(new THREE.Vector4(x,z,-y,p));   // garden uplights: where, how strong
  for(let x=-300;x<2200;x+=250){W(IX(1375),IY(x),.3,13.);W(IX(-64),IY(x),.3,13.)}for(let y=0;y<1400;y+=200)W(IX(y),IY(-300),.3,13.);while(l.length<32)W(0,-90,0,.01);return l.slice(0,32)})();
function nightTrees(m){m.uniforms.uN=U.uN;m.uniforms.NLp={value:NL};m.vertexShader=`uniform float uN;uniform vec4 NLp[${NL.length}];\n`+m.vertexShader;return m}
function softLeaf(g,at){
  const nm=g.userData.nm||'';if(!/broad|tired|tidark|petal|peri|gaz|fern|calathea|anthurium|leaves|shrub|frond/i.test(nm)||/F__(?!out)/.test(nm.split('|')[0]))return at;
  const p=g.attributes.position,a=at.array,s=at.itemSize,mx=at.normalized?a instanceof Uint16Array?65535:255:1,H=new Map(),q=.45,key=i=>Math.floor(p.getX(i)/q)+','+Math.floor(p.getY(i)/q)+','+Math.floor(p.getZ(i)/q);
  const lin=x=>Math.pow(x/mx,2.2),f=/petal/.test(nm)?.5:.62;
  for(let i=0;i<p.count;i++){const k=key(i);let h=H.get(k);if(!h)H.set(k,h=[0,0,0,0]);for(let c=0;c<3;c++)h[c]+=lin(a[i*s+c]);h[3]++}
  const o=a.slice();for(let i=0;i<p.count;i++){const h=H.get(key(i));for(let c=0;c<3;c++){const v=lin(a[i*s+c]),m=h[c]/h[3];o[i*s+c]=Math.min(mx,Math.pow(Math.max(v,v*.5+m*f),1/2.2)*mx)}}
  return new THREE.BufferAttribute(o,s,at.normalized)}
async function toNight(v){
  if(NT.busy||v===NT.on||!ready)return;NT.busy=true;const b=$('#night'),lab=b.querySelector('span');b.setAttribute('aria-busy','true');
  try{if(v&&!NT.pack){say('Turning the lights on…');await loadNight()}
    const veil=$('#veil');veil.style.opacity=1;await new Promise(r=>setTimeout(r,TEST?0:430));setNight(v);await new Promise(r=>setTimeout(r,TEST?0:120));veil.style.opacity=0;
    b.setAttribute('aria-pressed',v);lab.textContent=v?'Day':'Evening';b.setAttribute('aria-label',v?'Switch to day':'Switch to evening');document.body.classList.toggle('night',v)
  }catch(e){console.error(e);say('Night could not load. Check the connection and try again.')}b.removeAttribute('aria-busy');NT.busy=false}
async function loadNight(){
  const tx=(n,srgb)=>new Promise((r,j)=>new THREE.TextureLoader().load(A+n,t=>{t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;r(t)},undefined,j)),ks=Object.keys(NT.LM);
  const [pk,sky,...lm]=await Promise.all([fetch(A+'night.json').then(r=>r.json()),tx('sky_n.webp',true),...ks.map(k=>tx(`ln_${k}${small?'_s':''}.webp`))]);
  const L={};ks.forEach((k,i)=>{const t=lm[i];t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;t.flipY=false;t.channel=1;L[k]=t;R.initTexture(t)});
  const bin=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),hl=new RGBELoader(),env={};
  for(const k in pk.p){const q=hl.parse(bin(pk.p[k]).buffer),t=new THREE.DataTexture(q.data,q.width,q.height,THREE.RGBAFormat,q.type);t.colorSpace=THREE.LinearSRGBColorSpace;t.flipY=true;t.needsUpdate=true;t.mapping=THREE.EquirectangularReflectionMapping;t.minFilter=t.magFilter=THREE.LinearFilter;env[k]=pm.fromEquirectangular(up384(t)).texture;t.dispose()}
  const c=bin(pk.c);let o=0;NT.col=NT.geo.map(g=>{const n=g.attributes.color.count,s=g.attributes.color.itemSize,a=new Uint8Array(n*s).fill(255);for(let i=0;i<n;i++)for(let h=0;h<3;h++)a[i*s+h]=c[o++];return softLeaf(g,new THREE.BufferAttribute(a,s,true))});
  if(o!==c.length)throw new Error('night light does not fit '+o+' '+c.length);
  NT.env=env;NT.L=L;NT.sky=sky;fixtures();NT.pack=1}
function setNight(v){
  NT.on=v;U.uN.value=v?1:0;U.uSun.value=v?0:1;if(!NT.day.env){NT.day.env={...ENV};NT.day.col=NT.geo.map(g=>g.attributes.color);NT.day.sky=S.userData.sky.material.map}
  const e=v?NT.env:NT.day.env;for(const k in ENV)if(e[k])ENV[k]=e[k];for(const [m,z] of NT.mats)if(ENV[z])m.envMap=ENV[z];if(glassM)glassM.envMap=ENV.out;
  for(const k in cache){const m=cache[k],l=m.userData.lk;if(l)m.lightMap=(v?NT.L:NT.LM)[l]}
  NT.geo.forEach((g,i)=>g.setAttribute('color',(v?NT.col:NT.day.col)[i]));
  if(NT.soil)NT.soil.material.color.set(v?tint(.010,.013,.008):tint(.10,.12,.055));S.background=v?tint(.62*.62,.25*.62,.11*.62):tint(.75,.9,1.15);const s=S.userData.sky.material;s.map=v?NT.sky:NT.day.sky;s.color.setScalar(v?2.15:4);for(const k in cache)if(/^f,.*(lamp_01_glass)/.test(k)){const m=cache[k];m.userData.c0??=m.color.clone();m.emissiveIntensity=v?.30:1.5;m.emissive.set(v?tint(1,.60,.31):tint(1,.86,.68));m.color.copy(m.userData.c0);if(v)m.color.multiply(tint(.80,.66,.50))}for(const o of GLOW)o.material.color.set(v?tint(1,.62,.33).multiplyScalar(6.5):tint(1,.74,.48).multiplyScalar(6));
  if(NT.fx)NT.fx.visible=v;expo=wantExpo()}
const BEDL=(()=>{const o=[];for(const [a,b,c,d,t] of [[1215,622,1215,892,95],[1330,622,1330,892,90],[1996,966,1996,1180,70],[1870,960,1870,1180,75],[1996,784,1996,650,70],[1870,794,1870,650,75],[520,1000,792,1000,90],[275,1000,425,1000,75],[290,370,525,370,78],[20,284,250,284,75],[246,310,246,540,76],[-4,560,-4,766,68],[1318,1110,1318,1380,90],[20,1030,250,1030,76]]){const n=Math.max(1,Math.floor(Math.hypot(c-a,d-b)/t));for(let i=0;i<=n;i++){const x=a+(c-a)*i/n,y=b+(d-b)*i/n;o.push([IX(y),IY(x),(x>1186?-.6:-.05)+.16])}}return o})();
function fixtures(){const G=NT.fx=new THREE.Group(),m=new THREE.InstancedMesh(new THREE.SphereGeometry(.035,10,8),new THREE.MeshBasicMaterial({color:tint(1,.60,.28).multiplyScalar(7)}),BEDL.length),M=new THREE.Matrix4();BEDL.forEach((q,i)=>{const p=P(...q);m.setMatrixAt(i,M.makeTranslation(p.x,p.y,p.z))});m.frustumCulled=false;m.userData.tree=1;G.add(m);
  const h=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,vertexShader:'varying vec2 v;void main(){v=uv-.5;vec4 c=viewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);c.xy+=(uv-.5)*1.15;gl_Position=projectionMatrix*c;}',fragmentShader:'varying vec2 v;void main(){float k=pow(max(0.,1.-length(v)*2.),2.6);gl_FragColor=vec4(vec3(.62,.30,.09)*k*.42,1.);}'}),BEDL.length);BEDL.forEach((q,i)=>{const p=P(...q);h.setMatrixAt(i,M.makeTranslation(p.x,p.y+.06,p.z))});h.frustumCulled=false;h.renderOrder=23;h.userData.tree=1;G.add(h);G.visible=false;S.add(G)}
function fire(){const G=new THREE.Group(),cx=(IX(640)+IX(694))/2,cy=(IY(166)+IY(222))/2,cz=-.10;const fm=new THREE.ShaderMaterial({uniforms:{uTime},transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    vertexShader:'attribute vec4 fl;varying vec2 v;varying float s;uniform float uTime;void main(){v=uv;s=fl.w;vec4 c=modelViewMatrix*vec4(fl.xyz,1.);float h=.36+.16*fract(s*5.3)+.05*sin(uTime*(5.+s*3.)+s*20.);c.xy+=vec2((uv.x-.5)*.30,uv.y*h);gl_Position=projectionMatrix*c;}',
    fragmentShader:`varying vec2 v;varying float s;uniform float uTime;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){vec2 p=v;float t=uTime*1.9+s*31.;p.x+=(n(vec2(p.x*3.+s*9.,p.y*3.2-t))-.5)*.46*p.y+(n(vec2(s*7.,p.y*7.-t*1.7))-.5)*.16*p.y;float w=mix(.30,.0,pow(p.y,1.25))*(1.-smoothstep(.10,.0,p.y)*.35);float d=1.-smoothstep(0.,1.,abs(p.x-.5)/max(w,.004));d*=smoothstep(1.,.72,p.y)*(.62+.6*n(vec2(p.x*7.,p.y*6.-t*1.5)));float c=clamp(d*1.55,0.,1.);
    vec3 e=mix(vec3(.9,.10,.012),vec3(2.6,.78,.11),smoothstep(.12,.55,c));e=mix(e,vec3(3.8,2.0,.62),smoothstep(.6,1.,c)*(1.-p.y*.7));e=mix(e,vec3(.12,.22,.95),(1.-smoothstep(0.,.13,p.y))*.45);gl_FragColor=vec4(e*c,c*.55);}`});
  const K=11,g=new THREE.InstancedBufferGeometry(),q=new THREE.PlaneGeometry(1,1);g.setAttribute('position',q.attributes.position);g.setAttribute('uv',q.attributes.uv);g.setIndex(q.index);const f=new Float32Array(K*4);for(let i=0;i<K;i++){const r=k=>{const x=Math.sin(i*91.7+k*47.3)*43758.5;return x-Math.floor(x)},p=P(cx+(i/(K-1)-.5)*.72,cy+(r(2)-.5)*.26,cz-.03);f.set([p.x,p.y,p.z,r(3)],i*4)}g.setAttribute('fl',new THREE.InstancedBufferAttribute(f,4));g.instanceCount=K;
  const fo=new THREE.Mesh(g,fm);fo.frustumCulled=false;fo.renderOrder=22;G.add(fo);
  const hg=new THREE.Mesh(new THREE.PlaneGeometry(2.6,2.1),new THREE.ShaderMaterial({uniforms:{uTime},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,vertexShader:'varying vec2 v;void main(){v=uv;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);c.xy+=(uv-.5)*vec2(2.6,2.1);gl_Position=projectionMatrix*c;}',fragmentShader:'varying vec2 v;uniform float uTime;void main(){float r=length((v-.5)*2.),k=pow(max(0.,1.-r),2.6)*(.80+.13*sin(uTime*7.1)+.09*sin(uTime*12.7+1.));gl_FragColor=vec4(vec3(.30,.105,.022)*k,1.);}'}));hg.position.copy(P(cx,cy,cz+.22));hg.renderOrder=23;hg.frustumCulled=false;G.add(hg);
  S.add(G);NT.fire=G}
// ---------------------------------------------------------------- trees around the plot: real 3D trees, three levels of detail
const TR={l:[],on:true};
async function trees(){
  const {meta:q,bin}=await (await fetch(A+'tree.json')).json(),buf=Uint8Array.from(atob(bin),c=>c.charCodeAt(0)).buffer,k=q.R/32767,Qv=new Int16Array(buf,0,q.n*12),Lt=new Uint8Array(buf,q.lt,q.n*5);
  const leafT=T('leaf.webp',false),barkT=T('bark.webp',true);
  const head=`attribute vec4 lt;attribute float sk;varying vec3 vC;varying vec2 vU;uniform float uTime;uniform vec3 sunC,hz;
    vec3 lightAt(vec3 n,vec3 nc,out float s,vec3 L){mat3 m=mat3(instanceMatrix);vec3 l=normalize(L*m);float t=max(0.,lt.x*${q.S.toFixed(1)}+dot(lt.yzw*2.-1.,l)*${q.S.toFixed(1)});s=exp(-t*.62);return normalize(m*n);}`;
  const sun=`vec3(${SUN.toArray().map(x=>x.toFixed(4)).join()})`;
  const leaf=new THREE.ShaderMaterial({uniforms:{t:{value:leafT},uTime,sunC:{value:new V3(9.,7.1,5.)},hz:{value:new V3(.60,.69,.66)}},side:THREE.DoubleSide,alphaToCoverage:true,
    vertexShader:`attribute vec4 card;attribute vec2 cuv;${head}
    void main(){vec3 L=instanceMatrix[3].z>-5.?vec3(${SUNF.toArray().map(x=>x.toFixed(4)).join()}):${sun};vec4 w0=instanceMatrix*vec4(position,1.);float r=card.w,r2=fract(r*7.31),id=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9,78.2)))*437.5);
      vec3 q=position-vec3(${q.c.map(x=>x.toFixed(2)).join()});vec3 nc=normalize(q*vec3(1.,.8,1.)+vec3(0.,.35,0.));vec3 n=card.xyz*sign(dot(card.xyz,nc)+1e-4);float s;vec3 nn=lightAt(normalize(mix(n,nc,.45)),nc,s,L);
      float d=dot(nn,L),lit=clamp(d*.8+.2,0.,1.),thr=pow(clamp(dot(normalize(w0.xyz-cameraPosition),L)*.5+.5,0.,1.),3.);
      vec3 al=mix(vec3(.031,.052,.017),vec3(.042,.064,.021),r2)*mix(vec3(.84,.96,.92),vec3(1.16,1.04,.92),id);
      vec3 sky=mix(vec3(.16,.19,.10),vec3(.95,1.12,1.35),clamp(nn.y*.5+.5,0.,1.))*(sk*1.25+.035);
      vC=al*(sunC*s*lit*.62+sky*vec3(3.1,2.9,2.4)+vec3(4.2,3.7,2.6)*smoothstep(-6.,2.,w0.z)+vec3(1.25,1.05,.72))+al*vec3(1.15,1.12,.42)*sunC*s*(.10+.45*thr);
      vec4 w=w0;float wv=uTime*.9+w0.x*.35+w0.z*.3;w.xyz+=vec3(sin(wv+r*6.)*.012,sin(wv*1.7+r*9.)*.007,cos(wv*.8+r*4.)*.012);vU=cuv;vec4 mv=viewMatrix*w;
      float D=-mv.z;if(uN>.01){vec3 nl_=vec3(0.),nd_=vec3(0.);float ns_=0.;for(int i=0;i<32;i++){vec3 e_=NLp[i].xyz-w0.xyz;float r2_=dot(e_,e_),k_=NLp[i].w>4.?NLp[i].w*2.3/(r2_+22.):NLp[i].w/(r2_+1.6);nd_+=e_*k_/sqrt(r2_+.01);ns_+=k_;}nd_=normalize(nd_+vec3(0.,.0001,0.));vC=al*(vec3(.030,.046,.092)*(sk*1.3+.10)*(nn.y*.35+.75)+vec3(1.,.70,.40)*ns_*4.6*(max(0.,dot(nn,nd_))*.75+.30)*exp(-max(0.,lt.x*8.+dot(lt.yzw*2.-1.,normalize(nd_*mat3(instanceMatrix)))*8.)*.30));vC*=1.55;}vC*=1.+.62*smoothstep(22.,62.,D);vC=mix(vC,mix(hz,vec3(.020,.028,.060),uN),clamp((D-24.)/250.,0.,.26));gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform sampler2D t;varying vec3 vC;varying vec2 vU;void main(){vec4 c=texture2D(t,vU);float l_=log2(max(length(fwidth(vU))*724.,1.));c.a*=1.+min(l_,2.)*.10+max(0.,l_-2.)*.30;float a=clamp((c.a-.45)/max(fwidth(c.a),.001)+.5,0.,1.);if(a<.08)discard;gl_FragColor=vec4(vC*(.22+1.75*c.r*c.r)*mix(vec3(.42,.50,.55),vec3(1.62,1.48,1.25),c.g*c.g*.55+c.g*.45)*1.12,a);}`});
  nightTrees(leaf);const bark=new THREE.ShaderMaterial({uniforms:{t:{value:barkT},uTime,sunC:{value:new V3(9.,7.1,5.)}},
    vertexShader:`${head}varying vec3 vN;varying vec3 vP;void main(){float s;vec3 L=${sun},n=lightAt(normal,normal,s,L);vec4 w=instanceMatrix*vec4(position,1.);vP=position;vN=normal;vC=sunC*s*max(dot(n,L),0.)*.75+vec3(.62,.70,.78)*(sk*.9+.08);if(uN>.01){float q_=0.;for(int i=0;i<32;i++){vec3 e_=NLp[i].xyz-w.xyz;float r2_=dot(e_,e_);q_+=(NLp[i].w>4.?NLp[i].w*2.3/(r2_+22.):NLp[i].w/(r2_+1.6))*max(0.,dot(n,normalize(e_)));}vC=vec3(.022,.034,.070)+vec3(1.,.70,.40)*q_*2.6;}gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`uniform sampler2D t;varying vec3 vC,vN,vP;void main(){vec3 n=abs(normalize(vN));n/=n.x+n.z+.001;vec3 c=texture2D(t,vP.zy*vec2(1.6,.55)).rgb*n.x+texture2D(t,vP.xy*vec2(1.6,.55)).rgb*n.z;gl_FragColor=vec4(c*vC*.62,1.);}`});
  nightTrees(bark);const mk=(step,sc)=>{   // fewer, larger cards further away; the same leaf size on every one
    const m=Math.floor(q.n/step),pos=new Float32Array(m*12),cu=new Float32Array(m*8),cd=new Float32Array(m*16),lt=new Uint8Array(m*16),sk=new Uint8Array(m*4),ix=new Uint32Array(m*6),f=sc*.62,a=new V3(),b=new V3();
    for(let i=0;i<m;i++){const o=i*12,c=[0,0,0];for(let j=0;j<12;j++)c[j%3]+=Qv[o+j]*k/4;a.set(Qv[o+3]-Qv[o],Qv[o+4]-Qv[o+1],Qv[o+5]-Qv[o+2]);b.set(Qv[o+9]-Qv[o],Qv[o+10]-Qv[o+1],Qv[o+11]-Qv[o+2]);a.cross(b).normalize();const r=(i*.61803)%1,ou=(i%2)*.5,ov=((i>>1)%2)*.5;
      for(let j=0;j<4;j++){const v=i*4+j;for(let h=0;h<3;h++){pos[v*3+h]=c[h]+(Qv[o+j*3+h]*k-c[h])*sc*1.18;cd[v*4+h]=a.getComponent(h)}cd[v*4+3]=r;cu[v*2]=ou+[0,1,1,0][j]*f;cu[v*2+1]=ov+[0,0,1,1][j]*f;for(let h=0;h<4;h++)lt[v*4+h]=Lt[i*5+h];sk[v]=Lt[i*5+4]}
      ix.set([0,1,2,0,2,3].map(x=>x+i*4),i*6)}
    const g=new THREE.BufferGeometry(),B=(n,x,s,z)=>g.setAttribute(n,new THREE.BufferAttribute(x,s,z));B('position',pos,3);B('cuv',cu,2);B('card',cd,4);B('lt',lt,4,true);B('sk',sk,1,true);g.setIndex(new THREE.BufferAttribute(ix,1));return g};
  const bk=n=>{const g=new THREE.BufferGeometry(),p=new Int16Array(buf,q.b[0],q.bv*3),l=new Uint8Array(buf,q.b[3],q.bv*5),lt=new Uint8Array(q.bv*4),sk=new Uint8Array(q.bv);for(let i=0;i<q.bv;i++){for(let h=0;h<4;h++)lt[i*4+h]=l[i*5+h];sk[i]=l[i*5+4]}
    g.setAttribute('position',new THREE.BufferAttribute(Float32Array.from(p,x=>x*k),3));g.setAttribute('normal',new THREE.BufferAttribute(Float32Array.from(new Int8Array(buf,q.b[1],q.bv*3),x=>x/127),3));g.setAttribute('lt',new THREE.BufferAttribute(lt,4,true));g.setAttribute('sk',new THREE.BufferAttribute(sk,1,true));g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf,q.b[4],n),1));return g};
  // where they stand: plan feet, height, size, turn
  const pl=[],r=(i,s)=>{const x=Math.sin(i*127.1+s*311.7)*43758.5453;return x-Math.floor(x)},add=(px,py,z,s)=>{const i=pl.length;pl.push([fx(px+(r(i,1)-.5)*2.4),fy(py+(r(i,2)-.5)*3),z,s*(.88+.26*r(i,3)),r(i,4)*6.283,.92+.2*r(i,5)])};
  const AT=(ix,iy,z,h)=>add(IX(iy),IY(ix),z,h);
  for(let x=-330;x<1900;x+=62){AT(x,-120-(x%3)*14,-.35,1.0+.12*((x/62|0)%3));if((x/62|0)%2)AT(x+20,-215,-.3,1.45)}
  for(let x=-330;x<2300;x+=64){AT(x,(x<1230?1440:1560)+(x%3)*12,-.35,1.0+.12*((x/64|0)%3));if((x/64|0)%2)AT(x+24,(x<1230?1545:1660),-.3,1.5)}
  for(let y=-60;y<1460;y+=70){AT(-400-(y%3)*12,y,-.35,1.05+.12*((y/70|0)%3));if((y/70|0)%2)AT(-500,y+30,-.3,1.55)}
  for(let x=-320;x<1900;x+=44)AT(x,-96,-2.75,.86);for(let x=-320;x<2300;x+=44)AT(x,x<1230?1408:1500,-2.75,.86);for(let y=-60;y<1440;y+=44)AT(-345,y,-2.75,.86);
  for(let y=-500;y<2100;y+=78)AT(2700+(y%3)*20,y,-.8,1.3);
  const n=pl.length,M=new THREE.Matrix4(),Qn=new THREE.Quaternion(),up=new V3(0,1,0);TR.p=pl.map(([x,y,z,s,a,h])=>{const p=P(x,y,z);return {m:new THREE.Matrix4().compose(p,Qn.setFromAxisAngle(up,a),new V3(s,s*h,s)),x:p.x,y:p.y+4.4*s,z:p.z,r:3.9*s}});
  const pair=(a,b)=>[new THREE.InstancedMesh(a,leaf,n),new THREE.InstancedMesh(b,bark,n)].map(o=>{o.frustumCulled=false;o.count=0;o.userData.tree=1;o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);S.add(o);return o});
  const full=bk(q.bi),trunk=bk(q.trunk),g1=mk(4,2),g2=mk(16,3.7);TR.l=[small?null:pair(mk(1,1),full),pair(g1,full),pair(g2,trunk)];TR.far=pair(g2,trunk);TR.far.forEach(o=>{TR.p.forEach((t,i)=>o.setMatrixAt(i,t.m));o.count=n;o.visible=false});
}
const TF=new THREE.Frustum(),TM=new THREE.Matrix4(),TS=new THREE.Sphere();
function growTrees(){   // nearest trees get every leaf; trees out of view are skipped
  if(!TR.p)return;cam.updateMatrixWorld();TF.setFromProjectionMatrix(TM.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));const c=[0,0,0],v=[];
  for(const t of TR.p){const d=Math.hypot(t.x-cam.position.x,t.y-cam.position.y,t.z-cam.position.z);TS.center.set(t.x,t.y,t.z);TS.radius=t.r;if(TR.on&&TF.intersectsSphere(TS))v.push([d-t.r*.5,t])}
  v.sort((a,b)=>a[0]-b[0]);v.forEach(([d,t],i)=>{let l=small?(d<13&&i<7?1:2):(!TR.lo&&d<15&&i<9?0:d<(TR.lo?16:40)&&i<(TR.lo?8:44)?1:2);TR.l[l].forEach(o=>o.setMatrixAt(c[l],t.m));c[l]++});
  TR.l.forEach((p,l)=>p&&p.forEach(o=>{o.count=c[l];o.visible=c[l]>0;o.instanceMatrix.needsUpdate=true}))}
const DM={};function solid(){for(const o of sprites){const k=o.material.map,m=DM[k.uuid]||(DM[k.uuid]=new THREE.MeshBasicMaterial({map:k,alphaTest:.55,colorWrite:false,side:THREE.DoubleSide,transparent:true})),d=new THREE.Mesh(o.geometry,m);d.renderOrder=2;d.userData.solid=1;o.add(d)}}
const GLp=[[20,284],[95,284],[172,284],[250,284],[246,386],[246,462],[246,540],[-4,560],[-4,628],[-4,697],[-4,766],[520,1000],[610,1000],[700,1000],[790,1000],[290,370],[370,370],[450,370]].map(([x,y])=>P(IX(y),IY(x),.15));
function lawn(){
  const n=small?11000:38000,g=new THREE.BufferGeometry(),v=[],u=[];
  for(let k=0;k<4;k++){const a=k*1.7+.3,c=Math.cos(a),s=Math.sin(a),w=.006,h=.05+.022*k,l=.02+.008*k,ox=(k%2-.5)*.035,oz=((k>>1)-.5)*.035;v.push(ox-w*c,0,oz-w*s,ox+w*c,0,oz+w*s,ox+l*s,h,oz-l*c);u.push(0,0,1)}
  g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('tip',new THREE.Float32BufferAttribute(u,1));
  const m=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  m.onBeforeCompile=q=>{q.uniforms.uTime=uTime;q.vertexShader='attribute float tip;varying float vT;varying vec3 vP;uniform float uTime;\n'+q.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvT=tip;{vec4 w=instanceMatrix*vec4(transformed,1.);vP=w.xyz;transformed.x+=tip*sin(uTime*1.3+w.x*2.+w.z)*.008;}');
    q.fragmentShader='varying float vT;varying vec3 vP;varying vec3 vL;uniform float uN;\n'+q.fragmentShader.replace('#include <color_fragment>','float n_=fract(sin(dot(floor(vP.xz*14.),vec2(12.9,78.2)))*43758.5);diffuseColor.rgb=mix(vec3(.030,.058,.014),vec3(.150,.225,.060),vT)*(.75+.5*n_)*1.25;diffuseColor.rgb*=mix(vec3(1.),vec3(.070,.085,.115)+vL,uN);');q.uniforms.uN=U.uN;q.uniforms.GL_={value:GLp};q.vertexShader='varying vec3 vL;uniform float uN;uniform vec3 GL_['+GLp.length+'];\n'+q.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvL=vec3(0.);if(uN>.01)for(int i=0;i<'+GLp.length+';i++){vec3 e=GL_[i]-vP;float d=dot(e,e);vL+=vec3(1.,.66,.38)*.075/(d+.10);}')};
  const o=new THREE.InstancedMesh(g,m,n),M=new THREE.Matrix4(),Qn=new THREE.Quaternion(),up=new V3(0,1,0);let i=0;
  const R0=(a,b)=>a+Math.random()*(b-a);
  const G=[[4,20,536,296,2.4],[-150,20,2,290,1.2],[-150,620,2,1000,1.6],[264,975,790,1032,.3],[1996,300,2325,636,.5],[1646,330,1990,636,.7],[1230,1300,1650,1400,.6],[-130,612,0,770,.5]],w=G.reduce((a,q)=>a+q[4],0);
  while(i<n){let k=Math.random()*w,q=G[0];for(const c of G){q=c;if((k-=c[4])<0)break}const a_=R0(q[0],q[2]),x=IX(R0(q[1],q[3])),y=IY(a_);
    const s=R0(.7,1.35);M.compose(P(x,y,(a_>1186?G0:-.05)-.02),Qn.setFromAxisAngle(up,R0(0,6.28)),new V3(s,s*R0(.8,1.2),s));o.setMatrixAt(i++,M)}
  o.computeBoundingSphere();S.add(o);LAWN.push(o);
}
const WATER=[];
function waterAt([x0,y0,x1,y1],wz,canal){
  const g=new THREE.PlaneGeometry(x1-x0,y1-y0);g.rotateX(-Math.PI/2);
  const m=new THREE.MeshStandardMaterial({color:0,roughness:.04,transparent:true,depthWrite:false});lit(m,'out',{noocc:1,planar:1,water:1});const n=T('water_n.webp',false);
  const prev=m.onBeforeCompile;m.onBeforeCompile=s=>{prev(s);s.uniforms.wn={value:n};s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D wn;')
    .replace('#include <normal_fragment_maps>',`{vec2 p=vWP.xz;vec3 a=texture2D(wn,p*.17+vec2(uTime*.012,uTime*.009)).xyz*2.-1.;vec3 b=texture2D(wn,p*.31-vec2(uTime*.014,-uTime*.008)).xyz*2.-1.;vec2 q=(a.xy+b.xy)*.085;normal=normalize((viewMatrix*vec4(q.x,1.,q.y,0.)).xyz);}`)
    .replace('#include <opaque_fragment>',`float F_=.02+.98*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),5.);vec3 deep=${canal?'vec3(.02,.20,.19)*.5':'vec3(.006,.050,.20)*.62*mix(1.,.45,uN)'};gl_FragColor=vec4(outgoingLight+deep*${canal?'1.':'.46'}*(1.-F_),${canal?'1.':'clamp(F_+.46,0.,1.)'});`)};
  m.customProgramCacheKey=()=>canal?'canal':'water';m.blending=THREE.CustomBlending;m.blendSrc=THREE.OneFactor;m.blendDst=THREE.OneMinusSrcAlphaFactor;
  water=new THREE.Mesh(g,m);WATER.push(water);water.position.copy(P((x0+x1)/2,(y0+y1)/2,wz));water.renderOrder=10;S.add(water);
}
// ---------------------------------------------------------------- the river: wind waves from a real spectrum + a live ripple simulation at the dock
const RV={};
function river([x0,y0,x1,y1],wz){
  const sz=small?128:256,q=new THREE.Mesh(new THREE.PlaneGeometry(2,2)),qc=new THREE.OrthographicCamera(-1,1,1,-1,0,1);q.frustumCulled=false;let sd=11;const rnd=()=>{sd=(sd*16807)%2147483647;return sd/2147483647};
  const vs='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',tg=(w,h,mip)=>new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,depthBuffer:false,wrapS:mip?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping,wrapT:mip?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping,generateMipmaps:!!mip,minFilter:mip?THREE.LinearMipmapLinearFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,anisotropy:mip?aniso:1});
  // each patch holds waves whose length fits the patch; speed follows w^2 = g k + (surface tension) k^3
  RV.c=[[19.3,2.1,8,.050,small?18:30,.55],[6.1,.42,2.1,.100,small?22:38,.8],[1.9,.075,.42,.135,small?24:44,1.15]].map(([L,lo,hi,sl,n,sp])=>{
    const w=[],W0=2.45;let g=0;while(w.length<n&&g++<4e4){const lam=Math.exp(Math.log(lo)+rnd()*Math.log(hi/lo)),an=W0+(rnd()+rnd()+rnd()-1.5)*1.5*sp,k=6.28318/lam,a=Math.round(Math.cos(an)*k*L/6.28318),b=Math.round(Math.sin(an)*k*L/6.28318);if(!a&&!b||w.some(z=>z[0]===a&&z[1]===b))continue;const kk=Math.hypot(a,b)*6.28318/L;w.push([a,b,kk,Math.sqrt(9.81*kk+7.3e-5*kk**3),rnd()*6.283,.6+.8*rnd()])}
    const e=Math.sqrt(w.reduce((s,z)=>s+z[5]*z[5]*.5,0));w.forEach(z=>z.push(sl*z[5]/e/z[2]));   // slope of each wave, then its height
    const m=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{K:{value:w.map(z=>new THREE.Vector3(z[0],z[1],z[6]))},F:{value:new Float32Array(w.length)}},vertexShader:vs,
      fragmentShader:`varying vec2 v;uniform vec3 K[${w.length}];uniform float F[${w.length}];void main(){float h=0.;vec2 s=vec2(0.);for(int i=0;i<${w.length};i++){float p=6.2831853*dot(K[i].xy,v)-F[i],c=cos(p),n=sin(p);h+=K[i].z*(c+.18*cos(2.*p));s-=K[i].z*K[i].xy*(n+.36*sin(2.*p));}s*=${(6.2831853/L).toFixed(5)};gl_FragColor=vec4(h*10.,s,dot(s,s));}`});
    return {L,w,m,t:tg(sz,sz,1)}});
  // ripple patch in front of the dock
  const a0=P(fx(66),fy(85.6),0),a1=P(fx(-6),fy(134),0),rx=Math.min(a0.x,a1.x),rz=Math.min(a0.z,a1.z),rw=Math.abs(a1.x-a0.x),rh=Math.abs(a1.z-a0.z),nx=small?256:448,ny=Math.round(nx*rh/rw/2)*2;RV.b=new THREE.Vector4(rx,rz,rw,rh);
  RV.s=[tg(nx,ny),tg(nx,ny)];RV.post=[-1.4,14.5,30,45.5,60.9].map(a=>{const p=P(fx(a),fy(90.55),0);return new THREE.Vector2(p.x,p.z)});
  RV.m=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{u:{value:null},A:{value:RV.c[0].t.texture},B:{value:RV.c[1].t.texture},b:{value:RV.b},d:{value:new THREE.Vector4(0,0,0,0)},ps:{value:RV.post}},vertexShader:vs,
    fragmentShader:`varying vec2 v;uniform sampler2D u,A,B;uniform vec4 b,d;uniform vec2 ps[5];void main(){vec2 e=vec2(${(1/nx).toFixed(7)},${(1/ny).toFixed(7)});vec4 c=texture2D(u,v);float n=texture2D(u,v+vec2(e.x,0.)).x+texture2D(u,v-vec2(e.x,0.)).x+texture2D(u,v+vec2(0.,e.y)).x+texture2D(u,v-vec2(0.,e.y)).x;
      float h=2.*c.x-c.y+.18*(n-4.*c.x);vec2 p=b.xy+v*b.zw;h=mix(h,c.x,.006);h*=.9965;vec2 g=min(v,1.-v)*b.zw;h*=1.-.10*(1.-smoothstep(0.,1.6,min(g.x,g.y>g.x?g.x:(v.y<.5?g.y:9.))));
      for(int i=0;i<5;i++){vec2 r=abs(p-ps[i]);float k=max(r.x,r.y);if(k<.21){float w=textureLod(A,p/${RV.c[0].L.toFixed(1)},0.).x+textureLod(B,p/${RV.c[1].L.toFixed(1)},0.).x;h=mix(h,-w*.85,.35);}}
      float q=length(p-d.xy);h+=d.z*exp(-q*q*90.)*(1.-q*q*90.);gl_FragColor=vec4(clamp(h,-3.,3.),c.x,0.,1.);}`});
  let acc=0,next=2,lt=0;const run=(m,t)=>{q.material=m;R.setRenderTarget(t);R.render(q,qc)};
  R.setRenderTarget(RV.s[0]);R.clear();R.setRenderTarget(RV.s[1]);R.clear();R.setRenderTarget(null);
  RV.drop=(x,z,a=1.1)=>RV.q=[x,z,a];
  RV.step=()=>{const t=uTime.value,dt=Math.min(.1,Math.max(0,t-lt));lt=t;const ac=R.autoClear;R.autoClear=false;
    for(const c of RV.c){const f=c.m.uniforms.F.value;c.w.forEach((z,i)=>f[i]=(z[3]*t+z[4])%6.2831853);run(c.m,c.t)}
    acc+=dt;let n=0;while(acc>=1/60&&n++<4){acc-=1/60;const u=RV.m.uniforms;if(!RV.q&&t>next){next=t+3+Math.random()*6;RV.q=[rx+rw*(.08+.84*Math.random()),rz+rh*(.15+.6*Math.random()),.35+.5*Math.random()]}
      if(RV.q){u.d.value.set(...RV.q,0);RV.q=null}else u.d.value.z=0;u.u.value=RV.s[0].texture;run(RV.m,RV.s[1]);RV.s.reverse()}if(acc>.2)acc=0;
    RV.U.rs.value=RV.s[0].texture;R.setRenderTarget(null);R.autoClear=ac};
  // the surface itself: denser towards the house, lifted by the longer waves
  const W=x1-x0,H=y1-y0,sx=small?120:300,sy=small?50:130,g=new THREE.PlaneGeometry(W,H,sx,sy);g.rotateX(-Math.PI/2);{const p=g.attributes.position;for(let i=0;i<p.count;i++){const a=Math.max(0,.5-p.getZ(i)/H),b=p.getX(i)/W*2;p.setZ(i,(.5-a**1.9)*H);p.setX(i,Math.sign(b)*Math.abs(b)**1.7*W/2)}}
  const m=new THREE.MeshStandardMaterial({color:0,roughness:.05,transparent:true,depthWrite:false});lit(m,'out',{noocc:1,planar:1,water:1});const T_=RV.c.map(c=>c.L.toFixed(1));
  RV.U={wA:{value:RV.c[0].t.texture},wB:{value:RV.c[1].t.texture},wC:{value:RV.c[2].t.texture},rs:{value:null},rb:{value:RV.b}};
  const prev=m.onBeforeCompile;m.onBeforeCompile=s=>{prev(s);Object.assign(s.uniforms,RV.U);
    s.vertexShader='uniform sampler2D wA,wB;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>\n{vec2 p=(modelMatrix*vec4(position,1.)).xz;vec4 a=textureLod(wA,p/${T_[0]},1.),b=textureLod(wB,mat2(.8,.6,-.6,.8)*p/${T_[1]},2.);float n=1.-smoothstep(18.,60.,distance(p,cameraPosition.xz));transformed.y+=(a.x+b.x)*.1*n;transformed.xz-=a.yz*.25*n;}`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nuniform sampler2D wA,wB,wC,rs;uniform vec4 rb;vec3 rvN;float rvS,rvH,rvD;`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        {vec2 p=vWP.xz;const mat2 r1=mat2(.8,.6,-.6,.8),r2=mat2(.28,-.96,.96,.28);vec4 a=texture2D(wA,p/${T_[0]}),b=texture2D(wB,r1*p/${T_[1]}),c=texture2D(wC,r2*p/${T_[2]});
        float gu=.72+.42*sin(p.x*.071+uTime*.05+2.*sin(p.y*.043-uTime*.03))*sin(p.y*.11-uTime*.04+p.x*.02);
        vec2 sl=a.yz+(b.yz*r1)*gu+(c.yz*r2)*gu*gu;float var=max(0.,a.w-dot(a.yz,a.yz))+gu*gu*max(0.,b.w-dot(b.yz,b.yz))+gu*gu*gu*gu*max(0.,c.w-dot(c.yz,c.yz));
        vec2 q=(p-rb.xy)/rb.zw;if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.){vec2 e=vec2(${(1/nx).toFixed(7)},${(1/ny).toFixed(7)});vec2 k=vec2(texture2D(rs,q+vec2(e.x,0.)).x-texture2D(rs,q-vec2(e.x,0.)).x,texture2D(rs,q+vec2(0.,e.y)).x-texture2D(rs,q-vec2(0.,e.y)).x)/(2.*e*rb.zw)*.1;vec2 f=smoothstep(vec2(0.),vec2(.06),q)*smoothstep(vec2(0.),vec2(.06),1.-q);sl+=clamp(k,-.6,.6)*f.x*smoothstep(0.,.1,1.-q.y);}
        rvN=normalize(vec3(-sl.x,1.,-sl.y));rvS=var;rvD=dot(sl,normalize(vec2(-.64,-.60)));rvH=a.x+b.x;roughnessFactor=clamp(sqrt(sqrt(.0004+var*2.)),.03,.5);}`)
      .replace('#include <normal_fragment_maps>','{vec3 V_=normalize(cameraPosition-vWP);float nv=dot(rvN,V_);if(nv<.02)rvN=normalize(rvN+V_*(.02-nv));normal=normalize((viewMatrix*vec4(rvN,0.)).xyz);}')
      .replace("ru_+=wn_.xz*.055;","{vec3 vd_=normalize(vWP-cameraPosition);vec2 fw_=normalize(vd_.xz);float al_=dot(rvN.xz,fw_),ac_=dot(rvN.xz,vec2(-fw_.y,fw_.x));ru_+=vec2(ac_*.10,-al_*.24);}").replace('float ld_=.6;','float ld_=.4+min(3.5,sqrt(rvS)*16.);')
      .replace('#include <opaque_fragment>',`vec3 V=normalize(cameraPosition-vWP),L=vec3(${SUN.toArray().map(x=>x.toFixed(4)).join()}),Hh=normalize(V+L);float nv=max(dot(rvN,V),.02),nl=max(dot(rvN,L),0.),nh=max(dot(rvN,Hh),0.),vh=max(dot(V,Hh),0.);
        float F_=.02+.98*pow(1.-nv,5.);F_=mix(F_,F_*.72,smoothstep(.0,.03,rvS));
        float a2=clamp(.00055+rvS*2.,.0006,.12),dd=nh*nh*(a2-1.)+1.,Dg=a2/(3.14159*dd*dd),Vg=.5/max(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2),.02);
        vec3 glare=${SUNC}*nl*min(Dg*Vg*(.02+.98*pow(1.-vh,5.)),14.);
        vec3 deep=vec3(.02,.20,.19)*.5*mix(vec3(1.),vec3(.10,.075,.115),uN),body=deep*max(.35,1.+.06*clamp(rvH,-3.,3.)-1.15*clamp(rvD,-.45,.45))+vec3(.010,.055,.040)*(1.-uN)*pow(max(0.,dot(V,-L)*.5+.5),2.)*max(0.,.5+rvH*.3);
        if(uRefl<.01||abs(vWP.y-uMirY)>.3)outgoingLight*=.42;
        gl_FragColor=vec4(outgoingLight+body*(1.-F_)+glare*uSun,1.);`)};
  m.customProgramCacheKey=()=>'river';m.blending=THREE.CustomBlending;m.blendSrc=THREE.OneFactor;m.blendDst=THREE.OneMinusSrcAlphaFactor;
  const o=new THREE.Mesh(g,m);o.frustumCulled=false;WATER.push(o);o.position.copy(P((x0+x1)/2,(y0+y1)/2,wz));o.renderOrder=10;S.add(o);RV.o=o;RV.box=new THREE.Box3(P(x0,y1,wz-.3).min(P(x1,y0,wz+.3)),P(x0,y1,wz-.3).max(P(x1,y0,wz+.3)));RV.step();
}
// ---------------------------------------------------------------- walking: where a person fits
const CS=.08, RAD=.24; let GX0,GY0,GW,GH,ST,PU,PD;
// grids 0,1,2 are the floors; 3 is the stair from ground to second, 4 from second to third
function walkmap(){
  const s=D.scene;GX0=-.9;GY0=-29.6;GW=Math.ceil(42.6/CS);GH=Math.ceil(73/CS);
  const g=new Uint8Array(GW*GH),fill=(x0,y0,x1,y1,v)=>{const a=Math.max(0,Math.ceil((x0-GX0)/CS-.5)),b=Math.min(GW-1,Math.floor((x1-GX0)/CS-.5)),c=Math.max(0,Math.ceil((y0-GY0)/CS-.5)),d=Math.min(GH-1,Math.floor((y1-GY0)/CS-.5));for(let j=c;j<=d;j++)for(let i=a;i<=b;i++)g[j*GW+i]=v};
  for(const q of s.walk[0])fill(...q,1);for(const p of s.pool)fill(p[0]-.3,p[1]-.3,p[2]+.3,p[3]+.3,0);
  fill(IX(1194)-.24-RAD+.05,IY(377)-.93-RAD+.05,IX(1194)+.24+RAD-.05,IY(377)+.93+RAD-.05,0);
  for(const [n_,x0,y0,x1,y1] of s.rects[0]){if(/^(pool|water|deck|seat|pit|fire[tb]$|ceil|floor|soff)/.test(n_)&&!/^(seat|pit|fire)/.test(n_))continue;const e=/^(LV|KS|DIN|TUBC|PUFF|CTAB|DRUM|STOOL|LOUNGE|OSF|BANQ|DAY|WAVE|dining|modern|side|potted|ceramic|drape|BED|TUB|OTUB|WC|BASIN|SHOWER|planter|bench|topi)/.test(n_)?RAD-.08:/^(ral|gz|glass)/.test(n_)?RAD-.05:RAD-.02;fill(x0-e,y0-e,x1+e,y1+e,0)}
  const t=s.steps;fill(t.x0+.4,t.y0-.6,t.x1-.4,t.y1+.6,1);
  const seen=new Uint8Array(GW*GH),q=[];grid=[g];{const c0=near(cell([IX(780),IY(1010)]),0);q.push(c0);seen[c0]=1}while(q.length){const c=q.pop();for(const o of [1,-1,GW,-GW]){const n=c+o;if(g[n]&&!seen[n]){seen[n]=1;q.push(n)}}}grid=[seen];
}
const ss=THREE.MathUtils.smoothstep,cl01=t=>Math.max(0,Math.min(1,t)),floorOf=()=>0;
// height of the ground: the house and terraces are level, the street side is four steps down
const gz=(x,y)=>{if(!D)return 0;const t=D.scene.steps;if(x>t.x0-.5&&x<t.x1+.3&&y<t.y1+.02&&y>t.y0-.02)return G0*Math.ceil(cl01((t.y1-y)/(t.y1-t.y0))*4)/4*1;if(y>=t.y1&&x>IX(1046)&&x<IX(900))return 0;if(y<IY(1284)||y<IY(1190)&&x>IX(900)&&x<IX(600)||x>IX(412)&&y<IY(1224))return y>IY(1284)&&x>IX(412)&&x<IX(300)?0:G0;return 0};
const zAt=(x,y,g)=>gz(x,y),onStair=()=>false;
const cell=([x,y])=>Math.max(0,Math.min(GH-1,Math.floor((y-GY0)/CS)))*GW+Math.max(0,Math.min(GW-1,Math.floor((x-GX0)/CS))), pos=c=>[GX0+(c%GW+.5)*CS,GY0+(Math.floor(c/GW)+.5)*CS];
const free=(x,y,f=me.g)=>{const i=Math.floor((x-GX0)/CS),j=Math.floor((y-GY0)/CS);return i>=0&&j>=0&&i<GW&&j<GH&&grid[f][j*GW+i]===1};
function near(c,f=me.g){const g=grid[f];if(g[c])return c;const i0=c%GW,j0=Math.floor(c/GW);for(let r=1;r<200;r++){let b=-1,bd=1e9;for(let a=-r;a<=r;a++)for(const [i,j] of[[i0+a,j0-r],[i0+a,j0+r],[i0-r,j0+a],[i0+r,j0+a]])if(i>=0&&j>=0&&i<GW&&j<GH&&g[j*GW+i]){const d=(i-i0)**2+(j-j0)**2;if(d<bd)bd=d,b=j*GW+i}if(b>=0)return b}return c}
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
  let c=o;for(let n=0;n<3;n++){const e=[c[0]];for(let i=0;i<c.length-1;i++){const p=c[i],q=c[i+1];const l_=Math.hypot(q[0]-p[0],q[1]-p[1]),t=Math.min(.25,.26/2**n/Math.max(l_,.01));if(i)e.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);if(i<c.length-2)e.push([q[0]+(p[0]-q[0])*t,q[1]+(p[1]-q[1])*t])}e.push(c[c.length-1]);c=e}
  return c.map(p=>[p[0],p[1],fl]);
}
function route(a,b,fa=me.g,fb=fa){let c=[],p=a,g=fa,ok=true;const leg=(q,gi)=>{const t=route1(p,q,gi);if(!t){ok=false;return}c=c.concat(t);p=q};
  if(ok)leg(b,g);if(!ok||!c.length)return null;
  const L=[0];for(let i=1;i<c.length;i++)L.push(L[i-1]+Math.max(1e-5,Math.hypot(c[i][0]-c[i-1][0],c[i][1]-c[i-1][1])));return{p:c,L,len:L[L.length-1]};
}
const along=(r,s)=>{s=Math.max(0,Math.min(r.len,s));let i=1;while(i<r.L.length-1&&r.L[i]<s)i++;const k=(s-r.L[i-1])/Math.max(1e-6,r.L[i]-r.L[i-1]),a=r.p[i-1],b=r.p[i];return[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,k<.5?a[2]:b[2]]};
// ---------------------------------------------------------------- visitor
const EYE=1.62, me={x:0,y:0,z:0,f:0,g:0,vx:0,vy:0,yaw:0,pitch:0,ty:0,tp:0,bob:0}, keys={}; let go=null,tour=null,stick=[0,0];
const v_=(n,ix,iy,lx,ly,lz)=>({n,f:0,a:[IX(iy),IY(ix)],l:[IX(ly),IY(lx),lz]}),VIEWS={ // where to stand, what to look at (plan picture points)
  front:v_('Arrival',2085,876,1180,876,2.75), entry:v_('Front door',1440,952,1180,930,2.9), foyer:v_('Foyer',1160,985,900,880,2.2), great:v_('Great room',1012,938,870,640,2.5), dining:v_('Dining',842,770,945,612,2.2), bar:v_('Wine bar',990,880,885,1060,1.5), kitchen:v_('Kitchen',1012,560,850,400,1.2), family:v_('Family room',1016,372,850,205,1.2),
  terr:v_('Terrace',556,618,800,870,1.9), pool:v_('Pool',292,1000,720,560,2.5), okit:v_('Outdoor kitchen',566,395,700,60,1.3), garden:v_('Garden',-96,392,620,600,1.5),
  suite:v_('Primary suite',388,1100,374,1278,1.45), pbath:v_('Primary bath',583,1176,577,1278,.95), dress:v_('Dressing room',706,1170,800,1250,1.2), bed1:v_('Bedroom 1',1044,1164,1185,1270,1.1), bed2:v_('Bedroom 2',1004,1166,900,1272,1.1), bed3:v_('Bedroom 3',1102,166,1205,60,1.1), bed4:v_('Bedroom 4',1008,166,880,60,1.1), bed5:v_('Bedroom 5',1222,426,1118,512,1.1)
};
const yawTo=(x,y,l)=>Math.atan2(-(l[0]-x),(l[1]-y)), pitchTo=(x,y,l,h=gz(me.x,me.y,me.g))=>Math.atan2(l[2]-EYE-h,Math.hypot(l[0]-x,l[1]-y)), wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
function walkTo(b,look,speed=1.55,cb,fb=me.g){const r=route([me.x,me.y],b,me.g,fb);if(!r)return;go={r,s:0,v:0,look,speed,cb,yaw0:me.ty}}
function goView(k,speed,cb){const v=VIEWS[k];if(speed==null){const r=route([me.x,me.y],v.a,me.g,v.f);speed=r?Math.max(2.3,Math.min(5.2,r.len*.24)):2.3}walkTo(v.a,v.l,speed,cb,v.f);mark(k);tabs(v.f)}
function mark(k){document.querySelectorAll('[data-v]').forEach(b=>{const on=b.dataset.v===k;b.setAttribute('aria-current',on?'true':'false');if(on&&b.scrollIntoViewIfNeeded)b.scrollIntoViewIfNeeded();});cur=k;if(k&&ready&&!Q.has('embed')){try{history.replaceState(null,'',location.pathname+location.search+'#'+k)}catch(e){}}}let cur='';
function startTour(){const seq=['entry','foyer','great','bar','kitchen','family','okit','terr','pool','suite','pbath','garden'];let i=0;tour=true;$('#tour').textContent='Stop the tour';$('#tour').setAttribute('aria-pressed','true');const nx=()=>{if(!tour)return;if(i>=seq.length)return stopTour();goView(seq[i++],1.5,()=>{tour=setTimeout(nx,2100)})};nx()}
function stopTour(){if(tour&&tour!==true)clearTimeout(tour);tour=null;$('#tour').textContent='Guided tour';$('#tour').setAttribute('aria-pressed','false')}
const damp=(a,b,l,dt)=>a+(b-a)*(1-Math.exp(-l*dt));
function step(dt){
  let fx=0,fy=0; const run=keys.ShiftLeft||keys.ShiftRight;
  const f=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)+stick[1], s=(keys.KeyD?1:0)-(keys.KeyA?1:0)+stick[0], t=(keys.ArrowLeft?1:0)-(keys.ArrowRight?1:0);
  if(t){me.ty+=t*1.5*dt} if((f||s)&&!model.on){if(go){go=null;stopTour();mark('')}const n=Math.max(1,Math.hypot(f,s)),sp=(run?3.2:1.75);fx=(-Math.sin(me.yaw)*f+Math.cos(me.yaw)*s)/n*sp;fy=(Math.cos(me.yaw)*f+Math.sin(me.yaw)*s)/n*sp}
  if(go){const g=go,left=g.r.len-g.s;g.v=damp(g.v,Math.min(g.speed,Math.max(.12,left*1.15)),2.6,dt);g.s+=g.v*dt;const p=along(g.r,g.s);me.vx=(p[0]-me.x)/Math.max(dt,1e-3);me.vy=(p[1]-me.y)/Math.max(dt,1e-3);me.x=p[0];me.y=p[1];me.g=p[2];me.f=floorOf(me.g,me.x,me.y);
    const ah=along(g.r,g.s+1.7),d=Math.hypot(ah[0]-me.x,ah[1]-me.y);
    if(g.look||left>.8){let ya=d>.25?Math.atan2(-(ah[0]-me.x),ah[1]-me.y):me.ty,pi=-.03+Math.atan2(zAt(ah[0],ah[1],ah[2])-zAt(me.x,me.y,me.f),Math.max(.6,d))*.55;if(g.look){const k=THREE.MathUtils.smoothstep(2.6-left,0,2.6);const yl=yawTo(me.x,me.y,g.look),pl=pitchTo(me.x,me.y,g.look,me.z);ya=ya+wrap(yl-ya)*k;pi=pi+(pl-pi)*k}
      if(!drag){const e=wrap(ya-me.ty);me.ty+=THREE.MathUtils.clamp(e*1.8,-.95,.95)*dt*Math.min(1,.3+g.s);me.tp=damp(me.tp,pi,1.6,dt)}}
    if(left<.015){if(!g.look||Math.abs(wrap(yawTo(me.x,me.y,g.look)-me.ty))<.02||g.end>2.5){go=null;me.vx=me.vy=0;g.cb&&g.cb()}else g.end=(g.end||0)+dt}
  }else{me.vx=damp(me.vx,fx,7,dt);me.vy=damp(me.vy,fy,7,dt);const nx=me.x+me.vx*dt,ny=me.y+me.vy*dt;if(free(nx,ny))me.x=nx,me.y=ny;else if(free(nx,me.y))me.x=nx,me.vy=0;else if(free(me.x,ny))me.y=ny,me.vx=0;else me.vx=me.vy=0}
  const zt=zAt(me.x,me.y,me.g);me.z=Math.abs(zt-me.z)>1.5?zt:damp(me.z,zt,14,dt);if(me.f!==tabF&&me.g<3)tabs(me.f);
  me.tp=THREE.MathUtils.clamp(me.tp,-1.15,1.1);me.yaw+=wrap(me.ty-me.yaw)*(1-Math.exp(-11*dt));me.pitch=damp(me.pitch,me.tp,11,dt);
  place();
}
let expo=0;
const EX=Object.assign({great:.62,kitchen:.72,family:.74,foyer:.55,suite:.78,pbath:1.45,vest:.85,shall:1.0,bhall:1.0,mud:1.0,pantry:1.0,laun:1.0,bed1:.72,bed2:.85,bed3:.82,bed4:.82,bed5:.8,bath1:1.05,bath2:1.05,bath3:1.05,bath4:1.05,bath5:1.05,powder1:1.05,pow2:1.05,wic1:1.05,wic2:1.05,wic3:1.05,wic4:1.05,wic5:1.05,dress:1.0,wine:.8,ahu1:1,ahu3:1,wh:1,okit:.15,terr:.0,entry:-.05,out:-.25,front:-.25},CFG.exposure||{});
const XR={out:[0,16,37,44,0,3,0],front:[-4,-30,37,1,0,3,0]},WINR=new Set(['great','suite']);
const inR=(q,x,y,m=0)=>x>q[0]-m&&x<q[2]+m&&y>q[1]-m&&y<q[3]+m;
const outside=()=>{const {x,y}=me;for(const k in Z)if(!OUTD.has(k)&&inR(Z[k],x,y))return '';return y<IY(1180)||y<IY(1034)&&x>IX(1030)&&x<IX(900)?'front':'rear'};
const EN={out:.36,front:.82,entry:.55,okit:.30,terr:.22};
function wantExpo(){let w=0,s=0;const EX_=NT.on?Object.assign({},EX,EN):EX;const add=(e,k)=>{w+=k;s+=e*k},near_=(q,e,g)=>{const d=Math.hypot(Math.max(q[0]-me.x,0,me.x-q[2]),Math.max(q[1]-me.y,0,me.y-q[3]));add(e,g*Math.exp(-d*2.4))};
  for(const k in Z)if(k!=='out'&&k!=='front')near_(Z[k],EX_[k]??1,1);near_(XR.out,EX_.out,1);near_(XR.front,EX_.front,1);
  let e=s/w;if(!NT.on)for(const k of WINR){const q=Z[k];if(q[6]===me.f&&inR(q,me.x,me.y))e-=.5*Math.max(0,Math.cos(me.yaw))*Math.max(0,1-(q[3]-me.y)/7)}return e}
function place(dt=0){cam.position.copy(P(me.x,me.y,me.z+EYE));cam.rotation.set(me.pitch,me.yaw,0,'YXZ')}
const inZ=()=>{for(const k in Z)if(!OUTD.has(k)&&inR(Z[k],me.x,me.y))return k;return ''};
function face(){for(const o of sprites)if(o.userData.face)o.rotation.y=Math.atan2(cam.position.x-o.position.x,cam.position.z-o.position.z);
  sprites.forEach(o=>{o.userData.d=o.position.distanceToSquared(cam.position)+(o.userData.hedge?-4000:0)});[...sprites].sort((a,b)=>b.userData.d-a.userData.d).forEach((o,i)=>o.renderOrder=-5+i*.01);
  const o_=outside();{const w_=o_&&!model.on?(NT.on?1.45:1.9):1;U.uIn.value=window.__TEST?w_:U.uIn.value+(w_-U.uIn.value)*.06}if(glassM){const e=o_==='front'?ENV.front:o_?ENV.out:me.x<IX(1072)?ENV.suite:ENV.great;if(glassM.envMap!==e){glassM.envMap=e;glassM.envMapIntensity=o_?1:.8}U.uGl.value+=((!NT.on&&(o_==='front'||o_==='rear')?.20:.03)-U.uGl.value)*.12}
  // draw only the furniture that can be seen from here
  const cl=/^(wic|bath|pow|dress|pantry|laun|pbath)/,wing=me.x<IX(1072)&&me.y>IY(1100)?2:me.x<IX(1030)?1:0;
  for(const k in FURN){let v=true;if(model.k<.02&&k!==inZ()){const z=Z[k];if(z&&cl.test(k)&&!(k==='pbath'&&wing===2)){const d=Math.hypot(Math.max(z[0]-me.x,0,me.x-z[2]),Math.max(z[1]-me.y,0,me.y-z[3]));v=!o_&&d<(k==='pantry'||k==='pbath'?6:3.2)}else if(z&&/^bed/.test(k)){const d=Math.hypot(Math.max(z[0]-me.x,0,me.x-z[2]),Math.max(z[1]-me.y,0,me.y-z[3]));v=o_?o_==='front'&&/^bed[15]/.test(k):d<7}}for(const m of FURN[k])m.visible=v}
}
// ---------------------------------------------------------------- points to stand on
let walls=null;const seen2=(a,b,f)=>{const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(CS*1.4));for(let i=1;i<n;i++){const x=a[0]+(b[0]-a[0])*i/n,y=a[1]+(b[1]-a[1])*i/n,c=Math.floor((y-GY0)/CS)*GW+Math.floor((x-GX0)/CS);if(walls[f][c])return false}return true};
const PTS=[],ptGeo=new THREE.RingGeometry(.13,.17,40).rotateX(-Math.PI/2),dotGeo=new THREE.CircleGeometry(.075,28).rotateX(-Math.PI/2),upGeo=new THREE.CircleGeometry(.10,3,Math.PI/2).rotateX(-Math.PI/2);
function points(){
  const s=D.scene;walls=s.rects.map(l=>{const w=new Uint8Array(GW*GH);for(const [n,x0,y0,x1,y1] of l)if(/^(W_|spine|carc|gdoor|doorl|liftd|mechd|mpan)/.test(n))for(let j=Math.max(0,Math.floor((y0-GY0)/CS));j<Math.min(GH,(y1-GY0)/CS);j++)for(let i=Math.max(0,Math.floor((x0-GX0)/CS));i<Math.min(GW,(x1-GX0)/CS);i++)w[j*GW+i]=1;return w});
  const mk=(g,x,y,z)=>{const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:tint(3,2.9,2.7),transparent:true,opacity:0,depthWrite:false}));m.position.copy(P(x,y,z+.024));m.renderOrder=25;S.add(m);return m};
  for(const f of N3){const cl=clear(f),g=grid[f],c=[];for(const k in VIEWS)if(VIEWS[k].f===f)c.push([...VIEWS[k].a,9]);
    for(let j=3;j<GH;j+=4)for(let i=3;i<GW;i+=4){const q=j*GW+i;if(g[q]&&cl[q]>=5){const p=pos(q);c.push([...p,cl[q]])}}
    c.sort((a,b)=>b[2]-a[2]);
    for(const p of c){const n=pos(near(cell(p),f)),far=n[1]>15.6&&n[0]>IX(1064)||n[1]<1?3.1:2.0;if(PTS.some(q=>q.f===f&&Math.hypot(q.x-n[0],q.y-n[1])<(q.to?1.1:far)))continue;const z=gz(n[0],n[1],f);PTS.push({x:n[0],y:n[1],f,r:mk(ptGeo,n[0],n[1],z),d:mk(dotGeo,n[0],n[1],z),o:0})}}
}
let hover=null,mouse=null,ptT=0;
function drawPoints(dt){
  ptT-=dt;const look=ptT<=0;if(look)ptT=.12;const e=1/2**expo;
  for(const p of PTS){const dx=p.x-me.x,dy=p.y-me.y,d=Math.hypot(dx,dy);
    if(look)p.see=model.on?(p.y>2.2&&p.y<33?1:0):(p.f===me.f&&me.g<3&&d>.75&&d<11&&seen2([me.x,me.y],[p.x,p.y],me.f))?1:0;
    const want=(go&&!model.on?.12:1)*p.see*(model.on?1:THREE.MathUtils.clamp(1.25-d/11,.25,1));p.o=damp(p.o,want,6,dt);const h=hover===p,s=(model.on?2.1:1+Math.min(1.1,d*.07))*(h?1.28:1);
    p.r.scale.setScalar(damp(p.r.scale.x,p.to?s*1.35:s,10,dt));p.d.scale.copy(p.r.scale);p.r.visible=p.d.visible=p.o>.02;p.r.material.opacity=p.o*.9;p.d.material.opacity=p.o*(h?.95:.42);const l=(model.on?2.2:1.15)*e;p.r.material.color.setRGB(l,l*.98,l*.94);p.d.material.color.copy(p.r.material.color)}
  const fz=(model.on?model.f:me.f);if(mouse&&!drag&&!locked&&!soft){const f=floorAt(mouse.x,mouse.y);hover=null;if(f){let b=.55;for(const p of PTS){if(p.o<.1)continue;const d=Math.hypot(p.x-f[0],p.y-f[1])/(model.on?1.8:1);if(d<b)b=d,hover=p}}
    const near_=f&&!hover&&!model.on&&true;cursor.visible=!!(near_&&free(f[0],f[1]));if(cursor.visible){cursor.position.copy(P(f[0],f[1],gz(f[0],f[1],me.g)+.02));const l=1.1*e;cursor.material.color.setRGB(l,l,l)}el.style.cursor=hover||cursor.visible?'pointer':'grab'}else{cursor.visible=false}
}
const cursor=new THREE.Mesh(new THREE.RingGeometry(.10,.118,36).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({transparent:true,opacity:.55,depthWrite:false}));cursor.renderOrder=26;cursor.visible=false;S.add(cursor);
function floorAt(px,py){ray.setFromCamera(new THREE.Vector2(px/innerWidth*2-1,-py/innerHeight*2+1),cam);const r=ray.ray;if(r.direction.y>-.03)return null;const k=((model.on?FF[model.f]:me.g>2?FF[me.f]:gz(me.x,me.y,me.g))-r.origin.y)/r.direction.y;if(k<0)return null;if(k>(model.on?90:16))return null;return[r.origin.x+r.direction.x*k,-(r.origin.z+r.direction.z*k)]}
// ---------------------------------------------------------------- cutaway model, seen from above
const model={f:0,on:false,k:0,yaw:-.62,pitch:.98,dist:47,ty:-.62,tp:.98,td:47};
const qa=new THREE.Quaternion(),qb=new THREE.Quaternion(),va=new V3(),vb=new V3(),mid=new V3();
function suiteSet(){   // blush channelled bench and black dome lamps, as in the developer's bedroom
  const X0=IX(1277)+.40,Q=[[X0,IY(377)+1.62],[X0,IY(377)-1.62]],v=new V3();
  S.updateMatrixWorld(true);S.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||!/suite/.test((o.parent?.name||'')+o.name))return;const a=o.geometry.attributes.position;let ch=0,f=[];
    for(let i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);if(v.y>1.29&&v.y<3.6&&Q.some(q=>Math.hypot(v.x-q[0],v.z+q[1])<(/INT/.test(o.name)?.02:.36))){const k=v.z>-IY(377)?0:1;f[k]??=[a.getX(i),a.getY(i),a.getZ(i)];a.setXYZ(i,...f[k]);ch=1}}if(ch)a.needsUpdate=true});
  if(typeof GLOW!=='undefined')for(const g of GLOW){const a=g.geometry.attributes.position;let ch=0;for(let i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(g.matrixWorld);if(v.y>1.2&&v.y<2.3&&Q.some(q=>Math.hypot(v.x-q[0],v.z+q[1])<.3)){a.setXYZ(i,0,-50,0);ch=1}}if(ch)a.needsUpdate=true}
  const grid=(nu,nv,f,c)=>{const ps=[],cs=[],ix=[];for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){const q=f(i/nu,j/nv);ps.push(q[0],q[2],-q[1]);const l=c(q,i/nu,j/nv);cs.push(l*1.0,l*.93,l*.84)}for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const a=i*(nv+1)+j,b=a+nv+1;ix.push(a,a+1,b,b,a+1,b+1)}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(ps,3));g.setAttribute('color',new THREE.Float32BufferAttribute(cs,3));g.setIndex(ix);g.computeVertexNormals();return g};
  // bench: rounded box section swept along the bed foot, soft chevron channels
  const cx=IX(1194),cy=IY(377),L=1.86,DX=.225,H=.40,sg=Math.sign,pw=(c,e)=>sg(c)*Math.pow(Math.abs(c),e);
  const bench=grid(360,96,(u,w)=>{const a=w*Math.PI*2,y=(u-.5)*L,e=1-Math.pow(Math.abs(u-.5)*2,14)*.30,c=Math.cos(a),s=Math.sin(a),zz=Math.abs(((w*8)%2+2)%2-1)*.055,k=Math.abs(Math.sin(Math.PI*(y+zz)/.098)),r=1+.085*Math.pow(k,.55)-.06;return[cx+pw(c,.42)*DX*r*e,cy+y*1.0,.235+pw(s,.42)*(H/2-.01)*r*e]},(q,u,w)=>{const h=(q[2]-.02)/H;const zz=Math.abs(((w*8)%2+2)%2-1)*.055,k=Math.abs(Math.sin(Math.PI*((u-.5)*1.86+zz)/.098));return (.17+.30*Math.min(1,Math.max(0,h)))*(.66+.34*Math.pow(k,.5))});
  const fab=lit(new THREE.MeshStandardMaterial({color:tint(.52,.19,.18),roughness:.92,vertexColors:true,side:THREE.DoubleSide}),'suite',{vlit:1,env:.3,occ:1.6});
  const m=new THREE.Mesh(bench,fab);m.name='benchblush';S.add(m);(FURN.suite=FURN.suite||[]).push(m);
  const pf=[[0,.0],[.085,.0],[.09,.012],[.085,.022],[.034,.030],[.030,.06],[.030,.20],[.036,.225],[.155,.235],[.165,.243],[.163,.27],[.15,.315],[.125,.352],[.088,.380],[.045,.395],[0,.40]],blk=lit(new THREE.MeshStandardMaterial({color:tint(.004,.004,.004),roughness:.30,vertexColors:true,side:THREE.DoubleSide}),'suite',{vlit:1,env:.5,occ:1});
  const glow=new THREE.MeshBasicMaterial({color:tint(1,.72,.44).multiplyScalar(4)});
  for(const q of Q){const g=new THREE.LatheGeometry(pf.map(a=>new THREE.Vector2(...a)),48),n=g.attributes.position.count;g.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(n*3).fill(.5),3));const l=new THREE.Mesh(g,blk);l.position.copy(P(q[0],q[1],.553));S.add(l);FURN.suite.push(l);const d=new THREE.Mesh(new THREE.RingGeometry(.036,.150,40).rotateX(Math.PI/2),glow);d.position.copy(P(q[0],q[1],.553+.232));S.add(d);FURN.suite.push(d)}}
function setModel(v){model.on=v;if(v){model.f=me.f;tabs(me.f);stopTour();go=null;unlock();softOff();hint(false);mark('')}document.body.classList.toggle('model',v);$('#model').setAttribute('aria-pressed',v);$('#model span').textContent=v?'Back inside':'3D model'}
function modelCam(dt){
  model.k=damp(model.k,model.on?1:0,model.on?2.6:3.2,dt);if(!model.on&&model.k<.004)model.k=0;if(model.on&&model.k>.998)model.k=1;
  const k=model.k;U.uClip.value=k===0?99:THREE.MathUtils.lerp(9.2,(model.cl=damp(model.cl??2.38,FF[model.f]+2.3,4,dt)),Math.min(1,k*2.4));U.uPlot.value=k>.35?1:0;U.uBoost.value=1+k*1.15;slab.visible=k>.02;
  const show=k<.35;for(const o of sprites)o.visible=show;TR.on=show;S.userData.sky.visible=show;for(const o of LAWN)o.visible=show;for(const o of GLOW)o.visible=k<.12;
  for(const o of ROOF)o.visible=k<.3; TV&&(TV.visible=true);
  if(!k)return;model.yaw+=wrap(model.ty-model.yaw)*(1-Math.exp(-9*dt));model.pitch=damp(model.pitch,model.tp,9,dt);model.dist=damp(model.dist,model.td,7,dt);
  mid.copy(P(19,18,(model.cl??2.3)-2.3));mid.x+=Math.sin(model.yaw)*1.9;mid.z+=Math.cos(model.yaw)*1.9;const d=model.dist*(cam.aspect<1?1.75:cam.aspect<1.4?1.2:1);vb.set(Math.sin(model.yaw)*Math.cos(model.pitch),Math.sin(model.pitch),Math.cos(model.yaw)*Math.cos(model.pitch)).multiplyScalar(d).add(mid);
  va.copy(cam.position);qa.copy(cam.quaternion);cam.position.copy(vb);cam.up.set(0,1,0);cam.lookAt(mid);qb.copy(cam.quaternion);const e=k*k*(3-2*k);cam.position.lerpVectors(va,vb,e);cam.quaternion.slerpQuaternions(qa,qb,e);
}
const ROOF=[];
let slab={};function base_(){const q=D.scene.house,g=new THREE.PlaneGeometry(q[2]-q[0]+.6,q[3]-q[1]+.6).rotateX(-Math.PI/2);slab=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:tint(.30,.285,.26)}));slab.position.copy(P((q[0]+q[2])/2,(q[1]+q[3])/2,-.12));slab.visible=false;S.add(slab)}
// ---------------------------------------------------------------- front doors: closed in the picture, they open as you walk up
const DOOR=[];let dk=0;
function doors(){const [x0,x1,y]=D.scene.door,w=x1-x0-.02,H=5.87,pv=.30,map=n=>{const t=T(n,/_d/.test(n)).clone();t.repeat.set(1.3,3.9);return t};
  const wd=lit(new THREE.MeshStandardMaterial({map:map('white_oak_veneer_d.webp'),normalMap:map('white_oak_veneer_n.webp'),color:tint(1.62,.92,.44),roughness:.38}),'entry',{fixed:'2.1,1.75,1.3'}),st=lit(new THREE.MeshStandardMaterial({color:tint(.62,.42,.20),roughness:.24,metalness:1}),'entry',{fixed:'.4,.4,.4'}),gp=lit(new THREE.MeshStandardMaterial({color:tint(.05,.025,.012),roughness:.8}),'entry',{fixed:'.5,.45,.4'}),g=new THREE.Group();
  const b=(x,z,a,c,d,m,dz=0)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(a,c,d),m);o.position.set(x-pv,z,dz);g.add(o)};b(w/2,H/2+.02,w,H-.02,.06,wd);for(let i=1;i<10;i++)for(const k of[-1,1])b(i*w/10,H/2+.02,.006,H-.03,.002,gp,k*.0305);for(const k of[-1,1]){b(w-.20,1.75,.045,2.7,.03,st,k*.085);b(w-.20,2.9,.03,.03,.08,st,k*.05);b(w-.20,.6,.03,.03,.08,st,k*.05)}
  g.position.copy(P(x0+.01+pv,y,0));g.userData.sg=1;S.add(g);DOOR.push(g)}
function swing(dt){const [x0,x1,y]=D.scene.door,d=Math.hypot(me.x-(x0+x1)/2,me.y-y),want=model.on||(me.f===0&&d<4.6)?1:0;dk=damp(dk,want,2.6,dt);const e=dk*dk*(3-2*dk);for(const g of DOOR)g.rotation.y=g.userData.sg*e*1.42}
// ---------------------------------------------------------------- television, switched on
let TV=null;function telly(){const t=T('tv.webp',true,false),m=new THREE.MeshStandardMaterial({color:0x050505,roughness:.12,emissiveMap:t,emissive:0xffffff,emissiveIntensity:.42,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-12});TV=new THREE.Group();S.add(TV);
  for(const [x0,y0,z0,x1,y1,z1] of D.scene.tvs){const c=[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],k=Object.keys(Z).find(k=>!OUTD.has(k)&&inR(Z[k],c[0],c[1],.1)&&c[2]>Z[k][4]&&c[2]<Z[k][5]);if(!k)continue;if(x1-x0>y1-y0){const g_=(Z[k][1]+Z[k][3])/2>c[1]?1:-1,o=new THREE.Mesh(new THREE.PlaneGeometry(x1-x0-.04,z1-z0-.04),lit(m.clone(),k));o.position.copy(P(c[0],g_>0?y1+.004:y0-.004,c[2]));o.rotation.y=g_>0?Math.PI:0;TV.add(o);continue}const sg=(Z[k][0]+Z[k][2])/2>c[0]?1:-1,o=new THREE.Mesh(new THREE.PlaneGeometry(y1-y0-.04,z1-z0-.04),lit(m.clone(),k));o.position.copy(P(sg>0?x1+.004:x0-.004,c[1],c[2]));o.rotation.y=sg*Math.PI/2;TV.add(o)}}
// ---------------------------------------------------------------- one sharp shadow map for the sun, used by glints and light shafts
function sunMap(){
  const N=small?2048:4096,rt=new THREE.WebGLRenderTarget(N,N,{depthTexture:new THREE.DepthTexture(N,N,THREE.UnsignedIntType),minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}),c=new THREE.OrthographicCamera(-30,30,30,-30,1,140),t0=new V3(19,2,-19);
  c.position.copy(SUN).multiplyScalar(55).add(t0);c.lookAt(t0);c.updateMatrixWorld();c.updateProjectionMatrix();
  const off=[];S.traverse(o=>{if(o.isMesh&&(o.material===glassM||o.material.isMeshBasicMaterial||WATER.includes(o)||o.isInstancedMesh)&&o.visible){o.visible=false;off.push(o)}});
  const bg=S.background;S.background=null;S.overrideMaterial=new THREE.MeshDepthMaterial({side:THREE.DoubleSide});R.setRenderTarget(rt);R.clear();R.render(S,c);R.setRenderTarget(null);S.overrideMaterial=null;S.background=bg;off.forEach(o=>o.visible=true);
  U.sunMap.value=rt.depthTexture;U.sunM.value.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
}
// ---------------------------------------------------------------- mirror image of the house for polished floors and water
let mrt,mcam=new THREE.PerspectiveCamera(),MIR=[];const mpl=new THREE.Plane(),mv4=new THREE.Vector4(),mq=new THREE.Vector4();
function mirror(){
  if(!QL.refl||model.k>.02||me.pitch>.62||me.g>2){U.uRefl.value=0;return}
  const o_=outside(),mh=o_==='front'&&gz(me.x,me.y)<-.3?G0+.02:o_==='rear'&&me.y>IY(600)?-.10:-.004;U.uMirY.value=mh;
  const w=Math.round(innerWidth*PR*.45),h=Math.round(innerHeight*PR*.45);if(!mrt)mrt=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});else if(mrt.width!==w||mrt.height!==h)mrt.setSize(w,h);
  cam.updateMatrixWorld();mcam.fov=cam.fov;mcam.aspect=cam.aspect;mcam.near=cam.near;mcam.far=cam.far;mcam.position.set(cam.position.x,2*mh-cam.position.y,cam.position.z);
  va.set(0,0,-1).applyQuaternion(cam.quaternion);va.y*=-1;vb.set(0,1,0).applyQuaternion(cam.quaternion);vb.y*=-1;mcam.up.copy(vb);mcam.lookAt(mid.copy(mcam.position).add(va));mcam.updateMatrixWorld();mcam.projectionMatrix.copy(cam.projectionMatrix);
  U.reflM.value.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(mcam.projectionMatrix).multiply(mcam.matrixWorldInverse);
  // clip everything under the floor
  mpl.setFromNormalAndCoplanarPoint(new V3(0,1,0),new V3(0,mh+.002,0)).applyMatrix4(mcam.matrixWorldInverse);mv4.set(mpl.normal.x,mpl.normal.y,mpl.normal.z,mpl.constant);const p=mcam.projectionMatrix,e=p.elements;mq.set((Math.sign(mv4.x)+e[8])/e[0],(Math.sign(mv4.y)+e[9])/e[5],-1,(1+e[10])/e[14]);mv4.multiplyScalar(2/mv4.dot(mq));e[2]=mv4.x;e[6]=mv4.y;e[10]=mv4.z+1;e[14]=mv4.w;mcam.projectionMatrixInverse.copy(p).invert();
  U.uRefl.value=0;const off=[];TR.l.flat().forEach(o=>o&&(o.visible=false));if(TR.far)TR.far.forEach(o=>o.visible=TR.on);for(const o of MIR)if(o.visible){o.visible=false;off.push(o)}
  U.refl.value=null;R.setRenderTarget(mrt);R.render(S,mcam);R.setRenderTarget(null);off.forEach(o=>o.visible=true);if(TR.far)TR.far.forEach(o=>o.visible=false);U.refl.value=mrt.texture;U.uRefl.value=1;
}
// ---------------------------------------------------------------- sunlight in the air
const vol={};
class Shafts{constructor(){this.enabled=true;this.needsSwap=false;this.clear=false;this.renderToScreen=false;
    const v='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
    this.m=new THREE.ShaderMaterial({uniforms:{d:{value:null},ip:{value:new THREE.Matrix4()},iv:{value:new THREE.Matrix4()},cp:{value:new V3()},t:uTime,sunMap:U.sunMap,sunM:U.sunM},vertexShader:v,depthTest:false,depthWrite:false,fragmentShader:`varying vec2 v;uniform sampler2D d;uniform mat4 ip,iv;uniform vec3 cp;uniform float t;${SUNFN}
      float inb(vec3 p,vec3 a,vec3 b){vec3 q=smoothstep(a-.35,a+.1,p)*(1.-smoothstep(b-.1,b+.35,p));return q.x*q.y*q.z;}
      void main(){float z=texture2D(d,v).x;vec4 q=iv*(ip*vec4(vec3(v,z)*2.-1.,1.));vec3 e=q.xyz/q.w;vec3 r=e-cp;float L=min(length(r),19.);r=normalize(r);
        float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));float s=0.,st=L/30.;
        for(int i=0;i<30;i++){vec3 p=cp+r*st*(float(i)+j);float a=max(max(inb(p,vec3(${[IX(1030),0,-IY(806)].map(v=>v.toFixed(2)).join()}),vec3(${[IX(614),6.6,-IY(1030)].map(v=>v.toFixed(2)).join()})),.7*inb(p,vec3(${[IX(602),0,-IY(806)].map(v=>v.toFixed(2)).join()}),vec3(${[IX(192),3.4,-IY(1030)].map(v=>v.toFixed(2)).join()}))),.8*inb(p,vec3(${[IX(1276),0,-IY(272)].map(v=>v.toFixed(2)).join()}),vec3(${[IX(1074),3.4,-IY(486)].map(v=>v.toFixed(2)).join()})));if(a>.01)s+=a*sunLit(p);}
        float c=dot(r,${"vec3("+SUN.toArray().map(x=>x.toFixed(4)).join()+")"});float g=.55,ph=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5);
        gl_FragColor=vec4(vec3(1.,.90,.74)*s*st*(.03+ph)*.015,1.);}`});
    this.b=new THREE.ShaderMaterial({uniforms:{x:{value:null},s:{value:new THREE.Vector2()}},vertexShader:v,depthTest:false,depthWrite:false,transparent:true,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,fragmentShader:`varying vec2 v;uniform sampler2D x;uniform vec2 s;void main(){vec3 c=vec3(0.);for(int i=-2;i<3;i++)for(int j=-2;j<3;j++)c+=texture2D(x,v+vec2(i,j)*s*1.5).rgb;gl_FragColor=vec4(c/25.,0.);}`});
    this.q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.m);this.q.frustumCulled=false;this.c=new THREE.OrthographicCamera(-1,1,1,-1,0,1);this.rt=new THREE.WebGLRenderTarget(2,2,{type:THREE.HalfFloatType,depthBuffer:false})}
  setSize(w,h){this.w=Math.max(2,w>>1);this.h=Math.max(2,h>>1);this.rt.setSize(this.w,this.h);this.b.uniforms.s.value.set(1/this.w,1/this.h)}
  dispose(){}
  render(r,wb,rb){if(NT.on||!QL.vol||model.k>.02||outside()==='front')return;const u=this.m.uniforms;u.d.value=rb.depthTexture;u.ip.value.copy(cam.projectionMatrixInverse);u.iv.value.copy(cam.matrixWorld);u.cp.value.copy(cam.position);const a=r.autoClear;r.autoClear=false;
    this.q.material=this.m;r.setRenderTarget(this.rt);r.render(this.q,this.c);this.b.uniforms.x.value=this.rt.texture;this.q.material=this.b;r.setRenderTarget(rb);r.render(this.q,this.c);r.autoClear=a}}
const QL={refl:!small,vol:!small};
// ---------------------------------------------------------------- picture
let comp,bloom,rt;
function pipeline(){rt=new THREE.WebGLRenderTarget(innerWidth*PR,innerHeight*PR,{type:THREE.HalfFloatType,samples:small?2:4,depthTexture:new THREE.DepthTexture(innerWidth*PR,innerHeight*PR,THREE.UnsignedIntType)});comp=new EffectComposer(R,rt);comp.setPixelRatio(PR);comp.setSize(innerWidth,innerHeight);comp.addPass(new RenderPass(S,cam));comp.addPass(new Shafts());S.traverse(o=>{if(!o.isMesh)return;if(o.userData.tree)return;if(WATER.includes(o)||o.isInstancedMesh||o===cursor||o===ring||PTS.some(p=>p.r===o||p.d===o))MIR.push(o);else for(const k in cache)if(cache[k]===o.material&&/^(porce|pave|mosaic),/.test(k))MIR.push(o)});bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth/2,innerHeight/2),.16,.75,1);comp.addPass(bloom);comp.addPass(new OutputPass());
  comp.addPass(new ShaderPass({uniforms:{tDiffuse:{value:null},uN:{value:0},uW:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v;uniform float uN,uW;uniform sampler2D tDiffuse;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){vec3 c=texture2D(tDiffuse,v).rgb;c=clamp(c*mix(vec3(1.),mix(vec3(1.012,.998,.968),vec3(1.035,.992,.915),uW),uN),0.,1.);vec3 s=c*c*(3.-2.*c);c=mix(c,s,.40);float l=dot(c,vec3(.2126,.7152,.0722));vec3 sh=vec3(.985,1.,1.022),hi=vec3(1.018,1.002,.975);c*=mix(sh,hi,smoothstep(.12,.75,l));c=mix(vec3(l),c,1.10+.10*(1.-smoothstep(.55,.95,l)));vec2 e=v-.5;c*=1.-.16*smoothstep(.28,.78,length(e*vec2(1.,.86)));c+=(h(gl_FragCoord.xy)-.5)/255.;gl_FragColor=vec4(c,1.);}`}))}
function size(){cam.aspect=innerWidth/innerHeight;cam.fov=cam.aspect<1?78:cam.aspect<1.5?68:62;cam.updateProjectionMatrix();R.setPixelRatio(PR);R.setSize(innerWidth,innerHeight);if(comp){comp.setPixelRatio(PR);comp.setSize(innerWidth,innerHeight)}}
function draw(){const e=2**expo;R.info.reset();if(RV.step&&model.k<.35&&TF.intersectsBox(RV.box))RV.step();mirror();R.toneMappingExposure=e;if(bloom){bloom.threshold=(NT.on?1.9:2.1)/e;bloom.strength=NT.on?.24:.16}face();growTrees();{const u=comp.passes[comp.passes.length-1].uniforms,w=outside()?1:0;u.uN.value=U.uN.value;u.uW.value+=(w-u.uW.value)*(TEST?1:.05)}if(NT.fx)NT.fx.visible=NT.on&&model.k<.35;comp.render()}
let last=0,slow=0,fast=0;
function loop(t){requestAnimationFrame(loop);const raw=(t-last)/1000,dt=Math.min(.05,raw);last=t;if(document.hidden)return;uTime.value+=reduce?0:dt;pad2(dt);step(dt);modelCam(dt);swing(dt);expo=damp(expo,model.on?.55:wantExpo(),model.on||model.k?3:Math.abs(wantExpo()-expo)>.5?3.4:1.7,dt);drawPoints(dt);mini();draw();
  if(raw>.0215&&raw<.5)slow++;else slow=Math.max(0,slow-1);if(slow>70){slow=0;if(QL.vol)QL.vol=false;else if(!TR.lo)TR.lo=1;else if(PR>1.3){PR=Math.max(1.25,PR*.8);size()}else if(QL.refl)QL.refl=false;else if(PR>.8){PR=Math.max(.75,PR*.82);size()}}}
// ---------------------------------------------------------------- input
let drag=null;const el=R.domElement,ray=new THREE.Raycaster();
el.addEventListener('pointerdown',e=>{if(!ready||locked)return;el.setPointerCapture(e.pointerId);if(drag)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,m:0,t:performance.now()};hint(false)});
el.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y,k=.0032*(touch?1.35:1);drag.m+=Math.abs(dx)+Math.abs(dy);drag.x=e.clientX;drag.y=e.clientY;if(model.on){model.ty-=dx*.006;model.tp=THREE.MathUtils.clamp(model.tp+dy*.005,.32,1.5);return}if(drag.m>5){me.ty+=dx*k;me.tp+=dy*k*.85;if(go&&go.look&&!tour)go.look=null}});
const up=e=>{if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;if(d.m<7&&performance.now()-d.t<450&&e.type==='pointerup'){tap(e.clientX,e.clientY)}};
el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
function tap(px,py){const f=floorAt(px,py);if(!f)return;let b=.6,h=null;for(const p of PTS)if(p.o>.1){const d=Math.hypot(p.x-f[0],p.y-f[1])/(model.on?2:1);if(d<b)b=d,h=p}
  const fl=model.on?model.f:me.g,c=h?[h.x,h.y]:pos(near(cell(f),fl));
  if(model.on){jump(c,fl);setModel(false);return}stopTour();mark('');if(h&&h.to){walkTo(h.to,null,1.9,null,h.to[2]);spot(c);return}walkTo(c,null,2.1);spot(c)}
function jump(c,f=me.f){go=null;me.vx=me.vy=0;me.f=me.g=f;let best=null,bd=1e9;for(const k in VIEWS){const v=VIEWS[k],d=Math.hypot(v.a[0]-c[0],v.a[1]-c[1]);if(v.f===f&&d<bd)bd=d,best=v}me.x=c[0];me.y=c[1];me.z=zAt(c[0],c[1],f);me.yaw=me.ty=yawTo(c[0],c[1],best.l);me.pitch=me.tp=-.04;expo=wantExpo();tabs(f)}
addEventListener('pointermove',e=>{if(e.pointerType==='mouse')mouse=e.target===el?{x:e.clientX,y:e.clientY}:null});
el.addEventListener('wheel',e=>{e.preventDefault();if(model.on)model.td=THREE.MathUtils.clamp(model.td*(1+e.deltaY*.0011),16,70);else if(ready&&!go){const s=-Math.sign(e.deltaY)*Math.min(1,Math.abs(e.deltaY)/60);me.vx+=-Math.sin(me.yaw)*s*.9;me.vy+=Math.cos(me.yaw)*s*.9}},{passive:false});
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
const MBS=[{x0:-1,y0:-14,x1:38,y1:43}];let MB=MBS[0],mbF=0;
function plan(){mbF=model.on?model.f:me.f;MB=MBS[mbF];const dpr=Math.min(2,devicePixelRatio||1),w=mapC.clientWidth,h=mapC.clientHeight;mapC.width=w*dpr;mapC.height=h*dpr;const k=Math.min(w/(MB.x1-MB.x0),h/(MB.y1-MB.y0)),ox=(w-(MB.x1-MB.x0)*k)/2,oy=(h-(MB.y1-MB.y0)*k)/2,B=MB;mb={k,ox,oy,dpr,X:x=>ox+(x-B.x0)*k,Y:y=>oy+(B.y1-y)*k};
  base=document.createElement('canvas');base.width=mapC.width;base.height=mapC.height;const g=base.getContext('2d');g.scale(dpr,dpr);const R_=(x0,y0,x1,y1,c)=>{g.fillStyle=c;g.fillRect(mb.X(x0),mb.Y(y1),(x1-x0)*k,(y1-y0)*k)},s=D.scene;
  const wash='rgba(246,242,234,.13)';if(!mbF){for(const q of[[1352,286,1640,1190],[1640,790,2330,960],[262,412,800,972],[4,300,262,992],[-130,385,4,610]])R_(IX(q[3]),IY(q[2]),IX(q[1]),IY(q[0]),wash);for(const p of s.pool)if(p[4]>-5)R_(p[0],p[1],p[2],p[3],'#4a86c8')}
  for(const q in Z){const z=Z[q];if(z[6]===mbF&&q!=='stair')if(q!=='out'&&q!=='front')R_(z[0],z[1],z[2],z[3],OUTD.has(q)?wash:'rgba(246,242,234,.26)')}
  for(const [n,a,b,c,d] of s.rects[mbF]){if(/^(W_x|W_i|W_l|gdoor|liftd|mechd|doorl)/.test(n))R_(a,b,c,d,'#f6f2ea');else if(/^(isltop|LV|dtable|CTAB|OSF|modern_coffee|carc|BED|OTUB|TUB|vtop|bartop|wisl|mtop)/.test(n))R_(a,b,c,d,'rgba(29,26,22,.42)')}
  if(big||w>240){g.fillStyle='#fff';g.font='600 11.5px "Avenir Next","Segoe UI",system-ui,sans-serif';g.textAlign='center';g.shadowColor='rgba(0,0,0,.7)';g.shadowBlur=5;const L={great:'Great room',kitchen:'Kitchen',family:'Family',foyer:'Foyer',bed1:'Bed 1',bed2:'Bed 2',bed3:'Bed 3',bed4:'Bed 4',bed5:'Bed 5',suite:'Primary suite',pbath:'Bath',dress:'Dressing',pantry:'Pantry',laun:'Laundry',terr:'Terrace',okit:'Outdoor kitchen'};for(const q in L){const z=Z[q];if(z[6]===mbF)g.fillText(L[q],mb.X((z[0]+z[2])/2),mb.Y((z[1]+z[3])/2)+4)}if(!mbF)g.fillText('Pool',mb.X((s.pool[0][0]+s.pool[0][2])/2),mb.Y((s.pool[0][1]+s.pool[0][3])/2)+4)}
}
function mini(){if(!mapC.clientWidth)return;if(!mb||mbF!==(model.on?model.f:me.f)||mapC.width!==Math.round(mapC.clientWidth*mb.dpr))plan();const {dpr,X,Y}=mb;mx.setTransform(1,0,0,1,0,0);mx.clearRect(0,0,mapC.width,mapC.height);mx.drawImage(base,0,0);mx.scale(dpr,dpr);
  if(big||mapC.clientWidth>240)for(const p of PTS){if(p.f!==mbF)continue;mx.beginPath();mx.arc(X(p.x),Y(p.y),big?3.4:1.7,0,7);mx.fillStyle='rgba(255,255,255,.8)';mx.fill()}
  const x=X(me.x),y=Y(me.y),a=-me.yaw-Math.PI/2,h=.55,r=big?42:26;const g=mx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'rgba(226,122,72,.75)');g.addColorStop(1,'rgba(226,122,72,0)');mx.fillStyle=g;mx.beginPath();mx.moveTo(x,y);mx.arc(x,y,r,a-h,a+h);mx.fill();mx.beginPath();mx.arc(x,y,big?6:4.4,0,7);mx.fillStyle='#e27a48';mx.fill();mx.lineWidth=1.6;mx.strokeStyle='#fff';mx.stroke()}
mapC.addEventListener('click',e=>{const r=mapC.getBoundingClientRect(),x=MB.x0+(e.clientX-r.left-mb.ox)/mb.k,y=MB.y1-(e.clientY-r.top-mb.oy)/mb.k,c=pos(near(cell([x,y]),mbF));if(model.on){jump(c,mbF);setModel(false);return}stopTour();mark('');hint(false);walkTo(c,null,Math.max(2.2,Math.hypot(c[0]-me.x,c[1]-me.y)*.42))});
$('#grow').onclick=()=>{big=!big;document.body.classList.toggle('bigmap',big);$('#grow').setAttribute('aria-label',big?'Make the floor plan smaller':'Make the floor plan bigger');mb=null};
$('#model').onclick=()=>{if(ready)setModel(!model.on)};$('#night').onclick=()=>toNight(!NT.on);$('#game').onclick=()=>{if(ready)lock()};if(touch)$('#game').hidden=true;
const ring=new THREE.Mesh(new THREE.RingGeometry(.15,.19,40).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false}));ring.renderOrder=30;S.add(ring);
function spot(c){ring.position.copy(P(c[0],c[1],gz(c[0],c[1],me.g)+.03));ring.material.opacity=.9;const t0=performance.now();(function f(){const k=(performance.now()-t0)/900;ring.material.opacity=Math.max(0,.9*(1-k));ring.scale.setScalar(1+k*.6);if(k<1)requestAnimationFrame(f)})()}
addEventListener('keydown',e=>{if(e.target.closest&&e.target.closest('button')&&/Enter|Space/.test(e.code))return;keys[e.code]=1;if(/Arrow|Space/.test(e.code))e.preventDefault();if(/Key[WASD]|Arrow/.test(e.code)&&ready)hint(false)});addEventListener('keyup',e=>keys[e.code]=0);addEventListener('blur',()=>{for(const k in keys)keys[k]=0});addEventListener('resize',size);
const pad=$('#pad'),nub=$('#nub');if(touch){pad.hidden=false;let id=null;const mv=e=>{const r=pad.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/(r.width/2),y=(e.clientY-r.top-r.height/2)/(r.height/2);const n=Math.max(1,Math.hypot(x,y));x/=n;y/=n;stick=[x,-y];nub.style.transform=`translate(${x*30}px,${y*30}px)`};pad.addEventListener('pointerdown',e=>{id=e.pointerId;pad.setPointerCapture(id);mv(e);hint(false)});pad.addEventListener('pointermove',e=>{if(e.pointerId===id)mv(e)});const off=()=>{id=null;stick=[0,0];nub.style.transform=''};pad.addEventListener('pointerup',off);pad.addEventListener('pointercancel',off)}
function hint(v){$('#hint').classList.toggle('off',!v)}
const nav=$('#rooms');for(const k in VIEWS){const b=document.createElement('button');b.type='button';b.dataset.v=k;b.dataset.f=VIEWS[k].f;b.innerHTML=`<img src="a/t_${k}.webp" alt="" width="112" height="70" loading="lazy"><span></span>`;b.lastChild.textContent=VIEWS[k].n;b.onclick=()=>{hint(false);if(model.on){setAt(k);setModel(false);return}stopTour();goView(k)};nav.appendChild(b)}
let tabF=-1;function tabs(f){tabF=f;document.querySelectorAll('[data-floor]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.floor===f));nav.querySelectorAll('button').forEach(b=>b.hidden=+b.dataset.f!==f)}
document.querySelectorAll('[data-floor]').forEach(b=>b.onclick=()=>{const f=+b.dataset.floor;if(!ready)return;hint(false);if(model.on){model.f=f;tabs(f);return}if(f===me.f){tabs(f);return}stopTour();goView('foyer',2.6)});tabs(0);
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
function setAt(k){const v=VIEWS[k],c=pos(near(cell(v.a),v.f));me.f=me.g=v.f;me.x=c[0];me.y=c[1];me.z=zAt(c[0],c[1],v.f);tabs(v.f);U.uGl.value=/^(rear|front)$/.test(outside())?.2:.03;me.yaw=me.ty=yawTo(me.x,me.y,v.l);me.pitch=me.tp=pitchTo(me.x,me.y,v.l);me.vx=me.vy=0;go=null;expo=wantExpo();place();mark(k)}
(async()=>{try{await init();await new Promise(r=>{if(done>=total)r();else mgr.onLoad=r;setTimeout(r,25000)});pipeline();size();{const k=location.hash.slice(1),q=Q.get('view');setAt(VIEWS[k]?k:VIEWS[q]?q:VIEWS[CFG.start]?CFG.start:'front')}R.compile(S,cam);draw();ready=true;
  window.__h={NT,toNight,FURN,swing,DOOR,Z,zAt,near,cell,pos,tabs,EX,outside,get grid(){return grid},GI:()=>[GX0,GY0,GW,GH,CS],me,QL,model,setModel,modelCam,drawPoints,mini,PTS,U,tap,jump,setAt,draw,step,VIEWS,free,route,goView,startTour,cam,R,S,get go(){return go},set expo(v){expo=v},get expo(){return expo},wantExpo,uTime,size,setPR(v){PR=v;size()}};
  document.body.classList.add('ready');hint(true);if(!TEST)requestAnimationFrame(t=>{last=t;loop(t)})}catch(e){console.error(e);fail('The house could not load. Check your connection and refresh the page.')}})();

}
