import { BufferGeometry, CircleGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh, LineBasicMaterial, LineSegments,
  Matrix4, MeshBasicMaterial, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { LINE_STYLES, type Style } from './model.ts';
import type { createFlightRenderer, FlightFrame } from './flightRenderer.ts';

export type Segment = { x1: number; y1: number; x2: number; y2: number; z: number; style: Style };
export type ChartDot = { x:number; y:number; z:number; color:string };

export function createRenderer(canvas: HTMLCanvasElement, low: boolean, onLost: () => void,onRestored:()=>void) {
  const renderer = new WebGLRenderer({canvas,alpha:true,antialias:!low,powerPreference:'low-power'});
  const highRatio=Math.min(devicePixelRatio || 1,low ? 1 : 1.65);
  renderer.setClearColor(0x000000,0);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1,1,1,-1,.01,10);
  camera.position.z = 3;
  const capacity=low?16:48;
  const dotGeometry=new CircleGeometry(1,8);
  const dotMaterial=new MeshBasicMaterial({transparent:true,opacity:.56,depthWrite:false});
  const instanced=new InstancedMesh(dotGeometry,dotMaterial,capacity);
  instanced.frustumCulled=false;
  const transform=new Matrix4();
  const color=new Color();
  scene.add(instanced);
  const layers = Object.entries(LINE_STYLES).map(([style,entry]) => {
    const material = new LineBasicMaterial({color:entry.color,transparent:true,opacity:entry.opacity,depthWrite:false});
    const line = new LineSegments(new BufferGeometry(),material);
    line.frustumCulled = false;
    scene.add(line);
    return {style,line,material,dash:entry.dash};
  });
  const lost = (event: Event) => {event.preventDefault();onLost();};
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',onRestored);
  let previousWidth=0,previousHeight=0,ratio=0,slow=0,compact=low;
  let flight:ReturnType<typeof createFlightRenderer>|undefined;
  let loading:Promise<void>|undefined,disposed=false;
  function resize(width:number,height:number,pixelRatio:number) {
    if(ratio!==pixelRatio) {
      ratio=pixelRatio;renderer.setPixelRatio(ratio);
    }
    if(previousWidth!==width || previousHeight!==height) {
      previousWidth=width;previousHeight=height;renderer.setSize(width,height,false);
    }
  }
  return {
    render(width: number,height: number,segments: Segment[],dots:ChartDot[]) {
      resize(width,height,highRatio);
      for (const {style,line,dash} of layers) {
        const vertices: number[] = [];
        const toWorld = (x: number,y: number,z: number) => vertices.push(x / width * 2 - 1,1 - y / height * 2,Math.max(-.9,Math.min(.9,z)));
        for (const {x1,y1,x2,y2,z,style:segmentStyle} of segments) {
          if (style !== segmentStyle) continue;
          const length = Math.hypot(x2 - x1,y2 - y1);
          if (!dash || length < dash[0] || length > 5000) {
            toWorld(x1,y1,z); toWorld(x2,y2,z);
          } else {
            const dx = (x2 - x1) / length, dy = (y2 - y1) / length;
            for (let offset = 0; offset < length; offset += dash[0] + dash[1]) {
              const end = Math.min(length,offset + dash[0]);
              toWorld(x1+dx*offset,y1+dy*offset,z);toWorld(x1+dx*end,y1+dy*end,z);
            }
          }
        }
        let position=line.geometry.getAttribute('position') as Float32BufferAttribute|undefined;
        if(!position||position.array.length<vertices.length) {
          line.geometry.dispose();line.geometry=new BufferGeometry();
          const capacity=2**Math.ceil(Math.log2(Math.max(vertices.length,256)));
          position=new Float32BufferAttribute(new Float32Array(capacity),3).setUsage(DynamicDrawUsage);
          line.geometry.setAttribute('position',position);
        }
        position.array.set(vertices);position.needsUpdate=true;
        line.geometry.setDrawRange(0,vertices.length/3);
      }
      instanced.count=Math.min(capacity,dots.length);
      for(let index=0;index<instanced.count;index++){
        const point=dots[index];
        transform.makeScale(4/width,4/height,1);
        transform.setPosition(point.x/width*2-1,1-point.y/height*2,Math.max(-.9,Math.min(.9,point.z)));
        instanced.setMatrixAt(index,transform);
        instanced.setColorAt(index,color.set(point.color));
      }
      instanced.instanceMatrix.needsUpdate=true;
      if(instanced.instanceColor)instanced.instanceColor.needsUpdate=true;
      renderer.render(scene,camera);
    },
    prepareFlight() {
      loading??=import('./flightRenderer.ts').then(({createFlightRenderer})=>{
        if(!disposed)flight=createFlightRenderer(renderer);
      });
      return loading;
    },
    renderFlight(width:number,height:number,frame:FlightFrame,time:number) {
      if(!flight)return undefined;
      const frugal=compact||frame.low;
      const started=performance.now();
      resize(width,height,frugal?Math.min(.92,highRatio):highRatio);
      const result=flight.render(width,height,{...frame,low:frugal},time);
      if(!compact) {
        slow=performance.now()-started>19?slow+1:Math.max(0,slow-1);
        if(slow>7)compact=true;
      }
      return result;
    },
    dispose() {
      disposed=true;
      canvas.removeEventListener('webglcontextlost',lost);
      canvas.removeEventListener('webglcontextrestored',onRestored);
      for (const {line,material} of layers) {line.geometry.dispose();material.dispose();}
      instanced.dispose();
      dotGeometry.dispose();
      dotMaterial.dispose();
      flight?.dispose();
      renderer.dispose();
    },
  };
}
