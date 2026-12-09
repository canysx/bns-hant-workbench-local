// RSA parameters from RedDot-3ND7355/BnSTranslate, Pilao/configurator.cs.
const keys = [
  {
    "modulus": "b1ada0c7b3e5c259b58058651f0e00318c8d590fc2bd88bcce9253b2d1fd623982ad9c87f623682401c64e173e1013b6cebba98a9b30b74f2229676e1956ff1787a72d7892a418ccef09efe1ad74b4b5e9f014682e883233d711d3e6a5ed8d7c9df6d346f536c32a0088d533fdab00293971ce9e536a0aa1513cb0893f0ac5e3",
    "verificationExponent": "50b454fb60b353fbfb7d38a975d99e2ce372b0a980032740db738ba105d0d9f4d56e96530b7239b3613af9ed84bb38b9285e053c781140b2290a3578c4f9c713ded281925c27abfb9b0e0e86afe8a558ddd386119901857b6a11c0a6c0cc6da4b89e96f9b420bbd3b57184caf1fefd5048a245651fa314b309ba505bb6682d41",
    "exponent": "10001"
  },
  {
    "modulus": "b4154b725ced9b847dc47838d806405096fc4e993218a1b13ddbc1cc627d4b2fd8c341123477a4578533b46483a2aef7b4926e1ddc5d5f294c3b3b0e3955109846307ee314407629df45ba97001f005c8bf3a3dc23427bc7c0f24785cabcb00219e2ec6aec043d3efebf36a1c05e2f6cf406c415b72c598b3c00d5143554c475",
    "verificationExponent": "7b3636b0c0b431bbacf147f05c9daa53797a97ac698240df2c1bb7b5478dc26bb23ba5c1f6f405157ca5abbf39f18d151e0f32186c35d66e4322237dcfec4bb53d40f5bb40822e9f3f8300682ba9b8098ffb456f63700f3acead8692fecec0baf38a86aaaccee68b088a4ec4757c16c235657b0df4c60e493ffca1930eebbfe1",
    "exponent": "10001"
  },
  {
    "modulus": "e9fac4109a915c4bb2fedb4a34ac5165976fa8081e4a2d320f033332ee25661b6ae3fb1ba236d01f6ce472c114cfa3c9ec06fd66dcb612e0433b5649a183766348b53ef8be6af18625bc13b87b8f6a0df9da1c47c153db05767ffe4a3194be09d49f4540ab445870424640cced46150640906f923a93d7c4b7225e8ebcdd9a09",
    "verificationExponent": "179ed11c3bfe60aae3af06c43efd065a93271a77775755a8b00b4aa7e192b4f41f9e54433de4faadb1787e7d2f74a6bc43af90f54962b8151bb469c9951c885edc157ae3b0f705aba32035493d8f63e6c5e336cb0447b52bf30e702391dcba228e4f85020a42c00ef877ac6d23c46fb9726ca50e7e816d5faeb9c6dc39683801",
    "exponent": "10001"
  },
  {
    "modulus": "e27ffdc4fc02a67dbf4c65d8d1b09cdb7c5729d53d8a86c29764423164c3833d7bba1f8997c5be26f722f9aa724f25c361d407f2787648a914a4062c432f1b03dbfc93e65b603cada7f0c07072817d8ff571c927250ad64ad6f3c50c115d21ac996998d2fc025b62bb8939161906f1a34a911bf2f5d3fa835d02f17fb6e6c84f",
    "verificationExponent": "c590d8fd12c9090a946b8246fe98ec29732ae07d7541b8cc519b8d35626c3bb4cc908be3cbb41b6a0795c56acc6c874706b518fd81dfc2ff60d6b5dfb3f689bb4ecd31914d2354d9a01c2f1235713e7a23884f42adb347e3237e23218b9ea3488b0c0d29d178e4b5672d37c17a188357959035abc7dbdf254d5122ac1d5812f9",
    "exponent": "10001"
  },
  {
    "modulus": "d5160d7dd97588e4210aecc15a89f159c8e6f0b19d053af25f3c0e7bb17528032b06923cba72a9da6e5b244ac9b5c43c8ec65dfd9b1e7dd40ad7742b4274b82714f9715133b6bce51b448f5cbdb1f800b1bf8d616a3b516c49144975816014b4a5b1d90c36d206f9d008ab1564fadb5afe4131ced0c203f424f6c0862e966681",
    "verificationExponent": "51acc23f1abb125d5eccf132aba1740116206ee1a56dfbca2af6ba166f4e98a79e364697405ff2fae691c8b761d969fe4c3b7c8b5889b7712f36a6306ea88e6cb90a5df053b292c161d23f67efce1e2518d2db6eb876eeb3f44962a61c2b6b57e77e4281af5ec782be91f0b613f7729dd18c5a44665c13a25f8bc8fee0c6381",
    "exponent": "10001"
  }
];

