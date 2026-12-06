export interface Immersion {
  dynamicSpace:boolean;
  speedLines:boolean;
  cameraShake:boolean;
  engineTrail:boolean;
  jumpEffects:0|1|2;
  ambientVolume:number;
  autoFollow:boolean;
  reducedMotion:boolean;
  lowPower:boolean;
}

export const DEFAULT_IMMERSION:Readonly<Immersion>={
  dynamicSpace:true,speedLines:true,cameraShake:true,engineTrail:true,jumpEffects:1,
  ambientVolume:40,autoFollow:true,reducedMotion:false,lowPower:false,
};
