# You may want to update ../../Dockerfile when updating this file
# Pinned by digest because a moving tag invalidates the build cache. trixie to match the snapshot below.
# Python for the quiz tests, which start urbanstats-persistent-data with the image's pip3.
# Keep it on the version in urbanstats-persistent-data/Dockerfile, which production uses.
# slim, since the full toolchain is 330MB.
FROM python:3.13-slim-trixie@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f

# One layer, because /var/lib/apt/lists is 44MB that only the build uses.
RUN apt-get -y update \
    && apt-get -y install --no-install-recommends curl ca-certificates gnupg \
    # 😭
    && curl -fsSL https://deb.nodesource.com/setup_26.x | bash - \
    && apt-get -y install nodejs \
    # Use only the snapshot repo so all packages come from the same consistent state
    # This is primarily so we can install older Chromium and not have to update all the time
    # The timestamp may need to be bumped if installing newer packages
    # trixie-security because trixie itself only gets Chromium at point releases
    && printf 'deb [check-valid-until=no] https://snapshot.debian.org/archive/%s main\n' \
        'debian/20261228T000000Z/ trixie' 'debian-security/20261228T000000Z/ trixie-security' \
        > /etc/apt/sources.list \
    # Not *.list, since Debian's config is debian.sources and would leave deb.debian.org enabled
    && rm -f /etc/apt/sources.list.d/* \
    && apt-get -o Acquire::Check-Valid-Until=false -y update \
    && apt-get -y install \
        chromium=156.* chromium-common=156.* \
        xvfb \
        # so a --docker run can be watched over VNC
        x11vnc \
        sqlite3 \
        fluxbox \
        # the checkout step clones inside the container, and the runner diffs against the
        # base ref
        git \
        # needed for emoji display in tests
        fonts-noto-color-emoji fonts-noto-core \
        # for the symbols the site's fonts lack, such as the arrow buttons' triangles
        fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

ENTRYPOINT [ "/bin/bash", "-l", "-c" ]
