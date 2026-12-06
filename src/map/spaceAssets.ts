import { AdditiveBlending, BackSide, BufferGeometry, Color, Float32BufferAttribute, Group,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Points, PointsMaterial, ShaderMaterial,
  SphereGeometry, SRGBColorSpace, TextureLoader, Vector2, Vector3 } from 'three';

export const BODY_TILES:Readonly<Record<string,readonly [number,number]>>={
  earth:[0,0],moon:[1,0],mars:[2,0],jupiter:[3,0],saturn:[0,1],neptune:[1,1],
  uranus:[1,1],venus:[2,1],m31:[3,1],m33:[3,1],m87:[3,1],
};

const texture=(path:string)=>{
  const item=new TextureLoader().load(new URL('media/'+path,document.baseURI).href);
  item.colorSpace=SRGBColorSpace;
  return item;
};

export function noise(index:number) {
  const value=Math.sin(index*12.9898+78.233)*43758.5453;
  return value-Math.floor(value);
}
export function createSky() {
  const map=texture('starfield.webp');
  const lens={vector:new Vector3(0,0,-1),radius:{value:0}};
  const shell=new Mesh(new SphereGeometry(115,32,18),new ShaderMaterial({
    side:BackSide,depthWrite:false,
    uniforms:{skyMap:{value:map},tint:{value:new Color('#233c60')},lensAxis:{value:lens.vector},lensSize:lens.radius},
    vertexShader:`
      varying vec2 skyUv;
      varying vec3 direction;
      void main(){
        skyUv=uv; direction=normalize(position);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D skyMap;
      uniform vec3 tint;
      uniform vec3 lensAxis;
      uniform float lensSize;
      varying vec2 skyUv;
      varying vec3 direction;
      void main(){
        float edge=smoothstep(0.,.09,skyUv.x)*smoothstep(0.,.09,1.-skyUv.x)*sin(3.14159*skyUv.y);
        vec3 ray=normalize(direction);
        vec2 refraction=vec2(0.);
        if(lensSize>0.) {
          float aim=dot(ray,lensAxis);
          float angle=acos(clamp(aim,-1.,1.));
          vec3 tangent=normalize(ray-lensAxis*aim+vec3(0.00001));
          float power=(1.-smoothstep(lensSize*.46,lensSize*2.9,angle))*lensSize*.34;
          refraction=vec2(tangent.x+tangent.z*.43,tangent.y)*power;
        }
        vec3 cloud=texture2D(skyMap,skyUv+refraction).rgb;
        float latitude=pow(max(0.,1.-abs(dot(normalize(direction),normalize(vec3(.15,.69,.48))))),8.);
        gl_FragColor=vec4(vec3(.012,.023,.051)+cloud*.78*edge+tint*latitude*.28,1.);
      }`,
  }));
  shell.renderOrder=-5;
  const vertices:number[]=[],colors:number[]=[];
  const color=new Color();
  for(let index=0;index<820;index++){
    const phi=noise(index*3)*Math.PI*2, y=noise(index*3+1)*2-1;
    const spread=Math.sqrt(1-y*y);
    vertices.push(Math.sin(phi)*spread*76,y*76,Math.cos(phi)*spread*76);
    const brightness=.28+noise(index*3+2)*.64;
    color.setHex(index%11===0?0xa6d5ff:index%7===0?0xffdec3:0xe4e9ff).multiplyScalar(brightness);
    colors.push(color.r,color.g,color.b);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  const stars=new Points(geometry,new PointsMaterial({
    size:1.45,sizeAttenuation:false,vertexColors:true,opacity:.76,transparent:true,depthWrite:false,
  }));
  stars.renderOrder=-4;
  const group=new Group();
  group.add(shell,stars);
  return {group,stars,lens,tint:shell.material.uniforms.tint.value as Color,dispose:()=>map.dispose()};
}

export function createBodyPool() {
  const atlas=texture('bodies.webp'), geometry=new PlaneGeometry(2,2);
  const bodies=Array.from({length:11},()=>new Mesh(geometry,new ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{atlas:{value:atlas},tile:{value:new Vector2(-1,-1)},tone:{value:new Color('#679bca')},kind:{value:0}},
    vertexShader:`
      varying vec2 bodyUv;
      void main(){ bodyUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`
      varying vec2 bodyUv;
      uniform sampler2D atlas;
      uniform vec2 tile;
      uniform vec3 tone;
      uniform int kind;
      void main(){
        vec2 p=(bodyUv-.5)*2.; float r=length(p);
        if (tile.x>=0.) {
          vec2 coord=(vec2(tile.x,1.-tile.y)+bodyUv)/vec2(4.,2.);
          vec3 color=texture2D(atlas,coord).rgb;
          float light=max(max(color.r,color.g),color.b);
          float alpha=max(smoothstep(.035,.24,light),.91*(1.-smoothstep(.619,.685,r)));
          gl_FragColor=vec4(color*1.18,alpha*(1.-smoothstep(.89,1.,r)));
        } else if(kind==2) {
          float rim=exp(-35.*abs(r-.56));
          float shear=exp(-19.*abs(length(vec2(p.x+.24*p.y,p.y*2.8))-.74));
          gl_FragColor=vec4((rim*.4+shear*.7)*tone, max(1.-smoothstep(.49,.55,r), (rim+shear)*.83));
        } else if(kind==1) {
          float halo=exp(-r*5.5), core=1.-smoothstep(.15,.31,r);
          gl_FragColor=vec4(mix(tone,vec3(1.,.94,.77),core),max(core,halo));
        } else if(kind==3) {
          float rim=exp(-32.*abs(r-.71));
          gl_FragColor=vec4(.98,.56,.36,rim*.68+(1.-smoothstep(.55,.73,r))*.13);
        } else {
          float light=clamp(.34+.56*sqrt(max(0.,1.-r*r))-.34*p.x+.15*p.y,0.,1.);
          vec3 shade=tone*(.31+.39*light+.08*sin(24.*p.y+2.*p.x));
          float disc=1.-smoothstep(.69,.72,r);
          float halo=exp(-16.*abs(r-.73))*.36;
          gl_FragColor=vec4(mix(tone,shade,disc),max(disc,halo));
        }
      }`,
  })));
  return {bodies,dispose:()=>atlas.dispose()};
}

export function createDust(){
  const vertices:number[]=[], rays:number[]=[], tails:number[]=[];
  for(let index=0;index<460;index++){
    const x=noise(index*4+1200)*2-1,y=noise(index*4+1201)*2-1,z=noise(index*4+1202);
    vertices.push(x,y,z);
    if(index<120){rays.push(x,y,z,x,y,z);tails.push(0,1);}
  }
  const common=`
    uniform float travel;
    uniform float intensity;
    uniform float phase;
    vec3 particle(vec3 seed){
      float depth=fract(seed.z-travel)*17.0+.17;
      vec2 crossSection=seed.xy*(.55+seed.z*3.45);
      if(phase>0.) {
        float spin=seed.z*7.+travel*1.2;
        mat2 turn=mat2(cos(spin),-sin(spin),sin(spin),cos(spin));
        crossSection=turn*crossSection;
      }
      return vec3(crossSection,-depth);
    }`;
  const uniforms={travel:{value:0},intensity:{value:0},phase:{value:0}};
  const geometry=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(vertices,3));
  const dots=new Points(geometry,new ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:AdditiveBlending,
    vertexShader:common+`
      varying float glow;
      void main(){
        vec3 point=particle(position);
        vec4 eye=modelViewMatrix*vec4(point,1.);
        glow=(.18+position.z*.64)*clamp(-point.z*.7,0.,1.);
        gl_PointSize=clamp((2.7+intensity*3.)/max(.75,-eye.z*.55),1.,6.);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying float glow;
      uniform float intensity;
      uniform float phase;
      void main() {
        float edge=max(0.,1.-length(gl_PointCoord-.5)*2.);
        vec3 color=mix(vec3(.33,.68,.86),vec3(.58,.40,.95),phase);
        gl_FragColor=vec4(color,edge*glow*(.14+intensity*.68));
      }`,
  }));
  dots.frustumCulled=false;
  const streakGeometry=new BufferGeometry()
    .setAttribute('position',new Float32BufferAttribute(rays,3))
    .setAttribute('tail',new Float32BufferAttribute(tails,1));
  const streakMaterial=new ShaderMaterial({
    uniforms:{...uniforms,strength:{value:0}},transparent:true,depthWrite:false,blending:AdditiveBlending,
    vertexShader:common+`
      attribute float tail;
      varying float edge;
      uniform float strength;
      void main(){
        vec3 point=particle(position);
        point.z-=tail*(.12+strength*2.7)*(.25+position.z*.75);
        edge=(1.-tail)*(.17+position.z*.70);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      varying float edge;
      uniform float phase;
      uniform float strength;
      void main() {
        gl_FragColor=vec4(mix(vec3(.57,.76,1.),vec3(.67,.45,.95),phase),edge*strength*.7);
      }`,
  });
  return {dots,streakGeometry,streakMaterial,uniforms};
}

export function createShip(){
  const hullGeometry=new BufferGeometry();
  hullGeometry.setAttribute('position',new Float32BufferAttribute([
    0,.015,-.69, -.17,.055,-.19, -.51,.005,.32, -.24,.09,.46, 0,.13,.36, .24,.09,.46, .51,.005,.32, .17,.055,-.19,
    0,-.12,.11, 0,.18,-.16,
  ],3));
  hullGeometry.setIndex([
    0,9,1,0,7,9,1,9,4,1,4,3,1,3,2,7,5,4,7,4,9,7,6,5,3,4,8,4,5,8,
    0,1,8,1,2,8,2,3,8,5,6,8,6,7,8,7,0,8,
  ]);
  hullGeometry.computeVertexNormals();
  const ship=new Group();
  ship.add(new Mesh(hullGeometry,new MeshStandardMaterial({color:0xa8c3e3,metalness:.45,roughness:.36})));
  const glass=new Mesh(new SphereGeometry(1,16,10),new MeshStandardMaterial({
    color:0x174563,metalness:.64,roughness:.22,emissive:0x062c47,emissiveIntensity:.6,
  }));
  glass.scale.set(.083,.070,.19);glass.position.set(0,.142,-.22);
  ship.add(glass);
  const hullStripe=new Mesh(new PlaneGeometry(.17,.25),new MeshBasicMaterial({color:0xffa757,side:2}));
  hullStripe.rotateX(-Math.PI/2);hullStripe.position.set(0,.009,.25);ship.add(hullStripe);
  const flames:Mesh<PlaneGeometry,ShaderMaterial>[]=[];
  const plumeGeometry=new PlaneGeometry(.27,.9);
  for(const side of [-1,1]){
    const flame=new Mesh(plumeGeometry,new ShaderMaterial({
      transparent:true,depthWrite:false,blending:AdditiveBlending,side:2,
      uniforms:{thrust:{value:.5}},
      vertexShader:`varying vec2 jet; void main(){jet=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`
        varying vec2 jet;
        uniform float thrust;
        void main(){
          float taper=max(0.,1.-abs(jet.x-.5)/(max(.03,jet.y*.38)));
          float glow=pow(taper,1.8)*pow(jet.y,1.1)*thrust;
          gl_FragColor=vec4(mix(vec3(.19,.50,1.),vec3(.87,1.,1.),pow(jet.y,6.)),glow);
        }`,
    }));
    flame.rotateX(-Math.PI/2);flame.position.set(side*.19,-.015,.80);
    ship.add(flame);flames.push(flame);
  }
  return {ship,flames};
}
