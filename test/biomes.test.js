/* eslint-env mocha */
const assert = require('assert')
const { SmartBuffer } = require('smart-buffer')
const { Vec3 } = require('vec3')
const chunkLoader = require('../')
const createBiomeSection = require('../src/pc/common/PaletteBiome')

function forEachBlock (fn) {
  for (let y = 0; y < 16; y++) {
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) fn({ x, y, z })
    }
  }
}

function writeSection (section) {
  const buffer = new SmartBuffer()
  section.write(buffer)
  return buffer.toBuffer()
}

describe('biome sections', () => {
  describe('one biome per block (26.4+)', () => {
    const BiomeSection = createBiomeSection(true)

    // The container vanilla 26.4 writes for biome = (x + y + z) % 2: 1 bit, palette [0, 1], no size prefix, 64 longs
    const golden = Buffer.from('01020001' + ('5555aaaa'.repeat(8) + 'aaaa5555'.repeat(8)).repeat(8), 'hex')

    it('reads and writes the container vanilla sends', () => {
      const reader = SmartBuffer.fromBuffer(golden)
      const section = BiomeSection.read(reader, 7, true)
      assert.strictEqual(reader.remaining(), 0)
      forEachBlock(pos => assert.strictEqual(section.get(pos), (pos.x + pos.y + pos.z) % 2))
      assert.deepStrictEqual(writeSection(section), golden)
    })

    it('builds the container vanilla sends from individual biomes', () => {
      const section = new BiomeSection({ noSizePrefix: true })
      forEachBlock(pos => section.set(pos, (pos.x + pos.y + pos.z) % 2))
      assert.deepStrictEqual(writeSection(section), golden)
    })

    // 1 to 8 bits per biome, all in a local palette
    for (const [biomeCount, bits] of [[1, 0], [2, 1], [3, 2], [5, 3], [9, 4], [17, 5], [33, 6], [66, 7], [256, 8]]) {
      it(`keeps ${biomeCount} biomes in a ${bits} bit local palette`, () => {
        const biomeAt = ({ x, y, z }) => ((y << 8) | (z << 4) | x) % biomeCount
        const section = new BiomeSection({ noSizePrefix: true })
        forEachBlock(pos => section.set(pos, biomeAt(pos)))

        const written = writeSection(section)
        assert.strictEqual(written[0], bits)
        const reader = SmartBuffer.fromBuffer(written)
        const restored = BiomeSection.read(reader, 7, true)
        assert.strictEqual(reader.remaining(), 0)
        forEachBlock(pos => assert.strictEqual(restored.get(pos), biomeAt(pos)))
      })
    }
  })

  it('one biome per 4x4x4 cell (1.18 to 26.3)', () => {
    const section = new (createBiomeSection(false))({ noSizePrefix: true })
    section.set({ x: 1, y: 2, z: 3 }, 7)
    // 1 bit, palette [0, 7] and a single long with the bit at y << 4 | z << 2 | x set
    assert.strictEqual(writeSection(section).toString('hex'), '01020007' + '0000200000000000')
  })
})

describe('chunk column biomes', () => {
  const options = { minY: -64, worldHeight: 384 }
  // Both are in the same 4x4x4 cell
  const first = new Vec3(4, -55, 9)
  const second = new Vec3(6, -53, 10)

  function reload (Chunk, chunk) {
    const restored = new Chunk(options)
    restored.load(chunk.dump())
    return restored
  }

  describe('26.4', () => {
    let Chunk
    before(() => { Chunk = chunkLoader('26.4') })

    it('keeps two biomes in the same 4x4x4 cell through dump and load', () => {
      const chunk = new Chunk(options)
      chunk.setBiome(first, 1)
      chunk.setBiome(second, 2)

      const restored = reload(Chunk, chunk)
      assert.strictEqual(restored.getBiome(first), 1)
      assert.strictEqual(restored.getBiome(second), 2)
      assert.strictEqual(restored.getBiome(first.offset(1, 0, 0)), 0)
      assert.deepStrictEqual(restored.dump(), chunk.dump())
    })

    it('keeps different biomes and blocks in every section', () => {
      const chunk = new Chunk(options)
      const biomeAt = (x, y, z) => (x + z + (y >> 4) + 4) % 17
      const forEachPos = fn => {
        for (let y = -64; y < 320; y += 5) {
          for (let z = 0; z < 16; z++) {
            for (let x = 0; x < 16; x++) fn(new Vec3(x, y, z))
          }
        }
      }
      forEachPos(pos => {
        chunk.setBiome(pos, biomeAt(pos.x, pos.y, pos.z))
        chunk.setBlockStateId(pos, pos.x + 1)
      })

      const restored = reload(Chunk, chunk)
      forEachPos(pos => {
        assert.strictEqual(restored.getBiome(pos), biomeAt(pos.x, pos.y, pos.z))
        assert.strictEqual(restored.getBlockStateId(pos), pos.x + 1)
      })
    })

    it('keeps per-block biomes through json', () => {
      const chunk = new Chunk(options)
      chunk.setBiome(first, 1)
      chunk.setBiome(second, 2)

      const restored = Chunk.fromJson(chunk.toJson())
      assert.strictEqual(restored.getBiome(first), 1)
      assert.strictEqual(restored.getBiome(second), 2)
      assert.deepStrictEqual(restored.dump(), chunk.dump())
    })

    it('loads per-block biomes from a disk section', () => {
      const registry = require('prismarine-registry')('26.4')
      const chunk = new Chunk(options)
      // The index of `first` in its section is (9 << 8) | (9 << 4) | 4, so long 38 bit 20
      const longs = Array.from({ length: 64 }, () => [0, 0])
      longs[38] = [0, 1 << 20]
      chunk.loadSection(-4, { palette: [{ Name: 'minecraft:air' }] }, {
        palette: ['minecraft:plains', 'minecraft:desert'],
        data: longs,
        bitsPerBiome: 1
      })

      const restored = reload(Chunk, chunk)
      assert.strictEqual(restored.getBiome(first), registry.biomesByName.desert.id)
      assert.strictEqual(restored.getBiome(second), registry.biomesByName.plains.id)
    })
  })

  it('26.3 shares one biome across each 4x4x4 cell', () => {
    const Chunk = chunkLoader('26.3')
    const chunk = new Chunk(options)
    const emptySize = chunk.dump().length
    chunk.setBiome(first, 1)

    const restored = reload(Chunk, chunk)
    for (const pos of [first, second]) assert.strictEqual(restored.getBiome(pos), 1)
    assert.strictEqual(restored.getBiome(first.offset(4, 0, 0)), 0)
    // A two entry palette and a single long instead of one varint
    assert.strictEqual(chunk.dump().length, emptySize + 2 + 8)
  })
})
