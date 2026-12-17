FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 FILMIK_HOST=0.0.0.0 FILMIK_DATA=/data PORT=3080
WORKDIR /app
RUN groupadd -g 1000 filmik && useradd -u 1000 -g filmik filmik && mkdir /data && chown filmik:filmik /data
COPY --chown=filmik:filmik server.py ./
COPY --chown=filmik:filmik catalogs.py ./
COPY --chown=filmik:filmik accounts.py ./
COPY --chown=filmik:filmik connections.py ./
COPY --chown=filmik:filmik spoilers.py ./
COPY --chown=filmik:filmik media_admin.py ./
COPY --chown=filmik:filmik avatars.py ./
COPY --chown=filmik:filmik activity.py feed_social.py social_graph.py shared_media.py clubs.py club_voting.py club_notifications.py direct_recommendations.py ./
COPY --chown=filmik:filmik manage_accounts.py ./
COPY --chown=filmik:filmik categories.txt ./
COPY --chown=filmik:filmik static ./static
USER 1000:1000
VOLUME ["/data"]
EXPOSE 3080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:3080/healthz', timeout=3)" || exit 1
CMD ["python", "server.py"]
