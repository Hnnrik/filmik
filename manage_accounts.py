"""Recuperação local de senha por quem já tem acesso ao terminal do servidor."""
import argparse
import getpass
import os
from pathlib import Path
import accounts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['reset-password'])
    parser.add_argument('username')
    args = parser.parse_args()
    root = Path(os.environ.get('FILMIK_DATA', Path(__file__).parent / 'data'))
    if not (root / 'accounts.sqlite3').is_file():
        raise SystemExit('Ainda não existe uma base de contas nesta instalação.')
    name = accounts.username(args.username)
    with accounts.connect(root) as db:
        user = db.execute('SELECT id FROM users WHERE username=?', (name,)).fetchone()
    if not user:
        raise SystemExit('Conta não encontrada.')
    password = getpass.getpass('Nova senha (mínimo 10 caracteres): ')
    if password != getpass.getpass('Repita a nova senha: '):
        raise SystemExit('As senhas não coincidem.')
    accounts.update_user(root, user['id'], {'password': password, 'active': True})
    print('Senha redefinida. Sessões anteriores encerradas. Entre novamente no Filmik.')


if __name__ == '__main__':
    main()
