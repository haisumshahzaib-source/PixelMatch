"""Finish the previously built, signed FYP Android artifact and check its exact digest."""
import base64,hashlib,json,struct,zipfile,zlib,pathlib
from pathlib import Path
def check(path,expected):
    if hashlib.sha256(Path(path).read_bytes()).hexdigest()!=expected:
        raise ValueError('Artifact digest mismatch: '+path)
check('template.bin','cb80508bfccada92b3b3587fdcf6a01a656d3a01eac8e6da67d19279ec7bf0f0')
ops=json.loads(zlib.decompress(base64.b64decode(Path('release-data').read_bytes())))
with zipfile.ZipFile('template.bin') as src,open('PixelMatch-FYP-Firebase.apk','wb') as out:
    for op in ops:
        if isinstance(op,str):
            out.write(base64.b64decode(op))
            continue
        name,mode=op[:2]
        if mode==0:
            entry=src.getinfo(name)
            src.fp.seek(entry.header_offset+26)
            length=sum(struct.unpack('<HH',src.fp.read(4)))
            src.fp.seek(length,1)
            out.write(src.fp.read(entry.compress_size))
        elif mode==1:
            compressor=zlib.compressobj(wbits=-15)
            out.write(compressor.compress(src.read(name))+compressor.flush())
        elif mode==2:
            buf=bytearray(src.read(name))
            for offset,data in op[2]:
                buf[offset:offset+len(data)]=bytes(data)
            out.write(buf)
check('PixelMatch-FYP-Firebase.apk','9751a2eb08987cb558388d7ec7b5ad4728f9b281bf470c4c7fe12dd039f3a51a')