const signatureOffset = 35;
const signatureSize = 128;
const placeholder = Uint8Array.from(
  '757567f6d4a816d4314fad5ca14e77dfd21c3882af93b9efc6eac20d443a6553'.match(/../g),
  byte => parseInt(byte, 16)
);

function toInteger(bytes) {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value;
}

function toBytes(value) {
  const result = new Uint8Array(signatureSize);
  for (let i = result.length - 1; i >= 0; i--) {
    result[i] = Number(value & 255n);
    value >>= 8n;
  }
  return result;
}

function power(value, exponent, modulus) {
  let result = 1n;
  while (exponent > 0n) {
    if (exponent & 1n) result = result * value % modulus;
    value = value * value % modulus;
    exponent >>= 1n;
  }
  return result;
}

async function digest(bytes) {
  const unsigned = bytes.slice();
  unsigned.fill(0, signatureOffset, signatureOffset + signatureSize);
  unsigned.set(placeholder, signatureOffset);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', unsigned));
}

function isVersion3(bytes) {
  return bytes.length >= 225 &&
    new TextDecoder().decode(bytes.subarray(0, 8)) === 'UOSEDALB' &&
    bytes[8] === 3;
}

function matches(bytes, hash, key) {
  const modulus = BigInt('0x' + key.modulus);
  const signature = toInteger(bytes.subarray(signatureOffset, signatureOffset + signatureSize));
  if (signature >= modulus) return false;
  const block = toBytes(power(signature, BigInt('0x' + key.verificationExponent), modulus));
  if (block[0] !== 0 || block[1] !== 2) return false;
  const separator = block.indexOf(0, 2);
  if (separator < 10 || block.length - separator - 1 !== hash.length) return false;
  return hash.every((byte, i) => byte === block[separator + 1 + i]);
}

export async function verifyDatSignature(bytes) {
  if (!isVersion3(bytes)) return false;
  const hash = await digest(bytes);
  return keys.some(key => matches(bytes, hash, key));
}

export async function signDat(bytes, sourceBytes) {
  if (!isVersion3(sourceBytes)) {
    if (isVersion3(bytes)) throw Error('底板与导出文件的签名版本不一致。');
    return bytes;
  }
  if (!isVersion3(bytes)) throw Error('导出文件缺少 V3 DAT 文件头。');
  const sourceHash = await digest(sourceBytes);
  const key = keys.find(candidate => matches(sourceBytes, sourceHash, candidate));
  if (!key) throw Error('无法识别底板的签名，请使用受支持的官方韩文原包。');
  const block = new Uint8Array(signatureSize);
  block[1] = 2;
  const padding = block.subarray(2, 95);
  crypto.getRandomValues(padding);
  for (let i = 0; i < padding.length; i++) {
    while (padding[i] === 0) crypto.getRandomValues(padding.subarray(i, i + 1));
  }
  const hash = await digest(bytes);
  block.set(hash, 96);
  const signature = toBytes(power(
    toInteger(block), BigInt('0x' + key.exponent), BigInt('0x' + key.modulus)
  ));
  const signed = bytes.slice();
  signed.set(signature, signatureOffset);
  if (!matches(signed, hash, key)) throw Error('导出包签名校验失败，请重新生成。');
  return signed;
}
