"""Copia integralmente os dados de um Intencine parado no Umbrel. Simula por padrão."""
import argparse
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess


def source_info(container):
    result = subprocess.run(['docker', 'inspect', container], check=True, capture_output=True, text=True)
    info = json.loads(result.stdout)[0]
    mounts = [item for item in info.get('Mounts', []) if item.get('Destination') == '/data']
    if len(mounts) != 1:
        raise ValueError('O container deve ter exatamente uma montagem em /data.')
    return Path(mounts[0]['Source']).resolve(), bool(info['State']['Running'])


def validate(source, destination):
    source, destination = Path(source).resolve(), Path(destination).resolve()
    if not source.is_dir() or not (source / 'filmik.sqlite3').is_file():
        raise ValueError('A origem não contém uma biblioteca Filmik/Intencine válida.')
    if source == destination or source in destination.parents or destination in source.parents:
        raise ValueError('Origem e destino precisam ser diretórios separados, sem sobreposição.')
    if destination.exists():
        raise ValueError('O destino já existe. Use um diretório novo; nada será sobrescrito.')
    for item in source.rglob('*'):
        if item.is_symlink() or not (item.is_dir() or item.is_file()):
            raise ValueError('A origem contém links simbólicos ou arquivos especiais. Revise antes de copiar.')
    return source, destination


def check_databases(destination):
    paths = [destination / 'filmik.sqlite3']
    if (destination / 'accounts.sqlite3').exists():
        paths.append(destination / 'accounts.sqlite3')
    paths.extend((destination / 'libraries').glob('*/filmik.sqlite3'))
    for path in paths:
        db = sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)
        try:
            if db.execute('PRAGMA quick_check').fetchall() != [('ok',)]:
                raise ValueError('A cópia de um banco não passou na verificação de integridade.')
        finally:
            db.close()


def copy_data(source, destination):
    source, destination = validate(source, destination)
    # The source must already be stopped. Never move, delete or rewrite its files.
    shutil.copytree(source, destination)
    check_databases(destination)
    if os.name == 'posix':
        for path in [destination, *destination.rglob('*')]:
            os.chown(path, 1000, 1000)
            path.chmod(0o700 if path.is_dir() else 0o600)


def ensure_copy_permissions():
    if os.name != 'posix' or os.geteuid() != 0:
        raise ValueError('Execute a cópia com sudo no Raspberry para preservar o acesso UID/GID 1000.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--container', default='filmik-biblioteca_server_1')
    parser.add_argument('--destination', type=Path, required=True)
    parser.add_argument('--copy', action='store_true', help='Copia apenas se a origem estiver parada; sem esta opção, só simula.')
    args = parser.parse_args()
    source, running = source_info(args.container)
    source, destination = validate(source, args.destination)
    print(f'Origem: {source}\nDestino: {destination}\nContainer de origem: {"em execução" if running else "parado"}')
    if not args.copy:
        print('Simulação concluída. Pare o aplicativo de origem e repita com --copy para copiar todos os dados.')
        return
    if running:
        raise ValueError('Pare o Intencine no Umbrel antes da cópia. Nenhum dado foi alterado.')
    ensure_copy_permissions()
    # Inspect again immediately before copying, including the current mount path.
    current, active = source_info(args.container)
    if active or current != source:
        raise ValueError('O estado da origem mudou. Verifique novamente antes de copiar.')
    copy_data(source, destination)
    current, active = source_info(args.container)
    if active or current != source:
        raise ValueError('A origem mudou durante a cópia. Não inicie o destino; mantenha a origem parada e revise a cópia.')
    print('Cópia integral concluída e bancos verificados. A origem foi preservada e continua parada.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, sqlite3.Error, subprocess.CalledProcessError, json.JSONDecodeError) as error:
        raise SystemExit(f'Migração interrompida: {error}. Se houve cópia parcial, revise o destino antes de tentar novamente.')
