# The editor only controls sibling containers through the host Docker daemon.
FROM docker:cli AS docker
FROM debian:13-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates git libstdc++6 procps \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --uid 1000 --create-home --shell /bin/bash vscode
COPY --from=docker /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker /usr/local/libexec/docker/cli-plugins/ /usr/local/libexec/docker/cli-plugins/
COPY --chmod=755 connect-docker.sh /usr/local/bin/connect-docker
WORKDIR /webgame-by-claude
ENTRYPOINT ["/usr/local/bin/connect-docker"]
CMD ["sleep", "infinity"]
