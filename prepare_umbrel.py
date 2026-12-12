"""Gera uma loja comunitária após definir o repositório e a imagem ARM64."""
import argparse
import re
from pathlib import Path
import shutil


def prepare(repo, image, output):
    if not re.fullmatch(r'https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo):
        raise ValueError('Use a URL HTTPS de um repositório GitHub, sem .git no final.')
    if not re.fullmatch(r'[a-z0-9][a-z0-9./_-]+:[A-Za-z0-9_.-]+(?:@sha256:[a-f0-9]{64})?', image):
        raise ValueError('Informe a imagem com versão, por exemplo ghcr.io/usuario/filmik:0.1.0.')
    image_tag = image.split('@')[0].rsplit(':', 1)[1]
    version = image_tag if re.fullmatch(r'\d+\.\d+\.\d+', image_tag) else '0.7.0'
    output.mkdir(parents=True, exist_ok=True)
    app=output/'filmik-biblioteca'
    app.mkdir(exist_ok=True)
    (output/'umbrel-app-store.yml').write_text('id: filmik\nname: Filmik\n', encoding='utf-8')
    (app/'docker-compose.yml').write_text(f'''services:
  app_proxy:
    environment:
      APP_HOST: filmik-biblioteca_server_1
      APP_PORT: 3080
  server:
    image: {image}
    user: "1000:1000"
    init: true
    restart: unless-stopped
    environment:
      FILMIK_HOST: 0.0.0.0
      FILMIK_DATA: /data
      PORT: 3080
    volumes:
      - ${{APP_DATA_DIR}}/data:/data
''', encoding='utf-8')
    (app/'umbrel-app.yml').write_text(f'''manifestVersion: 1
id: filmik-biblioteca
name: Filmik
tagline: Seu diário de filmes, livros, jogos e música
icon: {repo.replace('github.com', 'raw.githubusercontent.com')}/main/filmik-biblioteca/icon.svg
category: media
version: "{version}"
port: 3080
description: >-
  Biblioteca de filmes, séries, animes, livros, jogos, músicas e álbuns.
  Sessões, resenhas, estrelas e listas. Fontes: TMDB, AniList, Open Library,
  IGDB, MusicBrainz e Cover Art Archive.
  Seus registros e capas ficam no seu servidor. Configure o token TMDB dentro do aplicativo.
developer: Filmik
website: {repo}
submitter: Filmik
submission: {repo}
repo: {repo}
support: {repo}/issues
gallery: []
releaseNotes: >-
  Login com bibliotecas individuais e perfis de administrador e usuário padrão.
  Configurações de API restritas aos administradores. Recomendações por coração
  também nos livros, jogos, músicas e álbuns. O primeiro administrador mantém
  o catálogo existente; use o código de configuração obtido no terminal.
dependencies: []
path: ""
defaultUsername: ""
defaultPassword: ""
''', encoding='utf-8')
    shutil.copyfile(Path(__file__).parent/'static'/'icon.svg', app/'icon.svg')
    (output/'README.md').write_text('Loja comunitária Filmik. Adicione a URL deste repositório no Umbrel.\nA imagem Docker precisa estar publicada e ter suporte a linux/arm64.\n',encoding='utf-8')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo',required=True,help='URL do repositório da loja, branch main')
    parser.add_argument('--image',required=True,help='Imagem Docker publicada com versão e suporte ARM64')
    parser.add_argument('--output',type=Path,default=Path('umbrel-store'))
    args=parser.parse_args()
    prepare(args.repo.rstrip('/'),args.image,args.output)
    print(f'Loja gerada em {args.output.resolve()}. Publique seu conteúdo na branch main do repositório da loja.')
