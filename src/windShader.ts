// Tree response adapted from hillside/trees.ts, Code Frames (2026), MIT.
// Every pass uses this same function, including both depth materials.
import { halfSamples, period, bursts } from './wind.ts'

export const windGLSL = `
uniform vec2 windAxis;
uniform vec4 windShape,windMotion,windCurve,windClock;
uniform vec2 windStrip[${2 * halfSamples + 1}];
const float windPeriod=${period}.0;
const vec3 vertical=vec3(0.,1.,0.);
vec3 downwind(){
  return normalize(vec3(windAxis.x,0.,windAxis.y)*mat3(modelMatrix));
}
vec2 windAt(vec3 p){
  float distanceAlong=dot((mat3(modelMatrix)*p).xz,windAxis);
  float s=clamp(${halfSamples}.+distanceAlong*windClock.w,0.,${2 * halfSamples}.);
  int i=min(int(s),${2 * halfSamples - 1});
  return mix(windStrip[i],windStrip[i+1],s-float(i));
}
float flutterNoise(float t){
  vec2 h=fract(sin((floor(t)+vec2(0.,1.))*127.1+311.7)*43758.5453);
  return 2.*mix(h.x,h.y,smoothstep(0.,1.,fract(t)))-1.;
}
vec3 turnWind(vec3 v,vec3 dir,float angle){
  float x=dot(v,dir), c=cos(angle)-1., s=sin(angle);
  return v+dir*(c*x+s*v.y)+vertical*(c*v.y-s*x);
}
// Animated centreline offset in local metres. The outer tube radius stays
// intact and both rings that meet at a fork get identical translations.
vec3 bend(vec3 p,vec4 jointData,float t){
  vec3 dir=downwind();
  float height=windShape.x, radius=windShape.y, m=windShape.w;
  float fq=windMotion.x, limb=windMotion.y, ph=windMotion.w;
  vec2 air=windStrip[${halfSamples}];
  float f=clamp(p.y/height,0.,1.15);
  if(windCurve.w==1.){
    f=clamp(p.y/(height+40.*m),0.,1.);
    float wave=2.*radius*.012*(.35+air.x);
    float rise=sin(t*1.9-f*2.6+ph);
    float dx=2.*radius*.035*(air.y-.22)*pow(f,1.4)
       +wave*f*(rise+.4*sin(t*3.1-4.*f+2.*ph));
    return windClock.z*(dir*dx+vertical*(wave*.25*f*f*max(0.,rise)));
  }
  float fb=max(0.,(f-windCurve.x)/(1.-windCurve.x));
  float dx=windCurve.z*pow(fb,windCurve.y);
  float dy=0.;
  float v=1066.-p.y/m;
  vec2 radial=p.xz-vec2(windShape.z*min(1.,f*1.3),0.);
  float rr=length(radial)/radius;
  float a=pow(min(1.3,rr),1.6)*min(1.,f*1.8);
  if(a>.002 && (windCurve.w!=2. || f>.32)){
    float side=dot(radial,dir.xz)/max(.0001,length(radial));
    float bob=(.45+.55*air.x)*limb;
    float trail=limb*(air.y-.18);
    dy-=a*radius*.028*(bob*sin(t*1.35*fq+side*1.7+ph+v*.004)+.35*trail*side);
    dx+=a*radius*(.03*trail*(.8+.2*side)+.008*bob*sin(t*1.1*fq+2.*ph+side));
  }
  vec3 base=windClock.z*(dir*dx+vertical*dy);
  if(jointData.w<0.) return base;
  vec3 pivot=jointData.xyz, arm=p-pivot;
  vec2 sampleAir=windAt(pivot);
  float g=windCurve.w==2.?.85*sampleAir.y:sampleAir.x;
  float r=jointData.w;
  ph+=r*6.283185;
  float rate=(1.05+.75*r)*fq;
  float rim=smoothstep(.28,.94,length(pivot.xz)/radius);
  float sway=(.022+.045*g)*(sin(t*rate+ph)+.45*sin(t*rate*2.2+ph*1.7));
  float flutter=(.008+.024*rim)*(.4+g)*flutterNoise(t*(2.6+1.4*r)+ph*13.);
  float angle=(.06*g*limb+sway+flutter)*windClock.z;
  float d=min(1.6,length(arm)/(60.*m));
  float cloth=windMotion.z*(.45+.75*g)*1.3;
  float curl=limb*2.4*max(0.,g-.15)*pow(d,1.3);
  // Fade the wave to zero at the actual pivot to keep junctions welded.
  float wave=cloth*sin(t*2.3*fq-v*.06+ph)*min(1.,1.3*d);
  float lift=cloth*.3*cos(t*2.*fq-v*.05+ph*1.3)*min(1.,d);
  return base+(turnWind(arm,dir,angle)-arm)
       +m*windClock.z*(dir*(wave+curl)-vertical*lift);
}
vec3 windOffset(vec3 p,vec4 jointData){
  if(windClock.z==0.)return vec3(0.);
  vec3 delta=bend(p,jointData,windClock.x);
  if(windClock.y>0.)delta=mix(delta,bend(p,jointData,windClock.x-windPeriod),windClock.y);
  return delta;
}
`

export const bladeGLSL = `
uniform vec2 windFlights[${bursts.length}];
attribute vec4 windJoint, anchorStart, anchorEnd;
varying float underside;
float flick(float t,float phase){
  return sin(t*(3.+3.*phase)+phase*97.);
}
void blowLeaf(inout vec3 base,inout vec3 offset,inout vec3 n){
  underside=0.;
  if(windClock.z==0.) return;
  // Interpolate after bending. This keeps every petiole on the exact segment,
  // even on the extra foreground sprays and at the strongest gust.
  base+=mix(windOffset(anchorStart.xyz,windJoint),windOffset(anchorEnd.xyz,windJoint),anchorStart.w);
  if(windCurve.w==1.) return;
  float phase=anchorEnd.w;
  float t=windClock.x;
  vec2 air=windAt(windJoint.w<0.?base:windJoint.xyz);
  float g=windClock.z*(windCurve.w==2.?.85*air.y:air.x);
  float flip=mix(flick(t,phase),flick(t-windPeriod,phase),windClock.y);
  float pale=smoothstep(.8,1.,flip)*smoothstep(.4,1.65,g);
  underside=.63*pale;
  float turn=(.04+.13*leafData.w)*flip*g+.82*pale;
  vec3 dir=downwind();
  // Sparse seeded rim leaves peel away in the strongest gusts. Their
  // downwind travel integrates the same field even during a backwards seek.
  if(phase<.006 && leafData.w>.55 && leafForm.y==0.){
    float k=phase/.006*${bursts.length}.;
    vec2 flight=windFlights[min(int(k),${bursts.length - 1})];
    float age=flight.x, r=fract(k);
    if(age>=4.5)offset*=smoothstep(4.5,5.15,age);
    else if(age>0.){
      float h=windShape.x;
      base+=dir*h*flight.y*(.14+.12*r)
        +cross(dir,vertical)*(.033*h*sin(age*3.)*sin(19.*r));
      base.y+=h*(.033*sin(age*4.+r)*sin(age*2.)-(.023+.02*r)*age*age);
      turn+=age*(4.+r*3.);
      offset*=1.-smoothstep(3.3,4.5,age);
    }
  }
  offset=turnWind(offset,dir,turn);
  n=turnWind(n,dir,turn);
}
`
