// Static scope checks for the 3D renderer.
// Validates: Requirements 2.2, 2.3, 2.4, 2.5, 9.1

import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SRC = join(process.cwd(), 'src')
const THREE_DIR = join(SRC, 'components', 'intersection', 'three')

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return name === '__tests__' ? [] : walk(p)
    return /\.(js|jsx)$/.test(name) ? [p] : []
  })
}

const imports = (file) => [...readFileSync(file, 'utf8').matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1])

describe('3D renderer scope', () => {
  const rendererFiles = walk(THREE_DIR)

  it('is never imported by the simulation, controllers, analytics or scenarios', () => {
    for (const area of ['simulation', 'controllers', 'analytics', 'scenarios', 'utils']) {
      for (const file of walk(join(SRC, area))) {
        for (const spec of imports(file)) {
          expect(spec, relative(SRC, file)).not.toMatch(/components|three|@react-three/)
        }
      }
    }
  })

  it('does not import engine actions or mutating simulation APIs', () => {
    for (const file of rendererFiles) {
      for (const spec of imports(file)) {
        expect(spec, relative(SRC, file)).not.toMatch(/simulation\/|controllers\/|analytics\/|scenarios\/|hooks\//)
      }
    }
  })

  it('loads no external models, images, textures, fonts or network resources', () => {
    for (const file of rendererFiles) {
      const text = readFileSync(file, 'utf8')
      const where = relative(SRC, file)
      expect(text, where).not.toMatch(/\b(GLTFLoader|OBJLoader|FBXLoader|TextureLoader|FontLoader|useLoader|useGLTF|useTexture)\b/)
      expect(text, where).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|https?:\/\//)
      expect(text, where).not.toMatch(/\.(png|jpe?g|webp|gif|glb|gltf|obj|fbx|hdr|ttf|otf|woff2?)['"]/)
      for (const spec of imports(file)) {
        expect(spec.startsWith('.') || spec === 'react' || spec === 'three' || spec === '@react-three/fiber', `${where}: ${spec}`).toBe(true)
      }
    }
  })

  it('adds only three and React-18-compatible @react-three/fiber as runtime dependencies', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'))
    expect(Object.keys(pkg.dependencies).sort()).toEqual(
      ['@react-three/fiber', 'lucide-react', 'react', 'react-dom', 'recharts', 'three'].sort(),
    )
    expect(pkg.dependencies['@react-three/fiber']).toMatch(/^\^8\./)
    expect(pkg.dependencies.react).toMatch(/^\^18\./)
  })
})
