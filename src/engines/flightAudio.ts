import { clamp } from './geometry.ts';

/** A synthesized cabin hum. Creating it requires the same user gesture as the app's audio context. */
export function createFlightAudio(context: AudioContext) {
  const buffer=context.createBuffer(1,context.sampleRate*2,context.sampleRate);
  const channel=buffer.getChannelData(0);
  let sample=0,seed=18971;
  for(let index=0;index<channel.length;index++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    sample=.975*sample+(seed/4294967296-.5)*.025;
    channel[index]=sample;
  }
  const air=context.createBufferSource(),hum=context.createOscillator(),filter=context.createBiquadFilter(),
    blend=context.createGain(),level=context.createGain();
  air.buffer=buffer;air.loop=true;air.connect(filter);filter.connect(level);
  hum.type='triangle';hum.frequency.value=41;hum.connect(blend);blend.connect(level);
  blend.gain.value=.12;
  filter.type='lowpass';filter.frequency.value=170;
  level.gain.value=0;level.connect(context.destination);
  air.start();hum.start();
  return {
    update(intensity:number,volume:number,transit:boolean,active:boolean) {
      const at=context.currentTime, power=clamp(intensity,0,1);
      level.gain.setTargetAtTime(active?clamp(volume,0,100)*(.001+.0045*power):0,at,.13);
      hum.frequency.setTargetAtTime((transit?62:34)+power*(transit?59:42),at,.18);
      filter.frequency.setTargetAtTime((transit?372:115)+power*280,at,.22);
    },
    dispose(){air.stop();hum.stop();level.disconnect();},
  };
}
