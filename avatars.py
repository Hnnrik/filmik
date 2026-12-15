"""Fotos PNG pequenas e sem metadados, acessíveis apenas com login."""
import base64
import hashlib
from pathlib import Path
import re
import struct
import zlib
import accounts


def chunk(kind, data):
    return struct.pack('!I',len(data))+kind+data+struct.pack('!I',zlib.crc32(kind+data)&0xffffffff)


def canonical_png(data):
    if len(data)>2*1024*1024 or not data.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError('Foto inválida. Selecione novamente uma imagem JPG, PNG ou WebP.')
    offset=8;header=None;compressed=bytearray();ended=False
    while offset<len(data):
        if offset+12>len(data):raise ValueError('Foto PNG incompleta.')
        size=struct.unpack('!I',data[offset:offset+4])[0];kind=data[offset+4:offset+8]
        if size>len(data)-offset-12:raise ValueError('Foto PNG incompleta.')
        content=data[offset+8:offset+8+size];crc=data[offset+8+size:offset+12+size];offset+=size+12
        if struct.unpack('!I',crc)[0]!=(zlib.crc32(kind+content)&0xffffffff):raise ValueError('Foto PNG inválida.')
        if kind==b'IHDR':
            if header is not None or size!=13 or offset!=33:raise ValueError('Foto PNG inválida.')
            width,height,depth,color,compression,filtering,interlace=struct.unpack('!IIBBBBB',content)
            if not (1<=width<=512 and 1<=height<=512 and depth==8 and color in (2,6) and compression==filtering==interlace==0):
                raise ValueError('A foto deve ser convertida para PNG de até 512 pixels pelo aplicativo.')
            header=content;stride=width*(4 if color==6 else 3)+1;expected=stride*height
        elif kind==b'IDAT':
            if header is None:raise ValueError('Foto PNG inválida.')
            compressed.extend(content)
        elif kind==b'IEND':
            if size or offset!=len(data):raise ValueError('Foto PNG inválida.')
            ended=True;break
        elif not kind or not (kind[0]&32):
            raise ValueError('Formato PNG não suportado.')
    if header is None or not ended or not compressed:raise ValueError('Foto PNG incompleta.')
    try:
        decoder=zlib.decompressobj();pixels=decoder.decompress(compressed,expected+1)
        if len(pixels)!=expected or not decoder.eof or decoder.unused_data or decoder.unconsumed_tail:
            raise ValueError('Foto PNG inválida.')
    except zlib.error:raise ValueError('Foto PNG inválida.')
    if any(pixels[index]>4 for index in range(0,expected,stride)):raise ValueError('Foto PNG inválida.')
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',header)+chunk(b'IDAT',zlib.compress(pixels,9))+chunk(b'IEND',b'')


def update(root, user_id, raw, remove=False):
    if set(raw)-({'data'} if not remove else set()):raise ValueError('Envie somente sua foto de perfil.')
    data=None
    if not remove:
        encoded=raw.get('data')
        if not isinstance(encoded,str) or len(encoded)>3*1024*1024:raise ValueError('Foto inválida ou muito grande.')
        try:data=canonical_png(base64.b64decode(encoded,validate=True))
        except (ValueError,TypeError) as error:raise ValueError(str(error) or 'Foto inválida.')
    folder=Path(root)/'avatars'
    if folder.is_symlink():raise ValueError('Diretório de fotos inválido.')
    folder.mkdir(mode=0o700,exist_ok=True)
    with accounts.connect(root) as db:
        db.execute('BEGIN IMMEDIATE')
        row=db.execute('SELECT * FROM users WHERE id=? AND active=1',(user_id,)).fetchone()
        if not row:raise ValueError('Conta indisponível.')
        previous=row['avatar_file'];name=hashlib.sha256(data).hexdigest()+'.png' if data else ''
        if data:
            path=folder/name
            if path.is_symlink():raise ValueError('Arquivo de foto inválido.')
            path.write_bytes(data);path.chmod(0o600)
        db.execute('UPDATE users SET avatar_file=? WHERE id=?',(name,user_id))
        result=accounts.public(db.execute('SELECT * FROM users WHERE id=?',(user_id,)).fetchone())
    if previous and previous!=name and re.fullmatch(r'[a-f0-9]{64}\.png',previous):
        with accounts.connect(root) as db:
            db.execute('BEGIN IMMEDIATE')
            if not db.execute('SELECT 1 FROM users WHERE avatar_file=?',(previous,)).fetchone():
                (folder/previous).unlink(missing_ok=True)
    return {'user':result}


def read(root, supplied):
    code=str(supplied).upper()
    if not re.fullmatch(r'[A-HJ-NP-Z2-9]{8}',code):return None
    with accounts.connect(root) as db:
        row=db.execute('SELECT avatar_file FROM users WHERE profile_code=? AND active=1',(code,)).fetchone()
    if not row or not re.fullmatch(r'[a-f0-9]{64}\.png',row['avatar_file'] or ''):return None
    folder=Path(root)/'avatars';path=folder/row['avatar_file']
    return path if path.is_file() and not folder.is_symlink() and not path.is_symlink() else None
