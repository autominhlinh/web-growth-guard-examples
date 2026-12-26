// Read file metadata first. Only selected text files are ever inflated.
export const LIMIT = 2000, MAX = 24 * 1024 ** 2;
export function ensure(condition, code = "INVALID_INPUT") {
  if (!condition) throw new Error(code);
}
export function safe(name) {
  ensure(name.length && name.length <= 480 && !/[\\:\x00-\x1f\x7f?#\u202a-\u202e\u2066-\u2069]/.test(name)
    && name.split("/").every(x => x && x !== "." && x !== ".."), "UNSAFE_PATH");
  return name;
}
export const skip = name => name.split("/").some(x => /^(?:\.|node_modules$|__MACOSX$|vendor$)/i.test(x) && x !== ".well-known");
const decoder = new TextDecoder("utf-8",{fatal:true});
export async function collect(entries, archive = false) {
  ensure(entries.length <= LIMIT,"TOO_MANY_FILES");
  const visible = entries.filter(f => !skip(safe(f.name)));
  let prefix = "";
  if (archive && visible.length && visible.every(f=>f.name.includes("/") && f.name.split("/")[0] === visible[0].name.split("/")[0])) {
    prefix = visible[0].name.split("/")[0] + "/";
  }
  const files = new Map();
  let total = 0, count = 0;
  for (const entry of visible) {
    const name = entry.name.slice(prefix.length);
    ensure(!files.has(name),"DUPLICATE_FILE");
    let text = null;
    if (/\.html?$/i.test(name) || name === "robots.txt" || name === "sitemap.xml") {
      ensure(++count <= 102 && entry.size <= 1024 ** 2 && (total += entry.size) <= 8 * 1024 ** 2,"TEXT_LIMIT");
      const bytes = await entry.bytes();
      ensure(bytes.length === entry.size);
      try { text = decoder.decode(bytes); } catch { throw new Error("ENCODING"); }
      ensure(!text.includes("\0"),"ENCODING");
    }
    files.set(name,text);
  }
  return files;
}
const crcTable = Array.from({length:256},(_,n)=>{
  for(let j=0;j<8;j++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});
function crc(bytes) {
  let n = -1;
  for (const b of bytes) n = (n >>> 8) ^ crcTable[(n ^ b) & 255];
  return (n ^ -1) >>> 0;
}
async function inflate(bytes,size) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const output = new Uint8Array(size);
  let offset = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      ensure(offset + value.length <= size,"TEXT_LIMIT");
      output.set(value,offset);
      offset += value.length;
    }
  } finally { await reader.cancel(); }
  ensure(offset === size);
  return output;
}
export async function zip(bytes) {
  ensure(bytes.length <= MAX && bytes.length >= 22,"ZIP_LIMIT");
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16 = i=>view.getUint16(i,true), u32 = i=>view.getUint32(i,true);
  let end = bytes.length - 22;
  const min = Math.max(0,end - 65535);
  while(end>=min && !(u32(end) === 0x06054b50 && end+22+u16(end+20) === bytes.length)) end--;
  ensure(end>=min,"INVALID_ZIP");
  const count = u16(end+10);
  let pos = u32(end+16);
  const central = pos;
  ensure(!u32(end+4) && count === u16(end+8) && count <= LIMIT && pos+u32(end+12)===end,"UNSUPPORTED_ZIP");
  const entries = [];
  for(let i=0;i<count;i++){
    ensure(pos+46<=end && u32(pos)===0x02014b50);
    const flags=u16(pos+8), method=u16(pos+10), checksum=u32(pos+16);
    const size=u32(pos+24), packed=u32(pos+20), local=u32(pos+42), len=u16(pos+28);
    ensure(!(flags & 1) && [0,8].includes(method) && !u16(pos+34)
      && (u32(pos+38)>>>28)!==10 && size!==0xffffffff && len<=1024,"UNSUPPORTED_ZIP");
    const name=decoder.decode(bytes.subarray(pos+46,pos+46+len));
    pos+=46+len+u16(pos+30)+u16(pos+32);
    ensure(local+30<=central && u32(local)===0x04034b50 && u16(local+8)===method && u16(local+6)===flags);
    ensure(u16(local+26)===len && decoder.decode(bytes.subarray(local+30,local+30+len))===name);
    const start=local+30+len+u16(local+28);
    ensure(start+packed<=central);
    if(name.endsWith("/")) { safe(name.slice(0,-1)); continue; }
    entries.push({name,size,bytes:async()=>{
      const chunk=bytes.subarray(start,start+packed);
      const raw=method===8 ? await inflate(chunk,size) : chunk;
      ensure(raw.length===size && crc(raw)===checksum,"CORRUPT_ZIP");
      return raw;
    }});
  }
  ensure(pos===end);
  return collect(entries,true);
}
