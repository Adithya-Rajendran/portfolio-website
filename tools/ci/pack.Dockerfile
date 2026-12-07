# Image of the room pack: Ubuntu 24.04, Python 3 and the pinned pack tools in /opt/pack-tools
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends bzip2 ca-certificates curl python3 unzip && rm -rf /var/lib/apt/lists/*
COPY get-pack-tools.sh /usr/local/lib/get-pack-tools.sh
RUN PACK_TOOLS=/opt/pack-tools bash /usr/local/lib/get-pack-tools.sh
ENV PACK_TOOLS=/opt/pack-tools
