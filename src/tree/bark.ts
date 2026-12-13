// Palette stops adapted from paintTree2.ts, copyright (c) 2026 Code Frames.
// MIT licence in LICENSE-Code-Frames.txt. All surface detail is evaluated in GLSL.
import { Color, ShaderMaterial, Vector3 } from 'three'
import { windGLSL } from '../windShader.ts'
import type { TreeWind } from '../wind.ts'
import type { Bark } from './species.ts'

export const palettes: Record<Bark, string[]> = {
  grey: ['#c4c1ba', '#aaa7a2', '#8a8a92', '#3a4060', '#232840'],
  brown: ['#b89e84', '#9c826a', '#7c6656', '#4a3636', '#2e2228'],
  birch: ['#f1f0ea', '#e2e0d9', '#c9c7c1', '#5c5a68', '#363544'],
  dark: ['#a07e68', '#846652', '#684e42', '#3c2c2e', '#261c22'],
}
export function setPalette(material: ShaderMaterial, kind: Bark) {
  const stops: Color[] = material.uniforms.tones.value
  palettes[kind].forEach((hex, i) => stops[i].set(hex))
  material.uniforms.birch.value = kind === 'birch'
}

export function createBarkMaterial(kind: Bark, seed: number, wind?: TreeWind) {
  const material = new ShaderMaterial({
    name: 'Grove • bark',
    uniforms: {
      ...wind?.uniforms,
      tones: { value: palettes[kind].map((hex) => new Color(hex)) },
      birch: { value: kind === 'birch' },
      sun: { value: new Vector3(-0.55, 0.7, 0.55).normalize() },
      seed: { value: (seed % 4093) * 0.1351 },
      details: { value: true },
      canopyShade: { value: 0 },
    },
    vertexShader:
      (wind ? windGLSL + 'attribute vec4 windJoint; attribute vec3 windCenter;' : '') +
      `
    attribute vec3 grain;
    attribute vec4 barkData;
    varying vec3 fiber, norm;
    varying vec4 info;
    void main(){
      fiber=grain;
      info=barkData;
      norm=normalMatrix*normal;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position${wind ? '+windOffset(windCenter,windJoint)' : ''},1.);
    }`,
    fragmentShader: `
    uniform vec3 tones[5], sun;
    uniform float seed, canopyShade;
    uniform bool birch, details;
    varying vec3 fiber, norm;
    varying vec4 info;

    float hash(vec2 p){
      vec3 k=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)+seed);
      k+=dot(k,k.yzx+33.33);
      return fract((k.x+k.y)*k.z);
    }
    // Wrap the horizontal lattice at one circumference to avoid a UV seam.
    float noise(vec2 p,float period){
      vec2 i=floor(p), f=fract(p);
      f=f*f*(3.-2.*f);
      vec2 col=mod(i.xx+vec2(0.,1.),period);
      float a=hash(vec2(col.x,i.y)), b=hash(vec2(col.y,i.y));
      float c=hash(vec2(col.x,i.y+1.)), d=hash(vec2(col.y,i.y+1.));
      return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
    }
    // A broken, bowed fissure. The second stroke is the lit upper lip.
    vec2 fissure(vec2 p, float cols, float density, float thick){
      vec2 id=floor(p);
      id.x=mod(id.x,cols);
      float a=hash(id+7.4), b=hash(id-13.1);
      vec2 q=fract(p)-.5-vec2(.15*(b-.5),.45*(a-.5));
      float span=.09+.23*b;
      q.y+=.052*cos(q.x*12.+b*4.)+q.x*(a-.5)*.34;
      float halfWidth=thick*(.6+.8*a)*max(0.,1.-pow(abs(q.x/span),2.));
      float fade=(1.-smoothstep(.75*span,span,abs(q.x)))*step(a,density);
      return fade*(1.-smoothstep(vec2(halfWidth*.35),vec2(halfWidth+.018),abs(vec2(q.y,q.y-1.35*thick))));
    }
    vec3 knot(vec3 col,vec2 p,float light) {
      float r=length(p+vec2(.14*sin(p.y*3.),.07*sin(p.x*4.)));
      float wave=cos(14.*r);
      float rim=smoothstep(.85,1.,r)*(1.-smoothstep(1.,1.17,r));
      float eye=1.-smoothstep(.37,.51,r);
      float rings=(1.-smoothstep(.65,1.4,r))*(.28+.19*wave);
      col=mix(col,tones[4],clamp(eye*.88+rings,0.,.97));
      return mix(col,tones[0],rim*clamp(.3+.6*(p.y-p.x),0.,1.)*light);
    }
    void main(){
      vec3 N=normalize(norm);
      vec3 L=normalize(mat3(viewMatrix)*sun);
      float nl=dot(N,L);
      float r=info.x;
      float trunk=1.-smoothstep(.87,1.,info.y);
      float root=info.z;
      float thickness=smoothstep(.45,8.,r);
      float lit=nl-.16*(1.-thickness)-.32*root-.42*(1.-smoothstep(0.,.16,info.y));
      float angle=atan(fiber.y,fiber.x+1.e-7)/6.2831853;
      float y=fiber.z;
      float aa=length(fwidth(fiber.xy));
      float detail=details ? smoothstep(.85,3.6,r)*(1.-smoothstep(.15,.68,aa)) : 0.;
      float wide=0.,stripe=0.;
      if(detail>.0){
        wide=noise(vec2(angle*11.,y*.034),11.)-.5;
        angle+=.012*wide+.003*sin(y*.1);
        stripe=noise(vec2(angle*49.,y*.067),49.)-.5;
        lit+=detail*(.23*wide+.10*stripe);
      }
      // The five bands retain the source's abrupt shift from midtone to cool shade.
      vec3 col=mix(tones[4],tones[3],smoothstep(-.68,-.56,lit));
      col=mix(col,tones[2],smoothstep(-.19,-.09,lit));
      col=mix(col,tones[1],smoothstep(.24,.35,lit));
      col=mix(col,tones[0],smoothstep(.63,.72,lit));
      col=mix(tones[4],col,.15+.85*smoothstep(.18,5.5,r));
      float wrap=.34+.66*smoothstep(-.5,.58,lit);
      if(detail>0.){
        vec3 paint=col;
        // Streaks and scattered bright chips follow the transported grain.
        float flake=noise(vec2(angle*84.,y*.29),84.);
        paint*=1.+.14*wide+.13*stripe;
        paint=mix(paint,tones[3],.28*smoothstep(.23,.42,stripe));
        paint=mix(paint,tones[0],.58*smoothstep(.79,.92,flake)*wrap);
        if(birch){
          float blotch=noise(vec2(angle*9.,y*.080),9.);
          float blackSpot=smoothstep(.76,.82,blotch+.18*stripe);
          vec2 marks=fissure(vec2(angle*5.,y*.189),5.,.64,.105);
          vec2 shortMarks=fissure(vec2(angle*9.+.22,y*.24+.31),9.,.38,.078);
          paint=mix(paint,tones[4]*.63,clamp(.95*marks.x+.91*blackSpot+.78*shortMarks.x,0.,.97));
        }else{
          // Split bark and shorter cracks. Silvery sun-facing chips sit along their edges.
          float split=noise(vec2(angle*34.,y*.039),34.);
          float narrow=(1.-smoothstep(.008,.052,abs(split-.47)))*smoothstep(.14,.34,wide);
          vec2 cracks=fissure(vec2(angle*7.,y*.073),7.,.43,.037);
          paint=mix(paint,tones[4],clamp(.64*cracks.x+.52*narrow,0.,.84));
          paint=mix(paint,tones[0],cracks.y*.58*wrap);
        }
        if(trunk>.0){
          vec2 scar=vec2(fract(angle+.558)-.5,info.y-.294)*vec2(24.,43.);
          vec2 back=vec2(fract(angle+.027)-.5,info.y-.735)*vec2(32.,54.);
          paint=knot(knot(paint,scar,wrap),back,wrap);
        }
        col=mix(col,paint,detail);
      }
      if(info.w>.001){
        float d=length(fiber.xy);
        vec3 cut=mix(tones[1],vec3(.88,.66,.40),.46+.11*cos(d*27.));
        col=mix(cut,tones[3],smoothstep(.70,.88,d));
      }
      // Darken wood entering the crown, fading smoothly at the fork.
      float cover=canopyShade*smoothstep(.78,1.,info.y)*(1.-root);
      col=mix(col,mix(tones[4],vec3(.008,.02,.06),.4),.94*cover);
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`,
  })
  return material
}
