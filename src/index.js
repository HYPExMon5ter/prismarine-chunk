const chunkImplementations = {
  pc: {
    1.8: './pc/1.8/chunk',
    1.9: './pc/1.9/chunk',
    '1.10': './pc/1.9/chunk',
    1.11: './pc/1.9/chunk',
    1.12: './pc/1.9/chunk',
    1.13: './pc/1.13/chunk',
    1.14: './pc/1.14/chunk',
    1.15: './pc/1.15/chunk',
    1.16: './pc/1.16/chunk',
    1.17: './pc/1.17/chunk',
    1.18: './pc/1.18/chunk',
    1.19: './pc/1.18/chunk',
    '1.20': './pc/1.18/chunk',
    1.21: './pc/1.18/chunk',
    26.1: './pc/1.18/chunk',
    26.2: './pc/1.18/chunk',
    26.3: './pc/1.18/chunk'
  },
  bedrock: {
    0.14: './bedrock/0.14/chunk',
    '1.0': './bedrock/1.0/chunk',
    1.3: './bedrock/1.3/chunk',
    1.16: './bedrock/1.3/chunk',
    1.17: './bedrock/1.3/chunk',
    1.18: './bedrock/1.18/chunk',
    1.19: './bedrock/1.18/chunk',
    '1.20': './bedrock/1.18/chunk',
    1.21: './bedrock/1.18/chunk'
  }
}

module.exports = loader
// Caching (loaded lazily so PC-only consumers never parse Bedrock blob code)
let blobCache
function getBlobCache () {
  return (blobCache ??= require('./bedrock/common/BlobCache'))
}
Object.defineProperties(module.exports, {
  BlobEntry: { enumerable: true, get: () => getBlobCache().BlobEntry },
  BlobType: { enumerable: true, get: () => getBlobCache().BlobType }
})

function loader (registryOrVersion) {
  const registry = typeof registryOrVersion === 'string' ? require('prismarine-registry')(registryOrVersion) : registryOrVersion
  const version = registry.version
  if (!version) throw new Error('Specified version does not exist')
  try {
    const implPath = chunkImplementations[version.type][version.majorVersion]
    if (!implPath) throw new TypeError('missing chunk implementation')
    return require(implPath)(registry)
  } catch (e) {
    if (e instanceof TypeError) {
      console.error(e)
      throw new Error(`[Prismarine-chunk] No chunk implementation for ${version?.type} ${version?.majorVersion} found`)
    } else {
      console.log(`Error while loading ${version.type} - ${version.majorVersion}`)
      throw e
    }
  }
}
