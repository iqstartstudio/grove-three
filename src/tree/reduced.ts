import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three'
import { windGLSL } from '../windShader.ts'
import { woodPaths } from './paths.ts'
import type { Skeleton } from './grow.ts'
import { createBarkMaterial } from './bark.ts'
import { getSpecies } from './species.ts'
import { joint, type TreeWind } from '../wind.ts'

// Keep every junction and leaf support. At middle distance a silhouette
// strip per path replaces the rings, hidden backs and end caps of the tubes.
export function branchStrips(tree: Skeleton, wind: TreeWind, girth?: number) {
  const geometry = new BufferGeometry()
  const positions: number[] = [],
    joints: number[] = [],
    fibers: number[] = [],
    widths: number[] = [],
    indices: number[] = []
  for (const { sections } of woodPaths(tree, girth)) {
    sections.forEach(({ center, node, radius }, i) => {
      const k = positions.length / 3
      const tangent = sections[Math.min(i + 1, sections.length - 1)].center
        .clone()
        .sub(sections[Math.max(0, i - 1)].center)
        .normalize()
      const pivot = joint(tree, node ?? 0)
      for (const side of [-1, 1]) {
        positions.push(center.x, center.y, center.z)
        joints.push(...pivot)
        fibers.push(tangent.x, tangent.y, tangent.z)
        widths.push(side * radius)
      }
      if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1)
    })
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(fibers, 3))
  geometry.setAttribute('windJoint', new Float32BufferAttribute(joints, 4))
  geometry.setAttribute('radius', new Float32BufferAttribute(widths, 1))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  geometry.boundingSphere!.radius += tree.height * 0.35
  const material = createBarkMaterial(getSpecies(tree.species).bark, tree.seed, wind)
  material.side = DoubleSide
  material.uniforms.details.value = false
  material.vertexShader =
    windGLSL +
    `
    attribute float radius;
    attribute vec4 windJoint;
    varying vec3 fiber,norm;
    varying vec4 info;
    void main(){
      fiber=vec3(sign(radius),0.,position.y);
      info=vec4(abs(radius)/windShape.w,1.,0.,0.);
      vec3 t=normalize(normalMatrix*normal);
      vec2 dir=normalize(vec2(-t.y,t.x)+vec2(1e-6));
      norm=vec3(dir*sign(radius)*.64,.77);
      vec4 p=modelViewMatrix*vec4(position+windOffset(position,windJoint),1.);
      p.xy+=dir*radius*length(modelMatrix[0].xyz);
      gl_Position=projectionMatrix*p;
    }`
  const mesh = new Mesh(geometry, material)
  mesh.name = tree.species + ' branches'
  mesh.castShadow = true
  const shadow = new ShaderMaterial({
    uniforms: wind.uniforms,
    side: DoubleSide,
    vertexShader: material.vertexShader,
    fragmentShader: `
    #include <packing>
    void main(){gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}`,
  })
  mesh.customDepthMaterial = shadow
  return {
    mesh,
    dispose() {
      geometry.dispose()
      material.dispose()
      shadow.dispose()
    },
  }
}
